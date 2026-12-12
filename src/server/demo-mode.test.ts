import {afterAll, beforeAll, describe, expect, test} from 'bun:test';
import {answerFromDemo} from './ask-api';
import {demoQuestions, demoSummaries, isDemoMode, matchCachedAnswer} from './demo-mode';
import {generateDraftForItem, generateSummary} from './summary-generator';

// A demo run must never reach the network. Any of these tests failing with a
// fetch error would mean the offline guarantee is broken.
const originalFetch = globalThis.fetch;
const originalDemoMode = Bun.env.DEMO_MODE;

beforeAll(() => {
  Bun.env.DEMO_MODE = '1';
  globalThis.fetch = (() => {
    throw new Error('outbound fetch is not allowed in demo mode');
  }) as unknown as typeof fetch;
});

afterAll(() => {
  globalThis.fetch = originalFetch;
  if (originalDemoMode === undefined) delete Bun.env.DEMO_MODE;
  else Bun.env.DEMO_MODE = originalDemoMode;
});

describe('DEMO_MODE flag', () => {
  test('accepts the documented values only', () => {
    expect(isDemoMode('1')).toBe(true);
    expect(isDemoMode('true')).toBe(true);
    expect(isDemoMode('TRUE')).toBe(true);
    expect(isDemoMode('0')).toBe(false);
    expect(isDemoMode('')).toBe(false);
    expect(isDemoMode('off')).toBe(false);
  });
});

describe('cached document answers', () => {
  test('returns the committed answer and citations for a known question', () => {
    const question = 'Ce trebuie să raporteze un producător despre YouTube?';
    const result = answerFromDemo(question);
    const expected = demoQuestions.questions.find(entry => entry.question === question);

    expect(result.answered).toBe(true);
    expect(result.cached).toBe(true);
    expect(result.demo).toBe(true);
    expect(result.answer).toBe(expected?.answer ?? '');
    expect(result.answer.length).toBeGreaterThan(40);
    expect(result.citations.length).toBeGreaterThan(0);
    for (const citation of result.citations) {
      expect(citation.page).toBeGreaterThan(0);
      expect(citation.quote.length).toBeGreaterThanOrEqual(10);
      expect(citation.sourceUrl).toContain('#page=');
    }
  });

  test('matches accents, case and punctuation', () => {
    const canonical = 'Ce se întâmplă cu sumele nerevendicate?';
    expect(matchCachedAnswer(canonical)?.id).toBe('qa-unclaimed');
    expect(matchCachedAnswer('CE SE INTAMPLA CU SUMELE NEREVENDICATE')?.id).toBe('qa-unclaimed');
    expect(matchCachedAnswer('  ce   se intampla cu sumele nerevendicate?  ')?.id).toBe('qa-unclaimed');
    expect(matchCachedAnswer('Care este termenul pentru raportarea trimestrială YouTube?')?.id)
      .toBe('qa-reporting-deadline');
  });

  test('unknown question returns the offline message without fetch', () => {
    const result = answerFromDemo('Care este rețeta preferată a echipei pentru prânz?');
    expect(result.answered).toBe(false);
    expect(result.cached).toBe(false);
    expect(result.answer).toContain('Mod demo');
    expect(result.answer).toContain('nu facem apeluri către internet');
    expect(result.citations).toEqual([]);
    expect(result.suggestions.length).toBeGreaterThan(0);
  });

  test('citations already verified in the local chunks keep the document title', () => {
    const result = answerFromDemo('Ce surse digitale sunt luate în calcul la repartizare?', [{
      id: 'chunk-1',
      page: 11,
      section: '3.5.2',
      text: 'Sursele digitale luate în considerare în cadrul procesului de repartiție se limitează exclusiv la YouTube.',
      title: 'Politica Generală de Repartiție 2026',
      source_url: 'https://upfr.ro/politica.pdf',
      document_id: 'upfr-policy-2026',
    }]);
    expect(result.citations[0]?.documentTitle).toBe('Politica Generală de Repartiție 2026');
    expect(result.citations[0]?.sourceUrl).toBe('https://upfr.ro/politica.pdf#page=11');
  });
});

describe('pre-generated summaries', () => {
  // Any database access would throw: demo mode must answer from the JSON alone.
  const unavailableDb = {
    driver: 'pglite' as const,
    query: () => {
      throw new Error('database must not be queried in demo mode');
    },
    exec: () => {
      throw new Error('database must not be queried in demo mode');
    },
    close: async () => undefined,
  };

  test('generateDraftForItem serves the cached summary with source pre-generated', async () => {
    const result = await generateDraftForItem(unavailableDb, 'upfr-yt-single-source', 'demo@quorum.test');
    expect(result.status).toBe('cached');
    if (result.status !== 'cached') return;
    expect(result.source).toBe('pre-generated');
    const seeded = demoSummaries.items.find(item => item.id === 'upfr-yt-single-source');
    expect(result.summary.oneLine).toBe(seeded?.summary_short ?? '');
    expect(result.summary.explanation).toBe(seeded?.summary_long ?? '');
    expect(result.summary.citations.length).toBeGreaterThan(0);
  });

  test('generateSummary refuses to call the model', async () => {
    const result = await generateSummary('Test', [{
      page: 11,
      section: '3.5.2',
      text: 'Sursele digitale luate în considerare în cadrul procesului de repartiție se limitează exclusiv la YouTube.',
    }]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('Mod demo');
  });

  test('an item without pre-generated content degrades to a clear fallback', async () => {
    const result = await generateDraftForItem(unavailableDb, 'item-inexistent', 'demo@quorum.test');
    expect(result.status).toBe('fallback');
    if (result.status !== 'fallback') return;
    expect(result.reason).toContain('Mod demo');
  });
});

describe('committed demo seeds', () => {
  const isoDate = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/;

  test('summaries validate against the agenda shape', () => {
    expect(demoSummaries.version).toBe(1);
    expect(demoSummaries.items).toHaveLength(3);
    expect(demoSummaries.generatedAt).toMatch(isoDate);
    expect(demoSummaries.source.sha256).toMatch(/^[a-f0-9]{64}$/);

    const ids = new Set<string>();
    for (const item of demoSummaries.items) {
      expect(item.id).toBeTruthy();
      expect(ids.has(item.id)).toBe(false);
      ids.add(item.id);
      expect(item.assemblyId).toBeTruthy();
      expect(item.order).toBeGreaterThan(0);
      expect(item.title.length).toBeGreaterThan(10);
      expect(item.summary_short.length).toBeGreaterThan(20);
      expect(item.summary_long.length).toBeGreaterThan(80);
      expect(item.impact_performer.length).toBeGreaterThan(20);
      expect(item.impact_songwriter.length).toBeGreaterThan(20);
      expect(item.impact_producer.length).toBeGreaterThan(20);
      expect(item.cached).toBe(true);
      expect(item.reviewedAt).toBeTruthy();
      expect(item.generatedAt).toMatch(isoDate);
      expect(item.source.sourceUrl.startsWith('https://upfr.ro/')).toBe(true);
      expect(item.source.sha256).toMatch(/^[a-f0-9]{64}$/);
      expect(item.source.pages.length).toBeGreaterThan(0);
      expect(item.citations.length).toBeGreaterThan(0);
      for (const citation of item.citations) {
        expect(Number.isInteger(citation.page) && citation.page > 0).toBe(true);
        expect(citation.quote.length).toBeGreaterThanOrEqual(10);
        expect(item.source.pages).toContain(citation.page);
      }
    }
  });

  test('Q&A cache has 4–6 grounded, cached questions', () => {
    expect(demoQuestions.version).toBe(1);
    expect(demoQuestions.questions.length).toBeGreaterThanOrEqual(4);
    expect(demoQuestions.questions.length).toBeLessThanOrEqual(6);
    const ids = new Set<string>();
    for (const entry of demoQuestions.questions) {
      expect(entry.cached).toBe(true);
      expect(entry.question.length).toBeGreaterThan(10);
      expect(entry.answer.length).toBeGreaterThan(40);
      expect(entry.citations.length).toBeGreaterThan(0);
      expect(ids.has(entry.id)).toBe(false);
      ids.add(entry.id);
      for (const citation of entry.citations) {
        expect(citation.page).toBeGreaterThan(0);
        expect(citation.quote.length).toBeGreaterThanOrEqual(10);
        expect(citation.sourceUrl).toContain(`#page=${citation.page}`);
        expect(citation.documentTitle).toBeTruthy();
      }
    }
  });
});
