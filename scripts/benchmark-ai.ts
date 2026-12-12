// EDI-43 benchmark: 20 UPFR items for the summary model + neutrality checker.
//
// Real provider (needs a key; this is the only run that says anything about a
// real model):
//
//   bun run benchmark:ai
//
// Mock (no key, no network, no database; proves the pipeline only):
//
//   bun run benchmark:mock
//
// With no key in real mode it prints "no key, not run" and exits 0. It never
// invents results. The real script reads chunks from the local database, so stop
// the dev server first (PGLite allows one process) or point PGLITE_DATA_DIR at a
// copy. Mock mode reads `data/fixtures/upfr-benchmark-items.json` instead.

import {mkdir, writeFile} from 'node:fs/promises';
import demoSummariesFile from '../data/demo/summaries.json';
import fixturesFile from '../data/fixtures/upfr-benchmark-items.json';
import {aiPrices, estimateAiCost, type AiPrices} from '../src/server/ai-cost';
import {closeDatabase, getDatabase} from '../src/server/db';
import {parseSummaryShape, summaryFields, type GeneratedSummary, type SourceChunk} from '../src/server/summary-generator';
import {checkNeutralityPhrases, verifyCitations} from '../src/server/summary-checks';
import {startMockLlmServer} from './mock-llm-server';

const CASES = 20;
const TIMEOUT_MS = 30_000;
const FIXTURES_PATH = 'data/fixtures/upfr-benchmark-items.json';
const MOCK_REPORT_PATH = 'docs/ai-benchmark-mock.json';

const demoSummaries = demoSummariesFile as {items: Array<{title: string}>};
const fixtureData = fixturesFile as {
  items: Array<{id: string; title: string; chunks: Array<{page: number; section: string | null; text: string}>}>;
};

export type Case = {title: string; chunks: SourceChunk[]};

export type Sample = {
  index: number;
  title: string;
  jsonValid: boolean;
  citationsPassed: boolean;
  flags: number;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
};

export type CheckSample = {
  index: number;
  title: string;
  jsonValid: boolean;
  flags: number;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
};

export type BenchmarkOptions = {
  cases: Case[];
  url: string;
  key: string;
  summaryModel: string;
  checkModel: string;
  prices?: AiPrices;
  onProgress?: (line: string) => void;
};

export type BenchmarkResult = {
  cases: number;
  attempted: number;
  succeeded: number;
  samples: Sample[];
  checks: CheckSample[];
  summaryStats: {
    jsonValid: number;
    jsonValidityRate: number;
    citationsPassed: number;
    citationPassRate: number;
    neutralityFlags: number;
    flaggedItems: number;
    latencyP50Ms: number;
    latencyP95Ms: number;
  };
  checkerStats: {
    jsonValid: number;
    jsonValidityRate: number;
    flags: number;
    latencyP50Ms: number;
    latencyP95Ms: number;
  } | null;
  cost: {
    prices: AiPrices;
    summaryUsd: number;
    checkUsd: number;
    perDocumentUsd: number;
    documents: number;
  };
};

export function percentile(values: number[], fraction: number) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(fraction * sorted.length) - 1));
  return sorted[index] ?? 0;
}

function ms(value: number) {
  return `${Math.round(value)} ms`;
}

function percent(value: number) {
  return `${Math.round(value * 100)}%`;
}

function round(value: number, digits = 4) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

async function loadCases(): Promise<Case[]> {
  const db = await getDatabase();
  try {
    let chunks = await db.query<SourceChunk>(`
      SELECT c.page, c.section, c.text
      FROM chunk c JOIN document d ON d.id = c.document_id
      WHERE d.id = 'upfr-policy-2026'
      ORDER BY c.page, c.id
    `);
    if (chunks.length === 0) {
      chunks = await db.query<SourceChunk>(`
        SELECT c.page, c.section, c.text
        FROM chunk c JOIN document d ON d.id = c.document_id
        JOIN society s ON s.id = d.society_id
        WHERE s.id = 'upfr'
        ORDER BY c.page, c.id
      `);
    }
    if (chunks.length === 0) throw new Error('no UPFR chunks in the database; run `bun run ingest:upfr` first');

    const titles = demoSummaries.items.map(item => item.title);
    const window = Math.min(6, chunks.length);
    const cases: Case[] = [];
    for (let index = 0; index < CASES; index += 1) {
      const start = Math.floor((index * Math.max(1, chunks.length - window)) / CASES);
      cases.push({
        title: titles[index % titles.length] ?? `Punct UPFR ${index + 1}`,
        chunks: chunks.slice(start, start + window),
      });
    }
    return cases;
  } finally {
    await closeDatabase();
  }
}

// Offline fixtures extracted from the public UPFR policy PDF. They are read
// only in mock mode, so the mock benchmark needs neither a database nor keys.
export function loadFixtureCases(): Case[] {
  const cases = fixtureData.items.map(item => ({
    title: item.title,
    chunks: item.chunks.map(chunk => ({page: chunk.page, section: chunk.section, text: chunk.text})),
  }));
  if (cases.length !== CASES) {
    throw new Error(`fixtures must contain ${CASES} items, found ${cases.length}`);
  }
  return cases;
}

export const systemPrompt =
  'Ești un editor care explică documente ale societăților de gestiune colectivă pe înțelesul artiștilor, în română simplă. ' +
  'Folosești DOAR fragmentele furnizate. Descrii ce prevede documentul. NU recomanzi cum să voteze cineva. ' +
  'Returnează JSON strict: {"one_line": string, "explanation": string (3–5 propoziții), ' +
  '"impact_performer": string, "impact_songwriter": string, "impact_producer": string, ' +
  '"citations": [{"page": number, "quote": string}]}. Fiecare citat trebuie copiat cuvânt cu cuvânt.';

export function userPrompt(testCase: Case) {
  const context = testCase.chunks
    .map((chunk, index) => `[Fragment ${index + 1}] pagina ${chunk.page}, secțiunea ${chunk.section ?? '—'}\n${chunk.text}`)
    .join('\n\n');
  return `Punct de agendă: ${testCase.title}\n\nFragmente:\n${context}`;
}

async function callModel(
  url: string,
  key: string,
  model: string,
  messages: Array<{role: string; content: string}>,
): Promise<{content: string; inputTokens: number; outputTokens: number; latencyMs: number}> {
  const started = performance.now();
  const response = await fetch(url, {
    method: 'POST',
    headers: {'Content-Type': 'application/json', Authorization: `Bearer ${key}`},
    body: JSON.stringify({model, temperature: 0.1, response_format: {type: 'json_object'}, messages}),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const latencyMs = performance.now() - started;
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json() as {
    choices?: Array<{message?: {content?: string}}>;
    usage?: {prompt_tokens?: number; completion_tokens?: number};
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('empty response');
  return {
    content,
    inputTokens: Number(data.usage?.prompt_tokens ?? 0),
    outputTokens: Number(data.usage?.completion_tokens ?? 0),
    latencyMs,
  };
}

const checkerSystemPrompt =
  'Verifică neutralitatea. Returnează JSON strict: {"flags":[{"field":string,"text":string,"reason":string}]}.';

export {checkerSystemPrompt};

export async function runBenchmark(options: BenchmarkOptions): Promise<BenchmarkResult> {
  const {cases, url, key, summaryModel, checkModel} = options;
  const prices = options.prices ?? aiPrices();
  const progress = options.onProgress ?? (() => undefined);
  const samples: Sample[] = [];
  const checks: CheckSample[] = [];

  for (const [index, testCase] of cases.entries()) {
    try {
      const result = await callModel(url, key, summaryModel, [
        {role: 'system', content: systemPrompt},
        {role: 'user', content: userPrompt(testCase)},
      ]);
      let jsonValid = false;
      let citationsPassed = false;
      let flags = 0;
      let summary: GeneratedSummary | null = null;
      try {
        const parsed = JSON.parse(result.content) as unknown;
        const shape = parseSummaryShape(parsed);
        jsonValid = shape.ok;
        if (shape.ok) {
          summary = shape.summary;
          citationsPassed = verifyCitations(shape.summary.citations, testCase.chunks).every(check => check.ok);
          flags = checkNeutralityPhrases(summaryFields(shape.summary)).length;
        }
      } catch {
        jsonValid = false;
      }
      samples.push({
        index,
        title: testCase.title,
        jsonValid,
        citationsPassed,
        flags,
        latencyMs: result.latencyMs,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
      });
      progress(`  ${index + 1}/${cases.length} ${jsonValid ? 'JSON ok' : 'JSON invalid'} · ${ms(result.latencyMs)}`);

      if (summary && checkModel) {
        const check = await callModel(url, key, checkModel, [
          {role: 'system', content: checkerSystemPrompt},
          {role: 'user', content: JSON.stringify(summaryFields(summary))},
        ]);
        let checkJson = false;
        let checkFlags = 0;
        try {
          const checkParsed = JSON.parse(check.content) as {flags?: unknown};
          checkJson = Array.isArray(checkParsed.flags);
          checkFlags = checkJson ? (checkParsed.flags as unknown[]).length : 0;
        } catch {
          checkJson = false;
        }
        checks.push({
          index,
          title: testCase.title,
          jsonValid: checkJson,
          flags: checkFlags,
          latencyMs: check.latencyMs,
          inputTokens: check.inputTokens,
          outputTokens: check.outputTokens,
        });
      }
    } catch (error) {
      progress(`  ${index + 1}/${cases.length} failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const latencies = samples.map(sample => sample.latencyMs);
  const summaryCost = samples.reduce((total, sample) => (
    total + estimateAiCost('summary', sample.inputTokens, sample.outputTokens, prices)
  ), 0);
  const checkCost = checks.reduce((total, sample) => (
    total + estimateAiCost('check', sample.inputTokens, sample.outputTokens, prices)
  ), 0);
  const documents = samples.length;

  return {
    cases: cases.length,
    attempted: cases.length,
    succeeded: samples.length,
    samples,
    checks,
    summaryStats: {
      jsonValid: samples.filter(sample => sample.jsonValid).length,
      jsonValidityRate: documents > 0 ? round(samples.filter(sample => sample.jsonValid).length / documents) : 0,
      citationsPassed: samples.filter(sample => sample.citationsPassed).length,
      citationPassRate: documents > 0 ? round(samples.filter(sample => sample.citationsPassed).length / documents) : 0,
      neutralityFlags: samples.reduce((total, sample) => total + sample.flags, 0),
      flaggedItems: samples.filter(sample => sample.flags > 0).length,
      latencyP50Ms: Math.round(percentile(latencies, 0.5)),
      latencyP95Ms: Math.round(percentile(latencies, 0.95)),
    },
    checkerStats: checks.length > 0
      ? {
          jsonValid: checks.filter(sample => sample.jsonValid).length,
          jsonValidityRate: round(checks.filter(sample => sample.jsonValid).length / checks.length),
          flags: checks.reduce((total, sample) => total + sample.flags, 0),
          latencyP50Ms: Math.round(percentile(checks.map(sample => sample.latencyMs), 0.5)),
          latencyP95Ms: Math.round(percentile(checks.map(sample => sample.latencyMs), 0.95)),
        }
      : null,
    cost: {
      prices,
      summaryUsd: round(summaryCost, 6),
      checkUsd: round(checkCost, 6),
      perDocumentUsd: documents > 0 ? round((summaryCost + checkCost) / documents, 6) : 0,
      documents,
    },
  };
}

export function buildMockReport(
  result: BenchmarkResult,
  options: {fixturesPath?: string; generatedAt?: string} = {},
) {
  return {
    model: 'mock',
    realProvider: false,
    mode: 'mock',
    generatedAt: options.generatedAt ?? new Date().toISOString(),
    proves: [
      'The summary request/response wire format parses as strict JSON.',
      'Every mock citation is verified verbatim against the fixture page.',
      'The neutrality phrase check and optional checker call run on each summary.',
      'Latency percentiles and the cost formula are measured end to end.',
    ],
    doesNotProve: [
      'Model quality, factual accuracy or Romanian fluency.',
      'Real provider latency, availability, rate limits or price.',
      'That a real model will produce valid JSON or verifiable citations.',
    ],
    protocol: {
      name: 'UPFR 20-item summary benchmark',
      cases: result.cases,
      fixtures: options.fixturesPath ?? FIXTURES_PATH,
      temperature: 0.1,
      responseFormat: 'json_object',
      summaryModel: 'mock',
      checkerModel: 'mock-check',
    },
    summary: {
      attempted: result.attempted,
      succeeded: result.succeeded,
      jsonValid: result.summaryStats.jsonValid,
      jsonValidityRate: result.summaryStats.jsonValidityRate,
      citationsPassed: result.summaryStats.citationsPassed,
      citationPassRate: result.summaryStats.citationPassRate,
      neutralityFlags: result.summaryStats.neutralityFlags,
      flaggedItems: result.summaryStats.flaggedItems,
      latencyMs: {
        p50: result.summaryStats.latencyP50Ms,
        p95: result.summaryStats.latencyP95Ms,
      },
    },
    checker: result.checkerStats
      ? {
          attempted: result.checks.length,
          jsonValid: result.checkerStats.jsonValid,
          jsonValidityRate: result.checkerStats.jsonValidityRate,
          flags: result.checkerStats.flags,
          latencyMs: {
            p50: result.checkerStats.latencyP50Ms,
            p95: result.checkerStats.latencyP95Ms,
          },
        }
      : null,
    cost: {
      currency: 'USD',
      pricesPerMTok: result.cost.prices,
      summaryUsd: result.cost.summaryUsd,
      checkUsd: result.cost.checkUsd,
      perDocumentUsd: result.cost.perDocumentUsd,
      documents: result.cost.documents,
      note: 'Cost is 0 unless AI_PRICE_* / AI_CHECK_PRICE_* are set; the mock never invents prices.',
    },
  };
}

export type MockBenchmarkReport = ReturnType<typeof buildMockReport>;

function printResult(result: BenchmarkResult, summaryModel: string, checkModel: string) {
  console.log('');
  console.log(`Summary model: ${summaryModel}`);
  console.log(`Checker model: ${checkModel || '(not configured)'}`);
  console.log(`JSON validity: ${result.summaryStats.jsonValid}/${result.succeeded} (${percent(result.summaryStats.jsonValidityRate)})`);
  console.log(`Citation pass rate: ${percent(result.summaryStats.citationPassRate)}`);
  console.log(`Neutrality flags (phrase list): ${result.summaryStats.neutralityFlags}`);
  console.log(`Latency p50/p95: ${ms(result.summaryStats.latencyP50Ms)} / ${ms(result.summaryStats.latencyP95Ms)}`);
  if (result.checkerStats) {
    console.log(`Checker JSON validity: ${result.checkerStats.jsonValid}/${result.checks.length}`);
    console.log(`Checker flags: ${result.checkerStats.flags}`);
    console.log(`Checker latency p50/p95: ${ms(result.checkerStats.latencyP50Ms)} / ${ms(result.checkerStats.latencyP95Ms)}`);
  }
  console.log(`Cost per document (price env applied): $${result.cost.perDocumentUsd.toFixed(6)}`);
  console.log('Prices are the values in AI_PRICE_* / AI_CHECK_PRICE_*; confirm them with the provider.');
}

function mockPort() {
  const raw = Bun.env.MOCK_LLM_PORT?.trim();
  if (!raw) return 0;
  const port = Number(raw);
  return Number.isInteger(port) && port >= 0 && port !== 3000 ? port : 0;
}

async function runMockBenchmark() {
  if (Bun.env.MOCK_LLM_FAILURE_RATE?.trim() && Number(Bun.env.MOCK_LLM_FAILURE_RATE) > 0) {
    console.log('Mock failure mode is on: some requests are expected to fail; rates will reflect that.');
  }
  const server = await startMockLlmServer({port: mockPort()});
  try {
    const cases = loadFixtureCases();
    const result = await runBenchmark({
      cases,
      url: server.url,
      key: 'mock-key',
      summaryModel: 'mock',
      checkModel: 'mock-check',
      prices: aiPrices(),
      onProgress: console.log,
    });
    const report = buildMockReport(result);
    await mkdir('docs', {recursive: true});
    await writeFile(MOCK_REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);

    printResult(result, 'mock', 'mock-check');
    console.log('');
    console.log('Mock benchmark: pipeline only, NOT model quality (realProvider: false).');
    console.log(`Report written to ${MOCK_REPORT_PATH}.`);
    console.log('');
    console.log('Summary JSON:');
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await server.stop();
  }
}

async function runRealBenchmark() {
  const url = Bun.env.LLM_API_URL?.trim();
  const key = Bun.env.LLM_API_KEY?.trim();
  const summaryModel = Bun.env.LLM_MODEL?.trim() || 'muse-ember-1.1-free';
  const checkModel = Bun.env.NEUTRALITY_MODEL?.trim() || Bun.env.LLM_CHECK_MODEL?.trim() || '';

  if (!url || !key) {
    console.log('Benchmark AI (UPFR): no key, not run.');
    console.log('  Set LLM_API_URL and LLM_API_KEY to run the 20-item protocol.');
    console.log('  For the offline pipeline check run `bun run benchmark:mock` (no key needed).');
    console.log('  JSON validity: not run (no key)');
    console.log('  Citation pass rate: not run (no key)');
    console.log('  Neutrality flags: not run (no key)');
    console.log('  Latency p50/p95: not run (no key)');
    console.log('  Cost per document: not run (no key)');
    return;
  }

  const cases = await loadCases();
  if (cases.length !== CASES) {
    console.log(`Protocol expects ${CASES} items; the database yielded ${cases.length}. Results are partial.`);
  }

  const result = await runBenchmark({
    cases,
    url,
    key,
    summaryModel,
    checkModel,
    onProgress: console.log,
  });
  if (result.samples.length === 0) {
    console.log('No successful sample; nothing to aggregate.');
    return;
  }
  printResult(result, summaryModel, checkModel);
}

async function main() {
  const args = new Set(process.argv.slice(2));
  if (args.has('--mock')) {
    await runMockBenchmark();
    return;
  }
  await runRealBenchmark();
}

if (import.meta.main) {
  try {
    await main();
  } catch (error) {
    console.error(`Benchmark failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  } finally {
    await closeDatabase().catch(() => undefined);
  }
}
