// Page-anchored chunking shared by the UPFR and society ingest scripts and by
// the seed fallback. A chunk never crosses a page, so every chunk maps to a PDF
// page and a citation always has a page number to link to.

export type PageText = {page: number; lines: string[]};
export type ChunkDraft = {id: string; page: number; section: string | null; text: string};

const MAX_CHUNK_CHARS = 1100;

type StripOptions = {
  // OCR output and some PDFs have a bare page number on its own line; it is
  // layout, not document text. Off by default so the UPFR ingest is unchanged.
  dropPageNumbers?: boolean;
};

// Letterhead lines repeated on most pages are not policy text.
export function stripRepeatedLines(pages: PageText[], options: StripOptions = {}): PageText[] {
  const counts = new Map<string, number>();
  for (const {lines} of pages) {
    for (const line of new Set(lines)) counts.set(line, (counts.get(line) ?? 0) + 1);
  }
  const threshold = Math.max(3, Math.ceil(pages.length * 0.5));
  const isRepeated = (line: string) => (counts.get(line) ?? 0) >= threshold;
  // Page footers such as "pagina 3 din 19 pagini" differ per page; drop them too.
  const isPageMarker = (line: string) => /\bpagina\s+\d+\s+din\s+\d+\s+pagini\b/i.test(line);
  const isBarePageNumber = (line: string) => options.dropPageNumbers === true && /^\d{1,4}$/.test(line);
  return pages.map(({page, lines}) => ({
    page,
    lines: lines.filter(line => !isRepeated(line) && !isPageMarker(line) && !isBarePageNumber(line)),
  }));
}

const clauseStart = /^(\d+(?:\.\d+)+)\.?\s/;

// One chunk never crosses a page, so every chunk maps to a PDF page. Within a
// page, numbered clauses (3.5.2.) start a new piece; pieces are packed up to
// MAX_CHUNK_CHARS. A long clause is split at sentence ends.
export function chunkPages(
  pages: PageText[],
  idPrefix = 'upfr-policy-2026-p',
): ChunkDraft[] {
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
          id: `${idPrefix}${String(page).padStart(2, '0')}-c${String(index).padStart(2, '0')}`,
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
