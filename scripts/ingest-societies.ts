// Repeatable ingestion of the public UCMR-ADA and CREDIDAM statutes:
//   bun run ingest:societies
//   bun run ingest:societies --download     fetch the public PDFs and verify their hashes
//   bun run ingest:societies --force        re-index even when the hash is unchanged
//   bun run ingest:societies --search vot   keyword search over the indexed chunks
//
// The indexed text lives in the committed page files under data/documents/:
// UCMR-ADA's current consolidated statute has a corrupted embedded text layer,
// and CREDIDAM's 2019 statute is a scan, so both were OCR'd page by page with
// Tesseract (Romanian). Page numbers are preserved, so citations link to the
// original PDF pages. Stop the dev server first with the default local PGlite
// database: only one process can open it at a time.

import {createHash} from 'node:crypto';
import {mkdir, writeFile} from 'node:fs/promises';
import {dirname} from 'node:path';
import {closeDatabase, ensureDatabase, type Database} from '../src/server/db';
import {societyDocumentChunks, societyDocumentSources} from '../src/server/society-documents';
import {verifyCitations} from '../src/server/summary-checks';

type Citation = {page: number; quote: string};

const args = new Set(process.argv.slice(2));
const searchIndex = process.argv.indexOf('--search');
const searchTerm = searchIndex >= 0 ? process.argv.slice(searchIndex + 1).join(' ').trim() : '';

function sha256(bytes: Uint8Array) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function downloadAndVerify(source: (typeof societyDocumentSources)[number]) {
  console.log(`Downloading ${source.sourceUrl}`);
  const response = await fetch(source.sourceUrl);
  if (!response.ok) throw new Error(`Download failed: HTTP ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') {
    throw new Error(`${source.documentId}: download is not a PDF (no %PDF header).`);
  }
  const hash = sha256(bytes);
  if (hash !== source.sha256) {
    throw new Error(
      `${source.documentId}: public file changed (sha256 ${hash}, expected ${source.sha256}). ` +
      'Re-extract and re-review the text before indexing it.',
    );
  }
  await mkdir(dirname(source.filePath), {recursive: true});
  await writeFile(source.filePath, bytes);
  console.log(`Verified and saved ${source.filePath} (${bytes.length} bytes)`);
}

async function search(db: Database, term: string) {
  const rows = await db.query<{document_id: string; page: number; section: string | null; text: string}>(
    `SELECT document_id, page, section, text FROM chunk
     WHERE document_id = ANY($1::text[]) ORDER BY document_id, page, id`,
    [societyDocumentSources.map(source => source.documentId)],
  );
  const fold = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const needle = fold(term);
  const hits = rows.filter(row => fold(row.text).includes(needle));
  console.log(`${hits.length} chunk(s) match "${term}":`);
  for (const hit of hits) {
    const source = societyDocumentSources.find(item => item.documentId === hit.document_id);
    const at = fold(hit.text).indexOf(needle);
    const start = Math.max(0, at - 70);
    console.log(`  ${hit.document_id} p.${hit.page}${hit.section ? ` §${hit.section}` : ''}  …${hit.text.slice(start, at + needle.length + 90)}…`);
    if (source) console.log(`    ${source.sourceUrl}#page=${hit.page}`);
  }
}

async function checkSeededCitations(db: Database, documentId: string, chunks: ReturnType<typeof societyDocumentChunks>) {
  const items = await db.query<{id: string; citations: unknown}>(
    'SELECT id, citations FROM agenda_item WHERE source_document_id = $1 ORDER BY id',
    [documentId],
  );
  const failures: string[] = [];
  let checked = 0;
  for (const item of items) {
    const citations = (typeof item.citations === 'string' ? JSON.parse(item.citations) : item.citations) as Citation[];
    for (const check of verifyCitations(citations, chunks)) {
      checked += 1;
      if (!check.ok) failures.push(`${item.id} p.${check.page}: "${check.quote.slice(0, 70)}…" (${check.reason})`);
    }
  }
  console.log(`${documentId}: citations verified verbatim ${checked - failures.length}/${checked}.`);
  if (failures.length > 0) {
    console.error('These citations are not in the indexed text:');
    for (const failure of failures) console.error(`  ${failure}`);
    process.exitCode = 1;
  }
}

async function main() {
  const db = await ensureDatabase();

  if (searchTerm) {
    await search(db, searchTerm);
    return;
  }

  for (const source of societyDocumentSources) {
    if (args.has('--download')) await downloadAndVerify(source);

    const chunks = societyDocumentChunks(source);
    const existing = await db.query<{sha256: string | null}>('SELECT sha256 FROM document WHERE id = $1', [source.documentId]);
    const ingested = await db.query<{total: number}>(
      'SELECT count(*)::int AS total FROM chunk WHERE document_id = $1 AND id LIKE $2',
      [source.documentId, `${source.documentId}-p%`],
    );
    if (!args.has('--force') && existing[0]?.sha256 === source.sha256 && (ingested[0]?.total ?? 0) === chunks.length) {
      console.log(`${source.documentId}: unchanged (sha256 ${source.sha256.slice(0, 12)}…), ${chunks.length} chunks indexed.`);
      await checkSeededCitations(db, source.documentId, chunks);
      continue;
    }

    await db.query(
      `INSERT INTO document (id, society_id, title, type, source_url, file_path, published_at, sha256)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (id) DO UPDATE SET society_id = EXCLUDED.society_id, title = EXCLUDED.title,
         type = EXCLUDED.type, source_url = EXCLUDED.source_url, file_path = EXCLUDED.file_path,
         published_at = EXCLUDED.published_at, sha256 = EXCLUDED.sha256, retrieved_at = now()`,
      [
        source.documentId,
        source.societyId,
        source.title,
        source.type,
        source.sourceUrl,
        source.filePath,
        source.publishedAt,
        source.sha256,
      ],
    );

    for (const chunk of chunks) {
      await db.query(
        `INSERT INTO chunk (id, document_id, page, section, text)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (id) DO UPDATE SET page = EXCLUDED.page, section = EXCLUDED.section, text = EXCLUDED.text`,
        [chunk.id, source.documentId, chunk.page, chunk.section, chunk.text],
      );
    }
    await db.query('DELETE FROM chunk WHERE document_id = $1 AND NOT (id = ANY($2::text[]))', [
      source.documentId,
      chunks.map(chunk => chunk.id),
    ]);
    console.log(`${source.documentId}: indexed ${chunks.length} chunks from ${source.pageCount} pages.`);
    await checkSeededCitations(db, source.documentId, chunks);
  }
}

try {
  await main();
} finally {
  await closeDatabase();
}
