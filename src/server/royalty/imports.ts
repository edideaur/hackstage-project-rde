import {createHash} from 'node:crypto';
import type {ImportReview, ImportSummary} from '../../shared/royalty';
import {extractStatementText} from '../ai/royalty';

type ImportKind = ImportSummary['kind'];
const repertoireColumns = ['work_id', 'title', 'iswc', 'society_id', 'share'];
const statementColumns = ['work_id', 'title', 'iswc', 'society_id', 'country', 'period', 'paid_ron', 'share'];
const syntheticMarker = '# SYNTHETIC QUORUM DEMO';
const maxRows = 10_000;

function csv(text: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let state: 'plain' | 'quoted' | 'closed' = 'plain';
  for (const character of text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n') + '\n') {
    if (state === 'quoted') {
      if (character === '"') state = 'closed';
      else field += character;
      continue;
    }
    if (character === '"') {
      if (state === 'closed') field += '"';
      else if (field) throw new Error('Invalid CSV quotation');
      state = 'quoted';
      continue;
    }
    if (character === ',' || character === '\n') {
      row.push(field.trim());
      field = '';
      state = 'plain';
      if (character === '\n') {
        if (row.some(Boolean)) rows.push(row);
        if (rows.length > maxRows + 3) throw new Error('Too many CSV rows');
        row = [];
      }
      continue;
    }
    if (state === 'closed') throw new Error('Invalid CSV quotation');
    field += character;
  }
  if (state === 'quoted') throw new Error('Unclosed CSV quotation');
  return rows;
}

function bani(value: string) {
  if (!/^-?\d{1,9}(\.\d{1,2})?$/.test(value)) return null;
  return Math.round(Number(value) * 100);
}

export function parseImport(text: string, kind: ImportKind) {
  const review: ImportReview = {works: [], lines: [], errors: [], totalBani: null};
  let synthetic = false;
  try {
    if (text.includes('\0')) throw new Error('Unexpected binary data');
    const rows = csv(text);
    synthetic = rows[0]?.length === 1 && rows[0][0] === syntheticMarker;
    if (synthetic) rows.shift();
    const columns = kind === 'statement' ? statementColumns : repertoireColumns;
    const header = rows.shift();
    if (header?.join(',') !== columns.join(',')) {
      review.errors.push(`Antet așteptat: ${columns.join(', ')}`);
      return {review, synthetic};
    }
    const total = kind === 'statement' && rows.at(-1)?.[0] === 'TOTAL' ? rows.pop() : undefined;
    if (rows.length === 0 || rows.length > maxRows) review.errors.push('Fișierul nu conține un număr valid de rânduri.');
    const seenWorks = new Set<string>();
    for (const [index, row] of rows.entries()) {
      const lineNumber = index + (synthetic ? 3 : 2);
      const [workRef, title, rawIswc, societyId] = row;
      const iswc = rawIswc?.toUpperCase().replace(/[-.\s]/g, '') || null;
      const shareValue = row[columns.length - 1];
      const share = shareValue && /^(?:0(?:\.\d{1,6})?|1(?:\.0{1,6})?)$/.test(shareValue) ? Number(shareValue) : null;
      const invalid = row.length !== columns.length || !/^[a-z0-9][a-z0-9-]{0,60}$/.test(societyId ?? '')
        || Boolean(workRef && !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/.test(workRef))
        || (title?.length ?? 0) > 200 || Boolean(iswc && !/^T\d{10}$/.test(iswc))
        || (Boolean(shareValue) && share === null);
      if (invalid) {
        review.errors.push(`Rând invalid: ${lineNumber}`);
        continue;
      }
      if (kind === 'repertoire') {
        if (!workRef || !title || seenWorks.has(workRef)) {
          review.errors.push(`Identificator lipsă sau duplicat: ${lineNumber}`);
          continue;
        }
        seenWorks.add(workRef);
        review.works.push({id: workRef, title, iswc, societyId, share});
        continue;
      }
      const [, , , , rawCountry, period, amount] = row;
      const country = rawCountry.toUpperCase() || null;
      const paidBani = bani(amount);
      if ((country && !/^[A-Z]{2}$/.test(country)) || !/^(?:19|20)\d{2}-Q[1-4]$/.test(period) || paidBani === null) {
        review.errors.push(`Țară, trimestru sau sumă invalidă: ${lineNumber}`);
        continue;
      }
      review.lines.push({row: lineNumber, workRef: workRef || null, title: title || null, iswc, societyId, country, period, paidBani,
        reportedShare: share});
    }
    if (kind === 'statement') {
      review.totalBani = total?.length === 2 ? bani(total[1]) : null;
      if (review.totalBani === null || review.lines.reduce((sum, line) => sum + line.paidBani, 0) !== review.totalBani) {
        review.errors.push('Totalul declarat nu coincide cu suma rândurilor. Verifică ultima linie TOTAL.');
      }
    }
  } catch {
    review.errors.push('Fișierul CSV nu poate fi citit.');
  }
  return {review, synthetic};
}

export async function readImport(file: File, kind: ImportKind, allowModel = false) {
  const bytes = await file.arrayBuffer();
  const extension = file.name.split('.').at(-1)?.toLowerCase();
  let parsed: ReturnType<typeof parseImport>;
  try {
    const text = extension === 'pdf'
      ? await readStatementPdf(bytes)
      : new TextDecoder('utf-8', {fatal: true}).decode(bytes);
    parsed = parseImport(text, kind);
    if (allowModel && extension === 'pdf' && !parsed.synthetic && parsed.review.errors.length) {
      const extraction = await extractStatementText(text);
      if (extraction) {
        parsed = parseImport(extraction.csv, 'statement');
        if (!parsed.review.errors.length) parsed.review.lines.forEach((line, index) => {
          line.sourceQuote = extraction.quotes[index];
        });
      }
    }
  } catch {
    parsed = {synthetic: false, review: {works: [], lines: [], totalBani: null, errors: ['Documentul nu poate fi citit.']}};
  }
  // Identical extracted contents are one import even if the same statement is
  // uploaded as both the canonical CSV and a text PDF.
  const content = parsed.review.errors.length ? bytes : JSON.stringify({
    ...parsed.review, lines: parsed.review.lines.map(({row: _row, sourceQuote: _quote, ...line}) => line),
  });
  const checksum = createHash('sha256').update(typeof content === 'string' ? content : new Uint8Array(content)).digest('hex');
  return {...parsed, checksum};
}

async function readStatementPdf(bytes: ArrayBuffer) {
  const {getDocument} = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = getDocument({data: new Uint8Array(bytes), useSystemFonts: false, verbosity: 0});
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 30) throw new Error('Too many pages');
    const pages = [];
    for (let index = 1; index <= pdf.numPages; index += 1) {
      const page = await pdf.getPage(index);
      const content = await page.getTextContent();
      pages.push(content.items.map(item => 'str' in item ? item.str + (item.hasEOL ? '\n' : '') : '').join(''));
    }
    return pages.join('\n');
  } finally {
    await task.destroy();
  }
}
