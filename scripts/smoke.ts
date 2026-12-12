#!/usr/bin/env bun
// Production smoke test for Quorum.
//
//   bun run smoke                      # local: source server + throwaway PGlite
//   DATABASE_URL=postgres://… bun run smoke
//                                      # production: compiled dist/gallery + Postgres
//   SMOKE_BASE_URL=https://… bun run smoke
//                                      # probe an already running deployment
//
// It starts a server on a free port, polls /api/health, exercises the public
// routes, checks that the admin API refuses anonymous callers, prints one line
// per check and exits non-zero if any check fails. Temporary databases are
// always removed and the child process is always stopped.
//
// The compiled binary cannot embed PGlite's wasm assets (README, "Deploy"), so
// without DATABASE_URL the script runs the same server from source against a
// throwaway PGlite directory. The HTTP assertions are identical.

import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {randomBytes} from 'node:crypto';

const root = resolve(import.meta.dir, '..');
const startedAt = Date.now();

type Target = 'binary' | 'source' | 'external';

type CheckResult = {
  name: string;
  path: string;
  status: number;
  ms: number;
  detail: string;
};

const results: CheckResult[] = [];
const failures: string[] = [];

function expect(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function redactDatabaseUrl(value: string) {
  try {
    const url = new URL(value);
    if (url.username || url.password) {
      url.username = url.username ? '***' : '';
      url.password = url.password ? '***' : '';
    }
    return url.toString();
  } catch {
    return '(unparseable DATABASE_URL)';
  }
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

async function readJson(response: Response) {
  const text = await response.text();
  try {
    return {text, body: JSON.parse(text) as unknown};
  } catch {
    return {text, body: undefined};
  }
}

type CheckContext = {baseUrl: string};

type Check = {
  name: string;
  path: string;
  run: (context: CheckContext) => Promise<string>;
};

const checks: Check[] = [
  {
    name: 'health',
    path: '/api/health',
    async run({baseUrl}) {
      const response = await fetch(new URL('/api/health', baseUrl), {
        signal: AbortSignal.timeout(10_000),
      });
      const {body} = await readJson(response);
      const data = body as {status?: string; database?: string} | undefined;
      expect(response.status === 200, `expected 200, got ${response.status}`);
      expect(data?.status === 'ok', `status is ${String(data?.status)}`);
      expect(
        data?.database === 'pglite' || data?.database === 'postgres',
        `database driver is ${String(data?.database)}`,
      );
      return `status=ok database=${data.database}`;
    },
  },
  {
    name: 'home',
    path: '/',
    async run({baseUrl}) {
      const response = await fetch(new URL('/', baseUrl), {signal: AbortSignal.timeout(10_000)});
      const html = await response.text();
      expect(response.status === 200, `expected 200, got ${response.status}`);
      expect(response.headers.get('content-type')?.includes('text/html'), 'not HTML');
      expect(html.includes('Quorum'), 'HTML does not mention Quorum');
      return `${html.length} bytes of HTML`;
    },
  },
  {
    name: 'members shell',
    path: '/members',
    async run({baseUrl}) {
      const response = await fetch(new URL('/members', baseUrl), {signal: AbortSignal.timeout(10_000)});
      const html = await response.text();
      expect(response.status === 200, `expected 200, got ${response.status}`);
      expect(response.headers.get('content-type')?.includes('text/html'), 'not HTML');
      expect(html.includes('Quorum'), 'HTML does not mention Quorum');
      return `${html.length} bytes of HTML`;
    },
  },
  {
    name: 'manifest',
    path: '/manifest.webmanifest',
    async run({baseUrl}) {
      const response = await fetch(new URL('/manifest.webmanifest', baseUrl), {
        signal: AbortSignal.timeout(10_000),
      });
      const {body} = await readJson(response);
      const manifest = body as {name?: string; icons?: unknown[]} | undefined;
      expect(response.status === 200, `expected 200, got ${response.status}`);
      expect(
        response.headers.get('content-type')?.includes('application/manifest+json'),
        'wrong content type',
      );
      expect(typeof manifest?.name === 'string' && manifest.name.length > 0, 'manifest has no name');
      expect(Array.isArray(manifest?.icons) && manifest.icons.length > 0, 'manifest has no icons');
      return `name=${manifest.name} icons=${manifest.icons.length}`;
    },
  },
  {
    name: 'icon',
    path: '/icons/icon.svg',
    async run({baseUrl}) {
      const response = await fetch(new URL('/icons/icon.svg', baseUrl), {
        signal: AbortSignal.timeout(10_000),
      });
      const svg = await response.text();
      expect(response.status === 200, `expected 200, got ${response.status}`);
      expect(response.headers.get('content-type')?.includes('image/svg+xml'), 'wrong content type');
      expect(svg.includes('<svg'), 'not an SVG');
      return `${svg.length} bytes of SVG`;
    },
  },
  {
    name: 'assembly',
    path: '/api/assembly?id=upfr-aga-2026',
    async run({baseUrl}) {
      const response = await fetch(new URL('/api/assembly?id=upfr-aga-2026', baseUrl), {
        signal: AbortSignal.timeout(10_000),
      });
      const {body} = await readJson(response);
      const data = body as {
        assembly?: {id?: string; title?: string};
        agenda?: Array<{citations?: unknown[]}>;
      } | undefined;
      expect(response.status === 200, `expected 200, got ${response.status}`);
      expect(data?.assembly?.id === 'upfr-aga-2026', `assembly id is ${String(data?.assembly?.id)}`);
      expect(Array.isArray(data.agenda) && data.agenda.length >= 3, 'expected at least 3 agenda items');
      const cited = data.agenda?.filter(item => Array.isArray(item.citations) && item.citations.length > 0);
      expect(cited && cited.length === data.agenda?.length, 'an agenda item has no citation');
      return `id=${data.assembly.id} items=${data.agenda.length} with citations=${cited?.length}`;
    },
  },
  {
    name: 'public report',
    path: '/api/report',
    async run({baseUrl}) {
      const response = await fetch(new URL('/api/report', baseUrl), {
        signal: AbortSignal.timeout(10_000),
      });
      const {body} = await readJson(response);
      const report = body as {generatedAt?: string; suppression?: {minimum?: number}; assemblies?: unknown[]} | undefined;
      expect(response.status === 200, `expected 200, got ${response.status}`);
      expect(typeof report?.generatedAt === 'string', 'missing generatedAt');
      expect(report?.suppression?.minimum === 3, 'suppression threshold is not 3');
      expect(Array.isArray(report?.assemblies) && report.assemblies.length > 0, 'no assemblies in report');
      expect(response.headers.get('cache-control')?.includes('no-store'), 'report is cacheable');
      return `assemblies=${report.assemblies.length} threshold=${report.suppression.minimum}`;
    },
  },
  {
    name: 'admin denied without session',
    path: '/api/admin/overview',
    async run({baseUrl}) {
      const response = await fetch(new URL('/api/admin/overview', baseUrl), {
        signal: AbortSignal.timeout(10_000),
        headers: {Accept: 'application/json'},
      });
      const {body} = await readJson(response);
      const data = body as {message?: string} | undefined;
      expect(
        response.status === 403,
        `expected 403, got ${response.status}${data?.message ? ` (${data.message})` : ''}`,
      );
      expect(response.headers.get('cache-control')?.includes('no-store'), 'admin response is cacheable');
      return 'HTTP 403, no-store';
    },
  },
];

async function runChecks(baseUrl: string) {
  for (const check of checks) {
    const started = Date.now();
    let status = 0;
    try {
      const detail = await check.run({baseUrl});
      // The detail already proved the status; record 200 for the common case.
      status = 200;
      results.push({name: check.name, path: check.path, status, ms: Date.now() - started, detail});
      console.log(`PASS  ${check.name.padEnd(26)} ${check.path.padEnd(38)} ${detail}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      status = /expected (\d+)/.exec(message)?.[1] ? Number(/expected (\d+)/.exec(message)?.[1]) : 0;
      results.push({name: check.name, path: check.path, status, ms: Date.now() - started, detail: message});
      failures.push(`${check.name}: ${message}`);
      console.log(`FAIL  ${check.name.padEnd(26)} ${check.path.padEnd(38)} ${message}`);
    }
  }
}

async function main() {
  const external = Bun.env.SMOKE_BASE_URL?.trim();
  const databaseUrl = Bun.env.DATABASE_URL?.trim();
  const targetOverride = Bun.env.SMOKE_TARGET?.trim() as Target | '' | undefined;

  let target: Target;
  if (external) target = 'external';
  else if (targetOverride === 'binary' || targetOverride === 'source') target = targetOverride;
  else target = databaseUrl ? 'binary' : 'source';

  console.log('Quorum production smoke');
  console.log(`target: ${target}`);

  if (target === 'external') {
    console.log(`base:   ${external}`);
    await runChecks(external!);
    return;
  }

  let port: number;
  let tempDir: string | undefined;
  let child: ReturnType<typeof Bun.spawn> | undefined;

  try {
    if (target === 'binary') {
      const binary = resolve(root, 'dist/gallery');
      if (!(await Bun.file(binary).exists())) {
        throw new Error(`compiled binary not found at ${binary}; run "bun run build" first`);
      }
      if (!databaseUrl) {
        throw new Error(
          'the compiled binary needs DATABASE_URL (PGlite assets are not embedded in the standalone build)',
        );
      }
      console.log(`binary: ${binary}`);
      console.log(`db:     ${redactDatabaseUrl(databaseUrl)}`);
    } else {
      console.log('server: bun ./server.ts (compiled binary needs DATABASE_URL; see docs/deploy.md)');
      console.log('db:     throwaway PGlite directory');
    }

    port = await freePort();
    tempDir = await mkdtemp(join(tmpdir(), 'quorum-smoke-'));
    const authDb = join(tempDir, 'auth.sqlite');
    const baseUrl = `http://127.0.0.1:${port}`;

    const env: Record<string, string> = {
      ...Object.fromEntries(
        Object.entries(process.env).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
      ),
      HOST: '127.0.0.1',
      PORT: String(port),
      NODE_ENV: 'production',
      // Never let a developer's .env or an inherited deployment target leak in:
      // every external integration is pinned for the duration of the smoke test.
      DATABASE_URL: databaseUrl ?? '',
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
      DEMO_MODE: Bun.env.SMOKE_DEMO_MODE ?? '',
      // Auth must exist so the admin check proves a 403, not a 503.
      GALLERY_LOGIN_EMAIL: 'smoke@quorum.invalid',
      GALLERY_LOGIN_PASSWORD_HASH: await Bun.password.hash(randomBytes(24).toString('hex')),
      BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
      BETTER_AUTH_URL: baseUrl,
      BETTER_AUTH_DB_PATH: authDb,
    };

    const command = target === 'binary' ? [resolve(root, 'dist/gallery')] : [process.execPath, './server.ts'];
    child = Bun.spawn(command, {
      cwd: root,
      env,
      stdout: 'pipe',
      stderr: 'pipe',
    });

    let logs = '';
    const decoder = new TextDecoder();
    const pump = async (stream: ReadableStream<Uint8Array>) => {
      for await (const chunk of stream) logs += decoder.decode(chunk);
    };
    if (child.stdout instanceof ReadableStream) void pump(child.stdout);
    if (child.stderr instanceof ReadableStream) void pump(child.stderr);

    const deadline = Date.now() + 60_000;
    let health: Response | undefined;
    while (Date.now() < deadline) {
      if (child.exitCode !== null) break;
      try {
        health = await fetch(new URL('/api/health', baseUrl), {signal: AbortSignal.timeout(2_000)});
        if (health.ok) break;
      } catch {
        // not listening yet
      }
      await Bun.sleep(100);
    }

    if (!health?.ok) {
      throw new Error(
        `server did not answer /api/health within 60s (exit=${String(child.exitCode)})\n${logs.slice(-4_000)}`,
      );
    }

    console.log(`base:   ${baseUrl}`);
    console.log(`temp:   ${tempDir}`);
    console.log('');
    await runChecks(baseUrl);
  } finally {
    if (child) {
      child.kill();
      await child.exited;
    }
    if (tempDir) await rm(tempDir, {recursive: true, force: true}).catch(() => undefined);
  }
}

let exitCode = 0;
try {
  await main();
} catch (error) {
  console.error('');
  console.error(`SMOKE ABORTED: ${error instanceof Error ? error.message : String(error)}`);
  exitCode = 1;
}

console.log('');
if (failures.length > 0 || exitCode !== 0) {
  console.log(`${failures.length} of ${results.length} checks failed`);
  for (const failure of failures) console.log(`  - ${failure}`);
  exitCode = 1;
} else if (results.length === 0) {
  console.log('no checks ran');
  exitCode = 1;
} else {
  console.log(`${results.length}/${results.length} checks passed in ${Date.now() - startedAt} ms`);
}
process.exit(exitCode);
