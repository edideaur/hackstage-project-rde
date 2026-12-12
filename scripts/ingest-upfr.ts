// Repeatable ingestion of the public UPFR 2026 distribution policy:
//   bun run ingest:upfr                 ingest data/documents/upfr-politica-2026.pdf
//   bun run ingest:upfr --download      fetch the public PDF from upfr.ro first
//   bun run ingest:upfr --force         re-ingest even if the hash is unchanged
//   bun run ingest:upfr --search youtube  keyword search over the indexed chunks
//
// Stop the dev server first when using the default local database: PGlite only
// allows one process at a time. With DATABASE_URL set this is not an issue.
// Scanned PDFs: see docs/ingestion.md for the OCR path.

import {createHash} from 'node:crypto';
import {mkdir, writeFile} from 'node:fs/promises';
import {dirname} from 'node:path';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {closeDatabase, ensureDatabase, type Database} from '../src/server/db';

const DOCUMENT_ID = 'upfr-policy-2026';
const SOURCE_URL =
  'https://upfr.ro/ro/wp-content/uploads/2026/05/Politica-Generala-de-Repartitie-UPFR-2026-05.02.2026.pdf';
const FILE_PATH = 'data/documents/upfr-politica-2026.pdf';
const CHUNK_ID_PREFIX = `${DOCUMENT_ID}-p`;
const MAX_CHUNK_CHARS = 1100;
// A page with fewer characters than this is treated as scanned (no text layer).
const MIN_PAGE_CHARS = 40;

export type PageText = {page: number; lines: string[]};
export type ChunkDraft = {id: string; page: number; section: string | null; text: string};

const args = new Set(process.argv.slice(2));
const searchIndex = process.argv.indexOf('--search');
const searchTerm = searchIndex >= 0 ? process.argv.slice(searchIndex + 1).join(' ').trim() : '';

function sha256(bytes: Uint8Array) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function download(): Promise<Uint8Array> {
  console.log(`Downloading ${SOURCE_URL}`);
  const response = await fetch(SOURCE_URL);
  if (!response.ok) throw new Error(`Download failed: HTTP ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') {
    throw new Error('Download is not a PDF (no %PDF header).');
  }
  await mkdir(dirname(FILE_PATH), {recursive: true});
  await writeFile(FILE_PATH, bytes);
  console.log(`Saved ${FILE_PATH} (${bytes.length} bytes)`);
  return bytes;
}

// The PDF splits words across text items, so items are joined with no extra
// separator (real spaces arrive as their own items). Lines break on hasEOL.
async function extractPages(bytes: Uint8Array): Promise<PageText[]> {
  const pdf = await getDocument({
    data: new Uint8Array(bytes),
    useSystemFonts: true,
    verbosity: 0,
  }).promise;
  const pages: PageText[] = [];
  for (let number = 1; number <= pdf.numPages; number += 1) {
    const content = await (await pdf.getPage(number)).getTextContent();
    const lines: string[] = [];
    let current = '';
    for (const item of content.items as Array<{str?: string; hasEOL?: boolean}>) {
      if (typeof item.str !== 'string') continue;
      current += item.str;
      if (item.hasEOL) {
        lines.push(current);
        current = '';
      }
    }
    if (current) lines.push(current);
    pages.push({
      page: number,
      lines: lines.map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean),
    });
  }
  return pages;
}

// Letterhead lines repeated on most pages are not policy text.
export function stripRepeatedLines(pages: PageText[]): PageText[] {
  const counts = new Map<string, number>();
  for (const {lines} of pages) {
    for (const line of new Set(lines)) counts.set(line, (counts.get(line) ?? 0) + 1);
  }
  const threshold = Math.max(3, Math.ceil(pages.length * 0.5));
  const isRepeated = (line: string) => (counts.get(line) ?? 0) >= threshold;
  // Page footers such as "pagina 3 din 19 pagini" differ per page; drop them too.
  const isPageMarker = (line: string) => /\bpagina\s+\d+\s+din\s+\d+\s+pagini\b/i.test(line);
  return pages.map(({page, lines}) => ({
    page,
    lines: lines.filter(line => !isRepeated(line) && !isPageMarker(line)),
  }));
}

const clauseStart = /^(\d+(?:\.\d+)+)\.?\s/;

// One chunk never crosses a page, so every chunk maps to a PDF page. Within a
// page, numbered clauses (3.5.2.) start a new piece; pieces are packed up to
// MAX_CHUNK_CHARS. A long clause is split at sentence ends.
export function chunkPages(pages: PageText[]): ChunkDraft[] {
  const chunks: ChunkDraft[] = [];
  let carriedSection: string | null = null;

  for (const {page, lines} of pages) {
    const pieces: Array<{section: string | null; text: string}> = [];
    for (const line of lines) {
      const match = clauseStart.exec(line);
      if (match) {
        carriedSection = match[1];
        pieces.push({section: carriedSection, text: line});
      } else if (pieces.length > 0) {
        pieces[pieces.length - 1].text += ` ${line}`;
      } else {
        pieces.push({section: carriedSection, text: line});
      }
    }

    const sentencesOf = (text: string) => text.match(/[^.!?]+(?:[.!?]+|$)/g)?.map(s => s.trim()).filter(Boolean) ?? [text];
    let buffer: {section: string | null; text: string} | null = null;
    let index = 0;
    const flush = () => {
      if (buffer && buffer.text.trim()) {
        index += 1;
        chunks.push({
          id: `${CHUNK_ID_PREFIX}${String(page).padStart(2, '0')}-c${String(index).padStart(2, '0')}`,
          page,
          section: buffer.section,
          text: buffer.text.trim(),
        });
      }
      buffer = null;
    };

    for (const piece of pieces) {
      const parts = piece.text.length > MAX_CHUNK_CHARS ? sentencesOf(piece.text) : [piece.text];
      for (const part of parts) {
        if (buffer && buffer.text.length + part.length + 1 > MAX_CHUNK_CHARS) flush();
        buffer = buffer
          ? {section: buffer.section, text: `${buffer.text} ${part}`}
          : {section: piece.section, text: part};
      }
    }
    flush();
  }
  return chunks;
}

type Citation = {page: number; quote: string};

// Same normalisation the admin review screen uses for its verbatim check.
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

// Approved summaries cite verbatim quotes; make sure the fresh index still
// contains every one of them, otherwise the review screen would block them.
async function checkCitations(db: Database, chunks: ChunkDraft[]) {
  const byPage = new Map<number, string>();
  for (const chunk of chunks) byPage.set(chunk.page, `${byPage.get(chunk.page) ?? ''} ${chunk.text}`);
  const items = await db.query<{id: string; citations: unknown}>(
    'SELECT id, citations FROM agenda_item WHERE source_document_id = $1',
    [DOCUMENT_ID],
  );
  const failures: string[] = [];
  let checked = 0;
  for (const item of items) {
    const citations = (typeof item.citations === 'string' ? JSON.parse(item.citations) : item.citations) as Citation[];
    for (const citation of citations) {
      checked += 1;
      const pageText = normalizeForQuote(byPage.get(citation.page) ?? '');
      if (!pageText.includes(normalizeForQuote(citation.quote))) {
        failures.push(`${item.id} p.${citation.page}: "${citation.quote.slice(0, 70)}…"`);
      }
    }
  }
  return {checked, failures};
}

function fold(value: string) {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

async function search(db: Database, term: string) {
  const rows = await db.query<{page: number; section: string | null; text: string}>(
    'SELECT page, section, text FROM chunk WHERE document_id = $1 ORDER BY page, id',
    [DOCUMENT_ID],
  );
  const needle = fold(term);
  const hits = rows.filter(row => fold(row.text).includes(needle));
  console.log(`${hits.length} chunk(s) match "${term}":`);
  for (const hit of hits) {
    const at = fold(hit.text).indexOf(needle);
    const start = Math.max(0, at - 70);
    console.log(`  p.${hit.page}${hit.section ? ` §${hit.section}` : ''}  …${hit.text.slice(start, at + needle.length + 90)}…`);
    console.log(`    ${SOURCE_URL}#page=${hit.page}`);
  }
}

async function main() {
  const db = await ensureDatabase();

  if (searchTerm) {
    await search(db, searchTerm);
    return;
  }

  const bytes = args.has('--download') || !(await Bun.file(FILE_PATH).exists())
    ? await download()
    : new Uint8Array(await Bun.file(FILE_PATH).arrayBuffer());
  const hash = sha256(bytes);

  const existing = await db.query<{sha256: string | null}>('SELECT sha256 FROM document WHERE id = $1', [DOCUMENT_ID]);
  const ingested = await db.query<{total: number}>(
    'SELECT count(*)::int AS total FROM chunk WHERE document_id = $1 AND id LIKE $2',
    [DOCUMENT_ID, `${CHUNK_ID_PREFIX}%`],
  );
  if (!args.has('--force') && existing[0]?.sha256 === hash && (ingested[0]?.total ?? 0) > 0) {
    console.log(`Unchanged (sha256 ${hash.slice(0, 12)}…); ${ingested[0]?.total} chunks already indexed. Nothing to do.`);
    return;
  }

  const raw = await extractPages(bytes);
  const pages = stripRepeatedLines(raw);
  const textPages = pages.filter(({lines}) => lines.join(' ').length >= MIN_PAGE_CHARS);
  const emptyPages = pages.filter(({lines}) => lines.join(' ').length < MIN_PAGE_CHARS).map(({page}) => page);
  if (textPages.length === 0) {
    throw new Error('No text layer found: this looks like a scanned PDF. See docs/ingestion.md for the OCR path.');
  }
  if (emptyPages.length > 0) {
    console.warn(`Warning: no text on page(s) ${emptyPages.join(', ')}; they may be scanned. See docs/ingestion.md.`);
  }

  const chunks = chunkPages(textPages);
  await db.query(
    `INSERT INTO document (id, society_id, title, type, source_url, file_path, published_at, sha256)
     VALUES ($1, 'upfr', 'Politica Generală de Repartiție 2026', 'distribution_policy', $2, $3, '2026-05-02', $4)
     ON CONFLICT (id) DO UPDATE SET source_url = EXCLUDED.source_url, file_path = EXCLUDED.file_path,
       sha256 = EXCLUDED.sha256, retrieved_at = now()`,
    [DOCUMENT_ID, SOURCE_URL, FILE_PATH, hash],
  );

  // Insert the new set first, then drop everything else for this document
  // (including the hand-written seed chunks), so a failure never leaves it empty.
  for (const chunk of chunks) {
    await db.query(
      `INSERT INTO chunk (id, document_id, page, section, text)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (id) DO UPDATE SET page = EXCLUDED.page, section = EXCLUDED.section, text = EXCLUDED.text`,
      [chunk.id, DOCUMENT_ID, chunk.page, chunk.section, chunk.text],
    );
  }
  await db.query('DELETE FROM chunk WHERE document_id = $1 AND NOT (id = ANY($2::text[]))', [
    DOCUMENT_ID,
    chunks.map(chunk => chunk.id),
  ]);

  console.log(`Ingested ${chunks.length} chunks from ${textPages.length} of ${pages.length} pages (sha256 ${hash.slice(0, 12)}…).`);

  const {checked, failures} = await checkCitations(db, chunks);
  console.log(`Seeded agenda citations verified verbatim: ${checked - failures.length}/${checked}.`);
  if (failures.length > 0) {
    console.error('These seeded citations are not in the extracted text:');
    for (const failure of failures) console.error(`  ${failure}`);
    process.exitCode = 1;
  }
}

try {
  await main();
} finally {
  await closeDatabase();
}
