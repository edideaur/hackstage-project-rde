// Public statutes indexed for the UCMR-ADA and CREDIDAM demo summaries.
// Both files are public PDFs; the page text below is the OCR of those PDFs
// (Tesseract, Romanian), kept page by page so every citation can link to the
// exact page. The UCMR-ADA PDF has an embedded text layer, but it is corrupted
// around Romanian diacritics and cannot be quoted honestly, so it was OCR'd too.
//
// Regenerate a page file only after re-reading the public PDF and re-checking
// every quote in docs/society-summaries.md and the agenda seed.

import ucmrPagesFile from '../../data/documents/ucmr-statut-2025.pages.json';
import credidamPagesFile from '../../data/documents/credidam-statut-2019.pages.json';
import {chunkPages, stripRepeatedLines, type ChunkDraft, type PageText} from './ingest-chunks';

type PagesFile = {source: {pageCount: number}; pages: PageText[]};

export type SocietyDocumentSource = {
  documentId: string;
  societyId: string;
  title: string;
  type: 'statute';
  sourceUrl: string;
  filePath: string;
  // Date printed on the document version, not the date the website was crawled.
  publishedAt: string;
  sha256: string;
  pageCount: number;
  pages: PageText[];
  textNote: string;
};

const ucmrPages = ucmrPagesFile as unknown as PagesFile;
const credidamPages = credidamPagesFile as unknown as PagesFile;

export const societyDocumentSources: SocietyDocumentSource[] = [
  {
    documentId: 'ucmr-statut-2025',
    societyId: 'ucmr-ada',
    title: 'Statutul UCMR-ADA (consolidat la 19.09.2025)',
    type: 'statute',
    sourceUrl: 'https://ucmr-ada.ro/wp-content/uploads/2026/01/STATUT-UCMR-ADA-19.09.2025.pdf',
    filePath: 'data/documents/ucmr-statut-2025.pdf',
    publishedAt: '2025-09-19',
    sha256: 'cb3a334813c5b18a1170725742fdb6913374131791e754f78443d4377392afcb',
    pageCount: ucmrPages.pages.length,
    pages: ucmrPages.pages,
    textNote: 'OCR Tesseract ron, 300 dpi; the embedded text layer is corrupted around diacritics.',
  },
  {
    documentId: 'credidam-statut-2019',
    societyId: 'credidam',
    title: 'Statutul CREDIDAM (2019)',
    type: 'statute',
    sourceUrl: 'https://credidam.ro/wp/wp-content/uploads/2019/03/STATUT-2019.02.13.pdf',
    filePath: 'data/documents/credidam-statut-2019.pdf',
    publishedAt: '2019-02-13',
    sha256: '642e29e28a0a1eebdbd9c397af9cf2685a3ab08657b0b38fb5fcaf69ac9f4a65',
    pageCount: credidamPages.pages.length,
    pages: credidamPages.pages,
    textNote: 'Scanned PDF; OCR Tesseract ron, 300 dpi.',
  },
];

export function societyDocumentChunks(source: SocietyDocumentSource): ChunkDraft[] {
  return chunkPages(
    stripRepeatedLines(source.pages, {dropPageNumbers: true}),
    `${source.documentId}-p`,
  );
}

export function societyDocumentById(documentId: string) {
  return societyDocumentSources.find(source => source.documentId === documentId);
}
