#!/usr/bin/env bun
// Repeatable performance baseline for Quorum.
//
//   bun run perf:check                    # source server + throwaway PGlite
//   PERF_BASE_URL=https://… bun run perf:check
//                                         # probe an already running deployment
//   PERF_REQUESTS=100 bun run perf:check  # more samples (default 30)
//
// It starts `bun ./server.ts` on a free port against a throwaway PGlite
// directory, measures cold start (spawn -> first healthy response), then takes
// sequential samples of the public routes that dominate first paint and the
// public report. Each route pays for its own request: no caching is involved on
// the server side (`Cache-Control: no-store` on the APIs).
//
// Every route has a p95 budget. The script prints one table row per route and
// exits non-zero if an unexpected status, a missed budget or a slow cold start
// turns up. The baseline and the reasoning behind the budgets live in
// docs/performance.md.
//
// The numbers are wall-clock timings on the machine that runs the script; they
// compare only against the same host. Treat them as a regression tripwire, not
// as an absolute production SLO.

import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {randomBytes} from 'node:crypto';

const root = resolve(import.meta.dir, '..');
const sampleCount = positiveInt(Bun.env.PERF_REQUESTS, 30);
// Samples thrown away before the timed run so JIT warm-up and the first
// PGlite statement (prepared-plan cache) do not land in the p50/p95.
const warmupCount = positiveInt(Bun.env.PERF_WARMUP, 3);

const coldStartBudgetMs = 20_000;

type Route = {
  name: string;
  path: string;
  status: number;
  budgetMs: number;
  /** A substring the body must contain, to prove we measured real work. */
  contains?: string;
};

const routes: Route[] = [
  {name: 'health', path: '/api/health', status: 200, budgetMs: 100, contains: '"status":"ok"'},
  {name: 'assembly', path: '/api/assembly?id=upfr-aga-2026', status: 200, budgetMs: 300, contains: 'upfr-aga-2026'},
  {name: 'report', path: '/api/report', status: 200, budgetMs: 500, contains: '"methodology"'},
  {name: 'earnings (unauth)', path: '/api/earnings', status: 401, budgetMs: 100, contains: 'Intră în cont'},
  {name: 'members shell', path: '/members', status: 200, budgetMs: 300, contains: 'Quorum'},
];

type Sample = {
  name: string;
  path: string;
  status: number;
  bytes: number;
  times: number[];
};

type Failure = string;

function positiveInt(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

function expect(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function percentile(sorted: number[], p: number) {
  // Nearest-rank: smallest value whose rank covers p% of the samples.
  const index = Math.max(Math.ceil((p / 100) * sorted.length) - 1, 0);
  return sorted[index]!;
}

function ms(value: number) {
  return `${value.toFixed(1)} ms`;
}

async function freePort() {
  const probe = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: () => new Response(null, {status: 204}),
  });
  const port = probe.port;
  await probe.stop(true);
  expect(port, 'could not reserve a free port');
  return port;
}

async function timeRequest(baseUrl: string, route: Route): Promise<Sample> {
  const started = performance.now();
  const response = await fetch(new URL(route.path, baseUrl), {
    signal: AbortSignal.timeout(15_000),
    headers: {Accept: route.path === '/members' ? 'text/html' : 'application/json'},
  });
  const body = await response.text();
  const elapsed = performance.now() - started;
  if (response.status !== route.status) {
    throw new Error(`${route.name} (${route.path}): expected ${route.status}, got ${response.status}`);
  }
  if (route.contains && !body.includes(route.contains)) {
    throw new Error(`${route.name} (${route.path}): body does not contain ${JSON.stringify(route.contains)}`);
  }
  return {name: route.name, path: route.path, status: response.status, bytes: body.length, times: [elapsed]};
}

async function measure(baseUrl: string): Promise<Sample[]> {
  const samples: Sample[] = routes.map(route => ({
    name: route.name,
    path: route.path,
    status: route.status,
    bytes: 0,
    times: [],
  }));

  for (const route of routes) {
    for (let i = 0; i < warmupCount; i++) await timeRequest(baseUrl, route);
  }

  for (let i = 0; i < sampleCount; i++) {
    for (const [index, route] of routes.entries()) {
      const sample = await timeRequest(baseUrl, route);
      samples[index]!.bytes = sample.bytes;
      samples[index]!.times.push(sample.times[0]!);
    }
  }

  return samples;
}

function printTable(samples: Sample[], failures: Failure[]) {
  const columns = [
    {head: 'route', width: Math.max(26, ...samples.map(sample => sample.path.length))},
    {head: 'status', width: 6},
    {head: 'p50', width: 9},
    {head: 'p95', width: 9},
    {head: 'max', width: 9},
    {head: 'budget', width: 14},
    {head: 'verdict', width: 7},
  ];
  const line = (cells: string[]) =>
    cells.map((cell, index) => cell.padEnd(columns[index]!.width)).join('  ').trimEnd();

  console.log(line(columns.map(column => column.head)));
  console.log(columns.map(column => '─'.repeat(column.width)).join('  '));

  for (const sample of samples) {
    const sorted = [...sample.times].sort((a, b) => a - b);
    const p50 = percentile(sorted, 50);
    const p95 = percentile(sorted, 95);
    const max = sorted[sorted.length - 1]!;
    const route = routes.find(candidate => candidate.path === sample.path)!;
    const over = p95 > route.budgetMs;
    if (over) failures.push(`${route.name}: p95 ${ms(p95)} over the ${route.budgetMs} ms budget`);
    console.log(
      line([
        sample.path,
        String(sample.status),
        ms(p50),
        ms(p95),
        ms(max),
        `p95 < ${route.budgetMs} ms`,
        over ? 'BREACH' : 'PASS',
      ]),
    );
  }
}

async function runAgainst(baseUrl: string, coldStartMs: number | null) {
  const failures: Failure[] = [];
  const samples = await measure(baseUrl);
  console.log('');
  console.log(
    `samples: ${sampleCount} per route, sequential, ${warmupCount} warm-up${
      warmupCount === 1 ? '' : 's'
    } discarded`,
  );
  if (coldStartMs === null) {
    console.log('cold start: n/a (external target)');
  } else {
    const over = coldStartMs > coldStartBudgetMs;
    if (over) failures.push(`cold start ${coldStartMs} ms over the ${coldStartBudgetMs} ms budget`);
    console.log(
      `cold start: ${coldStartMs} ms (budget ${coldStartBudgetMs} ms) — ${over ? 'BREACH' : 'PASS'}`,
    );
  }
  console.log('');
  printTable(samples, failures);
  console.log('');
  console.log(`responses: ${samples.map(sample => `${sample.bytes} B`).join(', ')}`);
  return failures;
}

async function main() {
  const external = Bun.env.PERF_BASE_URL?.trim();
  const databaseUrl = Bun.env.DATABASE_URL?.trim();
  console.log('Quorum performance baseline');
  console.log(`requests: ${sampleCount} per route`);

  if (external) {
    console.log(`target:   external ${external}`);
    const failures = await runAgainst(external, null);
    return failures;
  }

  if (databaseUrl) {
    throw new Error(
      'perf:check starts its own PGlite server; unset DATABASE_URL or use PERF_BASE_URL to probe another deployment',
    );
  }

  const port = await freePort();
  const tempDir = await mkdtemp(join(tmpdir(), 'quorum-perf-'));
  const baseUrl = `http://127.0.0.1:${port}`;
  console.log(`target:   source server + throwaway PGlite`);
  console.log(`base:     ${baseUrl}`);
  console.log(`temp:     ${tempDir}`);

  let child: ReturnType<typeof Bun.spawn> | undefined;
  let logs = '';
  try {
    const env: Record<string, string> = {
      ...Object.fromEntries(
        Object.entries(process.env).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
      ),
      HOST: '127.0.0.1',
      PORT: String(port),
      NODE_ENV: 'production',
      // Never let a developer's .env or an inherited deployment target leak in.
      DATABASE_URL: '',
      PGLITE_DATA_DIR: tempDir,
      LLM_API_URL: '',
      LLM_API_KEY: '',
      LLM_MODEL: '',
      ENGINE_API_URL: '',
      ENGINE_API_TOKEN: '',
      ENGINE_DEMO_TOKEN: '',
      ENGINE_DEMO_TOKENS: '',
      YOUTUBE_API_KEY: '',
      SENTRY_DSN: '',
      EMAIL_WORKER: '',
      DEMO_MODE: Bun.env.PERF_DEMO_MODE ?? '',
      // Auth has to start so /api/earnings answers 401 rather than 503.
      GALLERY_LOGIN_EMAIL: 'perf@quorum.invalid',
      GALLERY_LOGIN_PASSWORD_HASH: await Bun.password.hash(randomBytes(24).toString('hex')),
      BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
      BETTER_AUTH_URL: baseUrl,
      BETTER_AUTH_DB_PATH: join(tempDir, 'auth.sqlite'),
    };

    const startedAt = performance.now();
    child = Bun.spawn([process.execPath, './server.ts'], {
      cwd: root,
      env,
      stdout: 'pipe',
      stderr: 'pipe',
    });

    const decoder = new TextDecoder();
    const pump = async (stream: ReadableStream<Uint8Array>) => {
      for await (const chunk of stream) logs += decoder.decode(chunk);
    };
    if (child.stdout instanceof ReadableStream) void pump(child.stdout);
    if (child.stderr instanceof ReadableStream) void pump(child.stderr);

    const deadline = Date.now() + 60_000;
    let healthy = false;
    while (Date.now() < deadline) {
      if (child.exitCode !== null) break;
      try {
        const response = await fetch(new URL('/api/health', baseUrl), {signal: AbortSignal.timeout(2_000)});
        if (response.ok) {
          await response.text();
          healthy = true;
          break;
        }
      } catch {
        // not listening yet
      }
      await Bun.sleep(25);
    }
    const coldStartMs = Math.round(performance.now() - startedAt);

    if (!healthy) {
      throw new Error(
        `server did not answer /api/health within 60s (exit=${String(child.exitCode)})\n${logs.slice(-4_000)}`,
      );
    }

    return await runAgainst(baseUrl, coldStartMs);
  } finally {
    if (child) {
      child.kill();
      await child.exited;
    }
    await rm(tempDir, {recursive: true, force: true}).catch(() => undefined);
  }
}

let exitCode = 0;
let failures: Failure[] = [];
try {
  failures = await main();
} catch (error) {
  console.error('');
  console.error(`PERF CHECK ABORTED: ${error instanceof Error ? error.message : String(error)}`);
  exitCode = 1;
}

console.log('');
if (failures.length > 0 || exitCode !== 0) {
  for (const failure of failures) console.log(`  - ${failure}`);
  console.log('performance budget breached');
  exitCode = 1;
} else {
  console.log('all routes within budget');
}
process.exit(exitCode);
