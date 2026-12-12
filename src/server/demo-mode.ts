import qaFileRaw from '../../data/demo/qa.json';
import summariesFileRaw from '../../data/demo/summaries.json';

// Offline-safe demo content. Both JSON files are committed under data/demo and
// imported at build time, so the compiled binary never reads them from disk and
// the demo keeps working with the network disabled. They are written by
// `bun run demo:precache` from the approved agenda rows (see docs/demo-mode.md).
//
//   DEMO_MODE=1   serve the pre-generated summaries and cached Q&A only; never
//                 call the language model.

export type DemoCitation = {
  page: number;
  quote: string;
  section?: string;
};

export type DemoSource = {
  documentId: string;
  documentTitle: string;
  sourceUrl: string;
  filePath: string;
  sha256: string;
  pages: number[];
};

export type DemoSummary = {
  id: string;
  assemblyId: string;
  order: number;
  title: string;
  summary_short: string;
  summary_long: string;
  impact_performer: string;
  impact_songwriter: string;
  impact_producer: string;
  citations: DemoCitation[];
  source: DemoSource;
  generatedAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
  cached: boolean;
};

export type CachedAnswerCitation = {
  page: number;
  quote: string;
  section?: string;
  documentTitle: string;
  sourceUrl: string;
};

export type DemoQuestion = {
  id: string;
  question: string;
  aliases: string[];
  answer: string;
  citations: CachedAnswerCitation[];
  cached: boolean;
};

export type DemoSummariesFile = {
  version: number;
  generatedAt: string;
  generatedBy: string;
  source: Omit<DemoSource, 'pages'>;
  items: DemoSummary[];
};

export type DemoQaFile = {
  version: number;
  generatedAt: string;
  generatedBy: string;
  source: Omit<DemoSource, 'pages'>;
  questions: DemoQuestion[];
};

// The generated JSON is validated by scripts/precache-demo.ts and by
// src/server/demo-mode.test.ts; this cast only avoids literal-type friction.
export const demoSummaries = summariesFileRaw as unknown as DemoSummariesFile;
export const demoQuestions = qaFileRaw as unknown as DemoQaFile;

export const demoModeLabel = 'Mod demo: conținut pre-generat';
export const preGeneratedLabel = 'Pre-generat pentru demo';
export const demoOfflineAnswer =
  'Mod demo: răspunsul nu este în cache și nu facem apeluri către internet. ' +
  'Încearcă una dintre întrebările pregătite pentru demonstrație.';

// Accepts the documented values plus the common shell spellings.
export function isDemoMode(value: string | undefined = Bun.env.DEMO_MODE): boolean {
  if (!value) return false;
  return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
}

// Accent-, case- and punctuation-insensitive form used to match demo questions.
export function normaliseQuestion(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function demoSummaryFor(itemId: string): DemoSummary | null {
  return demoSummaries.items.find(item => item.id === itemId) ?? null;
}

export function matchCachedAnswer(question: string): DemoQuestion | null {
  const wanted = normaliseQuestion(question);
  if (wanted === '') return null;
  for (const entry of demoQuestions.questions) {
    const candidates = [entry.question, ...entry.aliases].map(normaliseQuestion);
    if (candidates.includes(wanted)) return entry;
  }
  return null;
}

export type DemoStatus = {
  mode: boolean;
  label: string;
  preGeneratedLabel: string;
  summaries: number;
  questions: number;
  generatedAt: string | null;
  documentSha256: string | null;
};

// Small, public status field so the UI can show the demo badge and the admin
// screen can explain why regeneration is disabled.
export function demoStatus(): DemoStatus {
  return {
    mode: isDemoMode(),
    label: demoModeLabel,
    preGeneratedLabel,
    summaries: demoSummaries.items.length,
    questions: demoQuestions.questions.length,
    generatedAt: demoSummaries.generatedAt || null,
    documentSha256: demoSummaries.source?.sha256 ?? null,
  };
}
