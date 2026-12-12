// Pre-generate the offline demo cache:
//   bun run demo:precache
//
// Writes data/demo/summaries.json (the three approved UPFR agenda rows) and
// data/demo/qa.json (representative document questions with grounded answers).
// Both files are committed and imported at build time; the app never reads them
// from disk at runtime and never calls the model while DEMO_MODE is on.
//
// With DATABASE_URL unset the local PGlite database is used. Stop the dev server
// first (PGlite allows one process at a time), or point PGLITE_DATA_DIR at a
// throwaway directory. If the database cannot be read, the committed seed rows
// in src/server/seed.ts are exported instead.
//
// Regenerate after the source PDF changes:
//   bun run ingest:upfr --force && bun run demo:precache

import {mkdir, rename, writeFile} from 'node:fs/promises';
import {dirname} from 'node:path';
import {closeDatabase, ensureDatabase, type Database} from '../src/server/db';
import {agendaSeed, chunkSeed, upfrPolicySource} from '../src/server/seed';

const SUMMARY_PATH = 'data/demo/summaries.json';
const QA_PATH = 'data/demo/qa.json';
const MIN_QA = 4;
const MAX_QA = 6;

type Citation = {page: number; quote: string; section?: string};

type DbAgendaRow = {
  id: string;
  assembly_id: string;
  order_index: number;
  title: string;
  summary_short: string;
  summary_long: string;
  impact_performer: string | null;
  impact_songwriter: string | null;
  impact_producer: string | null;
  citations: unknown;
  reviewed_by: string | null;
  reviewed_at: string | Date | null;
};

type SummaryItem = {
  id: string;
  assemblyId: string;
  order: number;
  title: string;
  summary_short: string;
  summary_long: string;
  impact_performer: string;
  impact_songwriter: string;
  impact_producer: string;
  citations: Citation[];
  source: {
    documentId: string;
    documentTitle: string;
    sourceUrl: string;
    filePath: string;
    sha256: string;
    pages: number[];
  };
  generatedAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
  cached: true;
};

type QaCitation = {
  page: number;
  quote: string;
  section: string;
  documentTitle: string;
  sourceUrl: string;
};

type QaItem = {
  id: string;
  question: string;
  aliases: string[];
  answer: string;
  citations: QaCitation[];
  cached: true;
};

// Same normalisation the review screen and the ingestion check use.
function normalizeForQuote(value: string) {
  return value
    .normalize('NFC')
    .replace(/\u00ad/g, '')
    .replace(/[„”“"«»]/g, '"')
    .replace(/[’‘`´]/g, "'")
    .replace(/[–—−]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

// Deterministic serialisation: keys sorted at every level, so re-running the
// script only changes values that really changed.
function stableStringify(value: unknown): string {
  const sort = (input: unknown): unknown => {
    if (Array.isArray(input)) return input.map(sort);
    if (input && typeof input === 'object') {
      return Object.fromEntries(
        Object.keys(input as Record<string, unknown>)
          .sort()
          .map(key => [key, sort((input as Record<string, unknown>)[key])]),
      );
    }
    return input;
  };
  return `${JSON.stringify(sort(value), null, 2)}\n`;
}

async function atomicWrite(path: string, content: string) {
  await mkdir(dirname(path), {recursive: true});
  const temporary = `${path}.tmp`;
  await writeFile(temporary, content, 'utf8');
  await rename(temporary, path);
}

function parseCitations(value: unknown): Citation[] {
  let parsed: unknown = value;
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];
  const citations: Citation[] = [];
  for (const entry of parsed) {
    if (!entry || typeof entry !== 'object') continue;
    const {page, quote, section} = entry as Record<string, unknown>;
    if (typeof page === 'number' && Number.isInteger(page) && page > 0 &&
        typeof quote === 'string' && quote.trim().length >= 10) {
      citations.push({
        page,
        quote: quote.trim(),
        ...(typeof section === 'string' ? {section} : {}),
      });
    }
  }
  return citations;
}

function iso(value: string | Date | null) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : value;
}

async function readPages(db: Database) {
  const rows = await db.query<{page: number; text: string}>(
    'SELECT page, text FROM chunk WHERE document_id = $1 ORDER BY page, id',
    [upfrPolicySource.documentId],
  );
  const pages = new Map<number, string>();
  for (const row of rows) {
    pages.set(row.page, `${pages.get(row.page) ?? ''} ${row.text}`.trim());
  }
  return pages;
}

function seedPages() {
  const pages = new Map<number, string>();
  for (const chunk of chunkSeed) {
    pages.set(chunk.page, `${pages.get(chunk.page) ?? ''} ${chunk.text}`.trim());
  }
  return pages;
}

// Every exported quote must appear verbatim (ignoring whitespace and quote
// style) on the page it names. A stale cache would break the demo's promise.
function assertGrounded(items: Array<{id: string; citations: Citation[]}>, pages: Map<number, string>) {
  const failures: string[] = [];
  for (const item of items) {
    if (item.citations.length === 0) failures.push(`${item.id}: nicio citare`);
    for (const citation of item.citations) {
      const pageText = normalizeForQuote(pages.get(citation.page) ?? '');
      if (!pageText.includes(normalizeForQuote(citation.quote))) {
        failures.push(`${item.id}: citatul de la pagina ${citation.page} nu apare în text`);
      }
    }
  }
  if (failures.length > 0) {
    throw new Error(`Citările nu sunt verificabile:\n  ${failures.join('\n  ')}`);
  }
}

async function fromDatabase(db: Database, generatedAt: string) {
  const rows = await db.query<DbAgendaRow>(`
    SELECT ai.id, ai.assembly_id, ai.order_index, ai.title, ai.summary_short, ai.summary_long,
           ai.impact_performer, ai.impact_songwriter, ai.impact_producer, ai.citations,
           ai.reviewed_by, ai.reviewed_at
    FROM agenda_item ai
    JOIN assembly a ON a.id = ai.assembly_id
    WHERE a.society_id = 'upfr' AND ai.status = 'approved'
    ORDER BY ai.order_index
  `);
  return rows.map<SummaryItem>(row => {
    const citations = parseCitations(row.citations);
    return {
      id: row.id,
      assemblyId: row.assembly_id,
      order: row.order_index,
      title: row.title,
      summary_short: row.summary_short,
      summary_long: row.summary_long,
      impact_performer: row.impact_performer ?? '',
      impact_songwriter: row.impact_songwriter ?? '',
      impact_producer: row.impact_producer ?? '',
      citations,
      source: {
        documentId: upfrPolicySource.documentId,
        documentTitle: upfrPolicySource.documentTitle,
        sourceUrl: upfrPolicySource.sourceUrl,
        filePath: upfrPolicySource.filePath,
        sha256: upfrPolicySource.sha256,
        pages: [...new Set(citations.map(citation => citation.page))].sort((a, b) => a - b),
      },
      generatedAt,
      reviewedAt: iso(row.reviewed_at),
      reviewedBy: row.reviewed_by,
      cached: true,
    };
  });
}

// Only used when the database cannot be opened. These are exactly the rows
// seedDatabase() inserts, not newly written copy.
function fromSeed(generatedAt: string) {
  return agendaSeed.map<SummaryItem>(item => ({
    id: item.id,
    assemblyId: 'upfr-aga-2026',
    order: item.order,
    title: item.title,
    summary_short: item.short,
    summary_long: item.long,
    impact_performer: item.performer,
    impact_songwriter: item.songwriter,
    impact_producer: item.producer,
    citations: item.citations.map(({page, quote, section}) => ({page, quote, section})),
    source: {
      documentId: upfrPolicySource.documentId,
      documentTitle: upfrPolicySource.documentTitle,
      sourceUrl: upfrPolicySource.sourceUrl,
      filePath: upfrPolicySource.filePath,
      sha256: upfrPolicySource.sha256,
      pages: [...new Set(item.citations.map(citation => citation.page))].sort((a, b) => a - b),
    },
    generatedAt,
    reviewedAt: generatedAt,
    reviewedBy: 'Echipa Quorum',
    cached: true,
  }));
}

// Representative demo questions. Answers only restate clauses that exist in the
// indexed chunks; nothing here is invented and no answer recommends a vote.
const qaDrafts: Array<{
  id: string;
  question: string;
  aliases: string[];
  answer: string;
  citations: Array<{page: number; quote: string; section: string}>;
}> = [
  {
    id: 'qa-youtube-reporting',
    question: 'Ce trebuie să raporteze un producător despre YouTube?',
    aliases: [
      'ce raportează producătorii despre youtube',
      'ce conține raportul youtube',
      'ce date raportează producătorul',
    ],
    answer:
      'Documentul spune că fiecare producător raportează trimestrial, în format tabelar, veniturile nete și vizualizările obținute din sursa YouTube. ' +
      'Raportul conține cel puțin titlul, numele interpretului, codul ISRC, venitul net în RON și numărul de vizualizări.',
    citations: [
      {
        page: 12,
        section: '3.5.5',
        quote: 'Fiecare producător va raporta trimestrial, în format tabelar, veniturile nete și vizualizările obținute din sursa YouTube.',
      },
      {
        page: 12,
        section: '3.5.7',
        quote: 'acestea vor conține cel puțin informații conform tabelului',
      },
    ],
  },
  {
    id: 'qa-reporting-deadline',
    question: 'Care este termenul pentru raportarea trimestrială YouTube?',
    aliases: [
      'cât timp are producătorul pentru raport',
      'termenul raportului trimestrial',
      'când se depune raportul youtube',
    ],
    answer:
      'Termenul de comunicare al rapoartelor este de 45 de zile de la încheierea trimestrului. ' +
      'Rapoartele sunt supuse auditului.',
    citations: [
      {
        page: 12,
        section: '3.5.13',
        quote: 'Termenul de comunicare al acestor rapoarte este de 45 de zile de la încheierea trimestrului.',
      },
      {
        page: 12,
        section: '3.5.15',
        quote: 'Rapoartele sunt supuse auditului.',
      },
    ],
  },
  {
    id: 'qa-digital-sources',
    question: 'Ce surse digitale sunt luate în calcul la repartizare?',
    aliases: [
      'ce platforme digitale contează',
      'de ce doar youtube',
      'ce surse digitale folosește upfr',
    ],
    answer:
      'Sursele digitale luate în considerare în cadrul procesului de repartiție se limitează exclusiv la YouTube. ' +
      'Alte platforme nu sunt o sursă acceptată prin această politică.',
    citations: [
      {
        page: 11,
        section: '3.5.2',
        quote: 'Sursele digitale luate în considerare în cadrul procesului de repartiție se limitează exclusiv la YouTube.',
      },
    ],
  },
  {
    id: 'qa-private-copy',
    question: 'Cum se împarte suma pentru copie privată?',
    aliases: [
      'cum se împart banii din copia privată',
      'ce procent are youtube din copia privată',
      'repartizarea copiei private',
    ],
    answer:
      'Pentru copie privată, 20,04% se repartizează proporțional cu durata fonogramelor din playlisturile radio, ponderată cu audiența măsurată, iar 22,83% după playlisturile TV. ' +
      'Partea de 57,13% se repartizează conform influenței ascultării fonogramelor din sursa YouTube.',
    citations: [
      {
        page: 13,
        section: '4.1.1 a',
        quote: '20,04% se repartizează proporțional cu durata fonogramelor identificate din playlisturile radio',
      },
      {
        page: 13,
        section: '4.1.1 b',
        quote: '22,83% se repartizează proporțional cu durata fonogramelor identificate din playlisturile tv',
      },
      {
        page: 13,
        section: '4.1.1 c',
        quote: '57,13% se repartizează conform influenței ascultării fonogramelor din sursa YouTube.',
      },
    ],
  },
  {
    id: 'qa-unclaimed',
    question: 'Ce se întâmplă cu sumele nerevendicate?',
    aliases: [
      'sume nerevendicate',
      'ce se întâmplă cu banii nerevendicați',
      'cât timp se păstrează sumele nerevendicate',
    ],
    answer:
      'Sumele nerevendicate se păstrează maximum 3 ani de la data notificării, în conturi analitice distincte UPFR. ' +
      'Ele se distribuie pe măsura revendicării sau, după această perioadă, potrivit Statutului UPFR.',
    citations: [
      {
        page: 12,
        section: '3.6.1',
        quote: 'Sumele nerevendicate rezultate în urma repartiției vor fi păstrate o perioadă de maxim 3 ani de la data notificării, în conturi analitice distincte UPFR',
      },
    ],
  },
  {
    id: 'qa-youtube-scope',
    question: 'Ce tip de conținut YouTube nu intră în raport?',
    aliases: [
      'ce nu se raportează din youtube',
      'shorts vlog podcast',
      'ce conținut este exclus din raportul youtube',
    ],
    answer:
      'Rapoartele YouTube nu conțin informații despre conținut de tip shorts, vlog, interviu, podcast, reclame, concursuri sau înregistrări din turnee și concerte. ' +
      'Sunt excluse și alte tipuri de conținut care nu se referă la fonograme.',
    citations: [
      {
        page: 12,
        section: '3.5.10',
        quote: 'acestea nu vor conține informații care se referă la conținut de tip shorts, vlog, interviu, podcast, reclame, concursuri, înregistrări din turnee și concerte precum și orice alt tip de conținut care nu se referă la fonograme.',
      },
    ],
  },
];

function buildQuestions(generatedAt: string): QaItem[] {
  return qaDrafts.map(draft => ({
    id: draft.id,
    question: draft.question,
    aliases: draft.aliases,
    answer: draft.answer,
    citations: draft.citations.map(citation => ({
      page: citation.page,
      quote: citation.quote,
      section: citation.section,
      documentTitle: upfrPolicySource.documentTitle,
      sourceUrl: `${upfrPolicySource.sourceUrl}#page=${citation.page}`,
    })),
    cached: true,
  }));
}

function summarise(label: string, path: string, content: string) {
  const bytes = Buffer.byteLength(content, 'utf8');
  const hash = new Bun.CryptoHasher('sha256').update(content).digest('hex');
  console.log(`  ${label} -> ${path} (${bytes} bytes, sha256 ${hash.slice(0, 12)}…)`);
}

async function main() {
  const generatedAt = new Date().toISOString();
  let db: Database | null = null;
  let items: SummaryItem[] = [];
  let source = 'seed';

  try {
    db = await ensureDatabase();
    items = await fromDatabase(db, generatedAt);
    if (items.length > 0) source = 'database';
  } catch (cause) {
    console.warn(`Baza de date nu a putut fi citită (${cause instanceof Error ? cause.message : 'eroare'}).`);
  }

  if (items.length === 0) {
    items = fromSeed(generatedAt);
    console.log('Folosesc rândurile aprobate din src/server/seed.ts (baza de date nu are rezumate UPFR aprobate).');
  } else {
    console.log(`Export ${items.length} rezumate aprobate din baza de date.`);
  }

  if (items.length !== agendaSeed.length) {
    throw new Error(`Mă așteptam la ${agendaSeed.length} puncte UPFR, am găsit ${items.length}.`);
  }

  const pages = db ? await readPages(db) : seedPages();
  assertGrounded(items, pages);

  const questions = buildQuestions(generatedAt);
  if (questions.length < MIN_QA || questions.length > MAX_QA) {
    throw new Error(`Sunt ${questions.length} întrebări demo; trebuie între ${MIN_QA} și ${MAX_QA}.`);
  }
  assertGrounded(questions, pages);

  const summariesContent = stableStringify({
    version: 1,
    generatedAt,
    generatedBy: 'scripts/precache-demo.ts',
    source: {
      documentId: upfrPolicySource.documentId,
      documentTitle: upfrPolicySource.documentTitle,
      sourceUrl: upfrPolicySource.sourceUrl,
      filePath: upfrPolicySource.filePath,
      sha256: upfrPolicySource.sha256,
      publishedAt: upfrPolicySource.publishedAt,
    },
    items,
  });

  const qaContent = stableStringify({
    version: 1,
    generatedAt,
    generatedBy: 'scripts/precache-demo.ts',
    source: {
      documentId: upfrPolicySource.documentId,
      documentTitle: upfrPolicySource.documentTitle,
      sourceUrl: upfrPolicySource.sourceUrl,
      filePath: upfrPolicySource.filePath,
      sha256: upfrPolicySource.sha256,
      publishedAt: upfrPolicySource.publishedAt,
    },
    questions,
  });

  await atomicWrite(SUMMARY_PATH, summariesContent);
  await atomicWrite(QA_PATH, qaContent);

  const modelConfigured = Boolean(Bun.env.LLM_API_URL?.trim() && Bun.env.LLM_API_KEY?.trim());
  console.log(`\nCache demo scris din ${source === 'database' ? 'baza de date' : 'seed'} (${items.length} puncte, ${questions.length} întrebări):`);
  summarise('Rezumate', SUMMARY_PATH, summariesContent);
  summarise('Întrebări', QA_PATH, qaContent);
  console.log(`  Document sursă: ${upfrPolicySource.documentTitle}`);
  console.log(`  sha256 PDF: ${upfrPolicySource.sha256}`);
  console.log(`  Citări verificate cuvânt cu cuvânt: ${items.length + questions.length}/${items.length + questions.length}`);
  if (modelConfigured) {
    console.log('Modelul LLM este configurat, dar scriptul copiază conținutul aprobat existent; nu face apeluri în rețea.');
  } else {
    console.log('Modelul LLM nu este configurat: scriptul copiază rândurile aprobate și nu inventează text.');
  }
  console.log('Mod demo: DEMO_MODE=1 servește acest fișier și blochează apelurile AI.');
}

try {
  await main();
} finally {
  await closeDatabase();
}
