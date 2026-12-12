// EDI-43 benchmark: Muse Ember 1.1 Free summary + Haiku-class neutrality checker
// on the UPFR policy. Runs only when LLM_API_URL and LLM_API_KEY are set.
//
//   bun run benchmark:ai
//
// With no key it prints "no key, not run" and exits 0. It never invents results.
// The script reads chunks from the local database, so stop the dev server first
// (PGLite allows one process) or point PGLITE_DATA_DIR at a copy.

import demoSummariesFile from '../data/demo/summaries.json';
import {aiPrices, estimateAiCost} from '../src/server/ai-cost';
import {closeDatabase, getDatabase} from '../src/server/db';
import {parseSummaryShape, summaryFields, type SourceChunk} from '../src/server/summary-generator';
import {checkNeutralityPhrases, verifyCitations} from '../src/server/summary-checks';

const CASES = 20;
const TIMEOUT_MS = 30_000;

const demoSummaries = demoSummariesFile as {items: Array<{title: string}>};

type Case = {title: string; chunks: SourceChunk[]};
type Sample = {
  jsonValid: boolean;
  citationsPassed: boolean;
  flags: number;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
};
type CheckSample = {jsonValid: boolean; flags: number; latencyMs: number; inputTokens: number; outputTokens: number};

function percentile(values: number[], fraction: number) {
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

const systemPrompt =
  'Ești un editor care explică documente ale societăților de gestiune colectivă pe înțelesul artiștilor, în română simplă. ' +
  'Folosești DOAR fragmentele furnizate. Descrii ce prevede documentul. NU recomanzi cum să voteze cineva. ' +
  'Returnează JSON strict: {"one_line": string, "explanation": string (3–5 propoziții), ' +
  '"impact_performer": string, "impact_songwriter": string, "impact_producer": string, ' +
  '"citations": [{"page": number, "quote": string}]}. Fiecare citat trebuie copiat cuvânt cu cuvânt.';

function userPrompt(testCase: Case) {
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

async function main() {
  const url = Bun.env.LLM_API_URL?.trim();
  const key = Bun.env.LLM_API_KEY?.trim();
  const summaryModel = Bun.env.LLM_MODEL?.trim() || 'muse-ember-1.1-free';
  const checkModel = Bun.env.NEUTRALITY_MODEL?.trim() || Bun.env.LLM_CHECK_MODEL?.trim() || '';
  const prices = aiPrices();

  if (!url || !key) {
    console.log('Benchmark AI (UPFR): no key, not run.');
    console.log('  Set LLM_API_URL and LLM_API_KEY to run the 20-item protocol.');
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
      try {
        const parsed = JSON.parse(result.content) as unknown;
        const shape = parseSummaryShape(parsed);
        jsonValid = shape.ok;
        if (shape.ok) {
          citationsPassed = verifyCitations(shape.summary.citations, testCase.chunks).every(check => check.ok);
          flags = checkNeutralityPhrases(summaryFields(shape.summary)).length;

          if (checkModel) {
            const check = await callModel(url, key, checkModel, [
              {
                role: 'system',
                content: 'Verifică neutralitatea. Returnează JSON strict: {"flags":[{"field":string,"text":string,"reason":string}]}.',
              },
              {role: 'user', content: JSON.stringify(summaryFields(shape.summary))},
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
              jsonValid: checkJson,
              flags: checkFlags,
              latencyMs: check.latencyMs,
              inputTokens: check.inputTokens,
              outputTokens: check.outputTokens,
            });
          }
        }
      } catch {
        jsonValid = false;
      }
      samples.push({
        jsonValid,
        citationsPassed,
        flags,
        latencyMs: result.latencyMs,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
      });
      console.log(`  ${index + 1}/${cases.length} ${jsonValid ? 'JSON ok' : 'JSON invalid'} · ${ms(result.latencyMs)}`);
    } catch (error) {
      console.log(`  ${index + 1}/${cases.length} failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (samples.length === 0) {
    console.log('No successful sample; nothing to aggregate.');
    return;
  }

  const latencies = samples.map(sample => sample.latencyMs);
  const summaryCost = samples.reduce((total, sample) => (
    total + estimateAiCost('summary', sample.inputTokens, sample.outputTokens, prices)
  ), 0);
  const checkCost = checks.reduce((total, sample) => (
    total + estimateAiCost('check', sample.inputTokens, sample.outputTokens, prices)
  ), 0);
  const documentCost = (summaryCost + checkCost) / samples.length;

  console.log('');
  console.log(`Summary model: ${summaryModel}`);
  console.log(`Checker model: ${checkModel || '(not configured)'}`);
  console.log(`JSON validity: ${samples.filter(sample => sample.jsonValid).length}/${samples.length}`);
  console.log(`Citation pass rate: ${percent(samples.filter(sample => sample.citationsPassed).length / samples.length)}`);
  console.log(`Neutrality flags (phrase list): ${samples.reduce((total, sample) => total + sample.flags, 0)}`);
  console.log(`Latency p50/p95: ${ms(percentile(latencies, 0.5))} / ${ms(percentile(latencies, 0.95))}`);
  if (checks.length > 0) {
    const checkLatencies = checks.map(sample => sample.latencyMs);
    console.log(`Checker JSON validity: ${checks.filter(sample => sample.jsonValid).length}/${checks.length}`);
    console.log(`Checker flags: ${checks.reduce((total, sample) => total + sample.flags, 0)}`);
    console.log(`Checker latency p50/p95: ${ms(percentile(checkLatencies, 0.5))} / ${ms(percentile(checkLatencies, 0.95))}`);
  }
  console.log(`Cost per document (price env applied): $${documentCost.toFixed(6)}`);
  console.log('Prices are the values in AI_PRICE_* / AI_CHECK_PRICE_*; confirm them with the provider.');
}

try {
  await main();
} catch (error) {
  console.error(`Benchmark failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  await closeDatabase().catch(() => undefined);
}
