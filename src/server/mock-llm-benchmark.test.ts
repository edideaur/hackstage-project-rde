// EDI-43 focused tests: the mock LLM answers in the exact shapes the summary,
// checker and ask pipelines expect, and the benchmark reports "mock" clearly.
// No network beyond 127.0.0.1, no database, no provider key.

import {afterAll, beforeAll, describe, expect, test} from 'bun:test';
import fixturesFile from '../../data/fixtures/upfr-benchmark-items.json';
import {
  buildMockReport,
  checkerSystemPrompt,
  loadFixtureCases,
  runBenchmark,
  systemPrompt,
  userPrompt,
} from '../../scripts/benchmark-ai';
import {startMockLlmServer, type MockLlmServer} from '../../scripts/mock-llm-server';
import {parseSummaryShape, summaryFields} from '../server/summary-generator';
import {checkNeutralityPhrases, verifyCitations} from '../server/summary-checks';

type ChatBody = {
  object?: string;
  choices?: Array<{message?: {role?: string; content?: string}}>;
  usage?: {prompt_tokens?: number; completion_tokens?: number};
};

let server: MockLlmServer;

function post(messages: Array<{role: string; content: string}>) {
  return fetch(server.url, {
    method: 'POST',
    headers: {'Content-Type': 'application/json', Authorization: 'Bearer mock-key'},
    body: JSON.stringify({model: 'mock', temperature: 0.1, response_format: {type: 'json_object'}, messages}),
  });
}

async function completion(messages: Array<{role: string; content: string}>) {
  const response = await post(messages);
  const body = await response.json() as ChatBody;
  return {
    status: response.status,
    body,
    content: body.choices?.[0]?.message?.content ?? '',
  };
}

beforeAll(async () => {
  server = await startMockLlmServer({port: 0, latencyMs: 0, failureRate: 0, neutralityFlags: false});
});

afterAll(async () => {
  await server.stop();
});

describe('UPFR mock fixtures', () => {
  test('contain 20 UPFR items with usable chunks and pages', () => {
    expect(fixturesFile.items).toHaveLength(20);
    for (const item of fixturesFile.items) {
      expect(item.id.startsWith('upfr-fixture-')).toBe(true);
      expect(item.title.length).toBeGreaterThan(10);
      expect(item.chunks.length).toBeGreaterThan(0);
      for (const chunk of item.chunks) {
        expect(Number.isInteger(chunk.page)).toBe(true);
        expect(chunk.page).toBeGreaterThan(0);
        expect(chunk.text.length).toBeGreaterThan(50);
      }
    }
    expect(loadFixtureCases()).toHaveLength(20);
  });
});

describe('mock LLM server', () => {
  test('returns valid strict JSON for a summary prompt and passes citation checks', async () => {
    const testCase = loadFixtureCases()[0]!;
    const result = await completion([
      {role: 'system', content: systemPrompt},
      {role: 'user', content: userPrompt(testCase)},
    ]);

    expect(result.status).toBe(200);
    expect(result.body.object).toBe('chat.completion');
    expect(result.body.usage?.prompt_tokens).toBeGreaterThan(0);
    expect(result.body.usage?.completion_tokens).toBeGreaterThan(0);

    const shape = parseSummaryShape(JSON.parse(result.content));
    expect(shape.ok).toBe(true);
    if (shape.ok) {
      expect(shape.summary.citations.length).toBeGreaterThan(0);
      expect(verifyCitations(shape.summary.citations, testCase.chunks).every(check => check.ok)).toBe(true);
      expect(checkNeutralityPhrases(summaryFields(shape.summary))).toHaveLength(0);
    }
  });

  test('returns an empty flag list for a neutral summary check', async () => {
    const result = await completion([
      {role: 'system', content: checkerSystemPrompt},
      {role: 'user', content: JSON.stringify({one_line: 'Documentul descrie regula.'})},
    ]);
    expect(result.status).toBe(200);
    const parsed = JSON.parse(result.content) as {flags?: unknown};
    expect(Array.isArray(parsed.flags)).toBe(true);
    expect(parsed.flags).toHaveLength(0);
  });

  test('returns a canned, citable answer for a Q&A prompt', async () => {
    const testCase = loadFixtureCases()[1]!;
    const chunk = testCase.chunks[0]!;
    const result = await completion([
      {
        role: 'system',
        content: 'Răspunde în română, doar din fragmentele furnizate. Returnează JSON strict: {"answer": string, "citations": [...]}',
      },
      {
        role: 'user',
        content: `Întrebare: Ce prevede politica?\n\nFragmente:\n[Sursa 1] Politica UPFR, pagina ${chunk.page}, secțiunea ${chunk.section ?? '—'}\n${chunk.text}`,
      },
    ]);
    expect(result.status).toBe(200);
    const parsed = JSON.parse(result.content) as {answer?: unknown; citations?: Array<{page?: number; quote?: string}>};
    expect(typeof parsed.answer).toBe('string');
    expect(String(parsed.answer ?? '').length).toBeGreaterThan(0);
    expect(parsed.citations?.length).toBeGreaterThan(0);
    const citation = parsed.citations![0]!;
    expect(citation.page).toBe(chunk.page);
    expect(chunk.text.includes(citation.quote ?? '')).toBe(true);
  });

  test('neutrality-flag mode injects a phrase and a checker flag', async () => {
    const flagged = await startMockLlmServer({port: 0, latencyMs: 0, failureRate: 0, neutralityFlags: true});
    try {
      const testCase = loadFixtureCases()[2]!;
      const summaryResponse = await fetch(flagged.url, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          model: 'mock',
          messages: [
            {role: 'system', content: systemPrompt},
            {role: 'user', content: userPrompt(testCase)},
          ],
        }),
      });
      const summaryBody = await summaryResponse.json() as ChatBody;
      const shape = parseSummaryShape(JSON.parse(summaryBody.choices?.[0]?.message?.content ?? ''));
      expect(shape.ok).toBe(true);
      if (!shape.ok) throw new Error(`mock summary rejected: ${shape.errors.join('; ')}`);
      expect(checkNeutralityPhrases(summaryFields(shape.summary)).length).toBeGreaterThan(0);

      const checkResponse = await fetch(flagged.url, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          model: 'mock-check',
          messages: [
            {role: 'system', content: checkerSystemPrompt},
            {role: 'user', content: JSON.stringify(summaryFields(shape.summary))},
          ],
        }),
      });
      const checkBody = await checkResponse.json() as ChatBody;
      const parsed = JSON.parse(checkBody.choices?.[0]?.message?.content ?? '') as {flags?: unknown[]};
      expect(parsed.flags).toHaveLength(1);
    } finally {
      await flagged.stop();
    }
  });

  test('failure mode returns HTTP 500 and invalid-json mode returns unparseable content', async () => {
    const httpFailure = await startMockLlmServer({port: 0, failureRate: 1, failureMode: 'http'});
    try {
      const response = await fetch(httpFailure.url, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({model: 'mock', messages: [{role: 'user', content: 'Punct de agendă: x'}]}),
      });
      expect(response.status).toBe(500);
    } finally {
      await httpFailure.stop();
    }

    const jsonFailure = await startMockLlmServer({port: 0, failureRate: 1, failureMode: 'invalid-json'});
    try {
      const testCase = loadFixtureCases()[0]!;
      const response = await fetch(jsonFailure.url, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          model: 'mock',
          messages: [
            {role: 'system', content: systemPrompt},
            {role: 'user', content: userPrompt(testCase)},
          ],
        }),
      });
      const body = await response.json() as ChatBody;
      expect(response.status).toBe(200);
      expect(() => JSON.parse(body.choices?.[0]?.message?.content ?? '')).toThrow();
    } finally {
      await jsonFailure.stop();
    }
  });
});

describe('mock benchmark report', () => {
  test('runs all 20 fixtures and labels the result as mock, not a real provider', async () => {
    const result = await runBenchmark({
      cases: loadFixtureCases(),
      url: server.url,
      key: 'mock-key',
      summaryModel: 'mock',
      checkModel: 'mock-check',
    });

    expect(result.attempted).toBe(20);
    expect(result.succeeded).toBe(20);
    expect(result.summaryStats.jsonValid).toBe(20);
    expect(result.summaryStats.citationPassRate).toBe(1);
    expect(result.summaryStats.neutralityFlags).toBe(0);
    expect(result.checkerStats?.jsonValid).toBe(20);
    expect(result.checkerStats?.flags).toBe(0);

    const report = buildMockReport(result, {generatedAt: '2026-12-12T00:00:00.000Z'});
    expect(report.model).toBe('mock');
    expect(report.realProvider).toBe(false);
    expect(report.mode).toBe('mock');
    expect(report.protocol.cases).toBe(20);
    expect(report.summary.attempted).toBe(20);
    expect(report.summary.jsonValid).toBe(20);
    expect(report.summary.citationsPassed).toBe(20);
    expect(report.summary.latencyMs.p50).toBeGreaterThanOrEqual(0);
    expect(report.summary.latencyMs.p95).toBeGreaterThanOrEqual(report.summary.latencyMs.p50);
    expect(report.doesNotProve.length).toBeGreaterThan(0);
    expect(report.cost.pricesPerMTok.inputPerMTok).toBe(0);
  });
});
