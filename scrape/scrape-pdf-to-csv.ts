#!/usr/bin/env bun
/**
 * scrape-pdf-to-csv.ts — download a PDF table (CREDIDAM "Membri Activi" list)
 * from a URL and convert it to CSV.
 *
 * Usage:
 *   bun run scrape-pdf-to-csv.ts <pdf-url> [-o output.csv] [--delimiter ,] [--no-bom] [--quiet]
 *   bun run scrape-pdf-to-csv.ts --help
 *
 *   <pdf-url>       http(s) URL of the PDF. A local .pdf path is also accepted
 *                   (useful for testing / offline runs).
 *   -o, --out FILE  Output CSV path. Default: "<pdf-basename>.csv" in the
 *                   current working directory (e.g. Membri-Activi-1.csv).
 *   --delimiter CHAR  Field delimiter, default ",". Use ";" for locales whose
 *                   spreadsheet app expects semicolons (e.g. ro-RO Excel).
 *   --no-bom        Do not write a UTF-8 BOM (default: BOM on, so Excel
 *                   renders diacritics such as ș/ț/ă correctly).
 *   --quiet         Suppress progress output.
 *
 * How it works:
 *   - Text positions are extracted with pdfjs-dist (no OCR; the source PDF
 *     has an embedded text layer, produced from Excel).
 *   - The table layout is detected geometrically (no hard-coded labels):
 *     the first column is the leftmost column of pure integers that
 *     increases by exactly 1 per row ("NrCRD" for CREDIDAM, "Nr. Crt" for
 *     UCMR-ADA, ...). The repeated header is the block of contiguous text
 *     lines directly above the first row of a page; its lines are
 *     clustered by horizontal centre into columns. Boundaries are the
 *     midpoints between neighbouring header centres, except where the
 *     next column is left-aligned (all its values start at one exact x)
 *     — there the boundary is anchored to that start x, so values are
 *     not pushed across it (CREDIDAM prenume "Al"/"Ion", whose centres
 *     fall left of the midpoint; UCMR-ADA names wider than ~106pt, whose
 *     centres pass it).
 *   - On every page, data rows are anchored on the first column's
 *     integers below that page's header block. Items within 3pt of an
 *     anchor's baseline belong to that row; an item up to 12pt below an
 *     anchor (a wrapped second line) is appended to that row. Everything
 *     else (page title, repeated header, footer) is ignored.
 *   - If detection fails, a fallback layout measured from
 *     Membri-Activi-1.pdf (401 pages, 9 columns) is used.
 *
 * Auto-detected layouts include, for example:
 *   CREDIDAM:  NrCRD | Nume | Prenume | Pseudonim/Nume de scena |
 *              Data la care a devenit membru | Data cerere revocare
 *              mandat acordat CREDIDAM | Data solicitare redobandire
 *              calitate membru CREDIDAM | ... - 2 | ... - 2
 *   UCMR-ADA:  Nr. Crt | Anul la care a devenit membru |
 *              Nume / Denumire | Calitate
 *
 * Dates are kept verbatim in the source format (dd.mm.yyyy); empty cells
 * stay empty. Rows are written in document order.
 */

import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface TextItem {
  text: string;
  x: number;
  y: number;
  width: number;
  centerX: number;
}

interface Column {
  label: string;
  centerX: number;
}

interface ScrapeResult {
  headers: string[];
  rows: string[][];
  pageCount: number;
  warnings: string[];
}

interface ScrapeOptions {
  outputPath?: string;
  delimiter?: string;
  bom?: boolean;
  quiet?: boolean;
}

interface PdfPageLite {
  getTextContent(): Promise<{ items: readonly unknown[] }>;
}

interface PdfDocumentLite {
  numPages: number;
  getPage(pageNumber: number): Promise<PdfPageLite>;
}

// ---------------------------------------------------------------------------
// Fallback layout, measured from Membri-Activi-1.pdf (points, page 792x612).
// Used only if detection fails on the first pages.
// ---------------------------------------------------------------------------

const FALLBACK_COLUMNS: Column[] = [
  { label: "NrCRD", centerX: 31.2 },
  { label: "Nume", centerX: 98.8 },
  { label: "Prenume", centerX: 217.2 },
  { label: "Pseudonim/Nume de scena", centerX: 343.0 },
  { label: "Data la care a devenit membru", centerX: 432.7 },
  { label: "Data cerere revocare mandat acordat CREDIDAM", centerX: 502.4 },
  { label: "Data solicitare redobandire calitate membru CREDIDAM", centerX: 575.8 },
  { label: "Data cerere revocare mandat acordat CREDIDAM - 2", centerX: 645.0 },
  { label: "Data solicitare redobandire calitate membru CREDIDAM - 2", centerX: 713.0 },
];

/** Boundaries matching FALLBACK_COLUMNS (midpoints, first two anchored). */
const FALLBACK_BOUNDARIES = [49.3, 148.2, 280.1, 387.8, 467.6, 539.1, 610.4, 679.0];

/** Vertical tolerance (pt) for assigning an item to a row anchor. */
const ROW_TOLERANCE = 3;
/** How far below an anchor (pt) a wrapped second line may sit. */
const WRAPPED_LINE_TOLERANCE = 12;
/** Baselines within this distance (pt) are the same visual line. */
const LEVEL_TOLERANCE = 2;
/** Header lines continue while gaps stay within this distance (pt). */
const HEADER_LEVEL_GAP = 12;
/** Integer centres closer than this (pt) belong to the same column. */
const INT_CLUSTER_GAP = 15;
/** Header centres closer than this (pt) belong to the same column. */
const HEADER_CLUSTER_GAP = 25;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function cleanText(value: string): string {
  return value.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

function log(message: string, quiet?: boolean): void {
  if (!quiet) console.error(message);
}

function columnIndexFor(centerX: number, boundaries: number[]): number {
  let index = 0;
  while (index < boundaries.length && centerX >= boundaries[index]) index++;
  return index;
}

/**
 * Join the fragments of one cell. Fragments on the same visual line are
 * concatenated directly when they touch (font-change split) or with a
 * single space when there is a word-sized gap; wrapped lines join with a
 * space.
 */
function assembleCell(fragments: TextItem[]): string {
  if (fragments.length === 0) return "";
  const sorted = [...fragments].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: TextItem[][] = [];
  for (const fragment of sorted) {
    const line = lines[lines.length - 1];
    if (line && Math.abs(line[0].y - fragment.y) <= ROW_TOLERANCE) {
      line.push(fragment);
    } else {
      lines.push([fragment]);
    }
  }
  const lineTexts = lines.map((line) => {
    const parts = [...line].sort((a, b) => a.x - b.x);
    let text = "";
    let previousEnd: number | undefined;
    for (const part of parts) {
      const piece = part.text.trim();
      if (!piece) continue;
      if (text && previousEnd !== undefined && part.x - previousEnd > 0.8) text += " ";
      text += piece;
      previousEnd = part.x + part.width;
    }
    return text;
  });
  return cleanText(lineTexts.filter(Boolean).join(" "));
}

function escapeCsvField(field: string, delimiter: string): string {
  if (
    field.includes(delimiter) ||
    field.includes('"') ||
    field.includes("\n") ||
    field.includes("\r")
  ) {
    return `"${field.replace(/"/g, '""')}"`;
  }
  return field;
}

function rowsToCsv(headers: string[], rows: string[][], delimiter: string, bom: boolean): string {
  const lines = [headers, ...rows].map((row) =>
    row.map((field) => escapeCsvField(field, delimiter)).join(delimiter),
  );
  return `${bom ? "\ufeff" : ""}${lines.join("\n")}\n`;
}

// ---------------------------------------------------------------------------
// PDF loading
// ---------------------------------------------------------------------------

async function loadPdfBytes(input: string): Promise<Uint8Array> {
  let bytes: Uint8Array;
  if (/^https?:\/\//i.test(input)) {
    const response = await fetch(input, {
      headers: { "User-Agent": "scrape-pdf-to-csv/1.0 (Bun; pdfjs-dist)" },
    });
    if (!response.ok) {
      throw new Error(`Failed to download ${input}: HTTP ${response.status} ${response.statusText}`);
    }
    bytes = new Uint8Array(await response.arrayBuffer());
  } else {
    try {
      // pdfjs-dist v6 rejects Node Buffers; convert to a plain Uint8Array.
      bytes = new Uint8Array(await readFile(input));
    } catch {
      throw new Error(`Cannot read input file: ${input}`);
    }
  }
  const magic = new TextDecoder().decode(bytes.subarray(0, 5));
  if (magic !== "%PDF-") {
    throw new Error(
      `Input is not a PDF (starts with ${JSON.stringify(magic)}). ` +
        `The URL may require a browser session or point to an HTML error page.`,
    );
  }
  return bytes;
}

/** Absolute path (with trailing separator) to a folder inside pdfjs-dist. */
function pdfjsDistFolder(name: string): string | undefined {
  try {
    const require = createRequire(import.meta.url);
    const packageJson = require.resolve("pdfjs-dist/package.json");
    return `${path.join(path.dirname(packageJson), name)}${path.sep}`;
  } catch {
    return undefined;
  }
}

// ---------------------------------------------------------------------------
// Text extraction
// ---------------------------------------------------------------------------

function toTextItems(rawItems: readonly unknown[]): TextItem[] {
  const items: TextItem[] = [];
  for (const raw of rawItems) {
    if (!raw || typeof raw !== "object" || !("str" in raw) || !("transform" in raw)) continue;
    const str = (raw as { str: unknown }).str;
    const transform = (raw as { transform: unknown }).transform;
    const width = (raw as { width?: unknown }).width;
    if (typeof str !== "string" || !Array.isArray(transform)) continue;
    const text = str.replace(/\s+/g, " ").trim();
    if (!text) continue;
    const x = Number(transform[4]);
    const y = Number(transform[5]);
    const w = typeof width === "number" ? width : 0;
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    items.push({ text, x, y, width: w, centerX: x + w / 2 });
  }
  return items;
}

async function getPageItems(doc: PdfDocumentLite, pageNumber: number): Promise<TextItem[]> {
  const page = await doc.getPage(pageNumber);
  const content = await page.getTextContent();
  return toTextItems(content.items);
}

// ---------------------------------------------------------------------------
// Header / column detection
// ---------------------------------------------------------------------------

interface TextLevel {
  y: number;
  items: TextItem[];
}

/** Group items into visual lines (levels) by baseline y. */
function clusterLevels(items: TextItem[]): TextLevel[] {
  const sorted = [...items].sort((a, b) => b.y - a.y);
  const levels: TextLevel[] = [];
  for (const item of sorted) {
    const level = levels[levels.length - 1];
    if (level && Math.abs(level.y - item.y) <= LEVEL_TOLERANCE) {
      level.items.push(item);
    } else {
      levels.push({ y: item.y, items: [item] });
    }
  }
  return levels;
}

/**
 * Header levels directly above the first data row: starting from the
 * lowest line above `anchorY`, keep including lines while the vertical
 * gap stays small. A larger gap (e.g. the page title block) stops the
 * walk, so titles above the header are not mistaken for header lines.
 */
function headerLevelsAbove(items: TextItem[], anchorY: number): TextLevel[] {
  const levels = clusterLevels(items.filter((item) => item.y > anchorY + ROW_TOLERANCE)).sort(
    (a, b) => a.y - b.y,
  );
  const included: TextLevel[] = [];
  for (const level of levels) {
    if (included.length > 0 && level.y - included[included.length - 1].y > HEADER_LEVEL_GAP) break;
    included.push(level);
  }
  return included;
}

/**
 * Leftmost column of pure integers that increases by exactly 1 from row
 * to row (the row-number column), or undefined. Other integer columns
 * (e.g. a year column) do not form a +1 sequence.
 */
function findSequentialIntegerItems(items: TextItem[]): TextItem[] | undefined {
  const integers = items
    .filter((item) => /^\d+$/.test(item.text))
    .sort((a, b) => a.centerX - b.centerX);
  const clusters: TextItem[][] = [];
  for (const item of integers) {
    const cluster = clusters[clusters.length - 1];
    if (cluster && item.centerX - cluster[cluster.length - 1].centerX <= INT_CLUSTER_GAP) {
      cluster.push(item);
    } else {
      clusters.push([item]);
    }
  }
  for (const cluster of clusters) {
    if (cluster.length < 3) continue;
    const values = [...cluster]
      .sort((a, b) => b.y - a.y)
      .map((item) => Number.parseInt(item.text, 10));
    let consecutive = 0;
    for (let i = 1; i < values.length; i++) {
      if (values[i] - values[i - 1] === 1) consecutive++;
    }
    if (consecutive / (values.length - 1) >= 0.8) return cluster;
  }
  return undefined;
}

/**
 * If the column right of a boundary is left-aligned, all its values
 * start at one exact x. When the items starting inside (lo, hi]
 * overwhelmingly share one start x, anchor the boundary to peak - 1 so
 * those values stay in their column even when their centres cross the
 * header-centre midpoint (short values in CREDIDAM "Prenume", wide
 * values in UCMR-ADA "Nume / Denumire"). Otherwise keep the midpoint.
 */
function refinedBoundary(dataItems: TextItem[], lo: number, hi: number): number | undefined {
  const counts = new Map<number, number>();
  let inWindow = 0;
  for (const item of dataItems) {
    if (item.x <= lo || item.x > hi) continue;
    inWindow++;
    const key = Math.round(item.x * 100) / 100;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  if (inWindow < 5) return undefined;
  let best: { x: number; count: number } | undefined;
  for (const [x, count] of counts) {
    if (!best || count > best.count || (count === best.count && x > best.x)) best = { x, count };
  }
  if (!best || best.count < 5 || best.count / inWindow < 0.6) return undefined;
  return best.x - 1;
}

function detectColumns(
  pagesItems: TextItem[][],
  warnings: string[],
): { columns: Column[]; boundaries: number[] } {
  for (const items of pagesItems) {
    const sequential = findSequentialIntegerItems(items);
    if (!sequential) continue;
    const firstAnchorY = Math.max(...sequential.map((item) => item.y));
    const levels = headerLevelsAbove(items, firstAnchorY);
    if (levels.length === 0) continue;
    const headerItems = levels.flatMap((level) => level.items);

    // Cluster header lines into columns by horizontal centre.
    const sorted = [...headerItems].sort((a, b) => a.centerX - b.centerX);
    const clusters: TextItem[][] = [];
    for (const item of sorted) {
      const cluster = clusters[clusters.length - 1];
      if (cluster && item.centerX - cluster[cluster.length - 1].centerX <= HEADER_CLUSTER_GAP) {
        cluster.push(item);
      } else {
        clusters.push([item]);
      }
    }
    if (clusters.length < 2) continue;

    const columns: Column[] = clusters.map((cluster) => {
      const centerX = cluster.reduce((sum, item) => sum + item.centerX, 0) / cluster.length;
      const label = cleanText(
        [...cluster]
          .sort((a, b) => b.y - a.y || a.x - b.x)
          .map((item) => item.text)
          .join(" "),
      );
      return { label, centerX };
    });

    const boundaries: number[] = [];
    for (let i = 0; i < columns.length - 1; i++) {
      boundaries.push((columns[i].centerX + columns[i + 1].centerX) / 2);
    }

    const headerBottomY = Math.min(...levels.map((level) => level.y));
    const dataItems = items.filter((item) => item.y < headerBottomY);
    for (let i = 0; i < boundaries.length; i++) {
      const refined = refinedBoundary(dataItems, columns[i].centerX, boundaries[i]);
      if (refined !== undefined) boundaries[i] = refined;
    }

    return { columns, boundaries };
  }

  warnings.push(
    "Could not detect a sequential first column with a repeated header; " +
      "using the fallback column layout (CREDIDAM Membri Activi).",
  );
  return { columns: FALLBACK_COLUMNS, boundaries: [...FALLBACK_BOUNDARIES] };
}

// ---------------------------------------------------------------------------
// Row extraction
// ---------------------------------------------------------------------------

function extractRowsFromPage(
  items: TextItem[],
  boundaries: number[],
  columnCount: number,
  pageNumber: number,
  warnings: string[],
): string[][] {
  // Row anchors: pure integers in the first column.
  const candidates = items
    .filter((item) => /^\d+$/.test(item.text) && columnIndexFor(item.centerX, boundaries) === 0)
    .sort((a, b) => b.y - a.y);
  if (candidates.length === 0) {
    warnings.push(`Page ${pageNumber}: no row numbers in the first column, page skipped.`);
    return [];
  }

  // Data sits below this page's header block (the contiguous lines above
  // the first row); without a header block, only the rows' own lines count.
  const levels = headerLevelsAbove(items, candidates[0].y);
  const dataCutoff =
    levels.length > 0
      ? Math.min(...levels.map((level) => level.y)) - 2
      : candidates[0].y + ROW_TOLERANCE;
  const dataItems = items.filter((item) => item.y <= dataCutoff);
  const anchors = candidates.filter((item) => item.y <= dataCutoff);
  if (anchors.length === 0) return [];

  const cellsByAnchor = anchors.map(() => Array.from({ length: columnCount }, () => [] as TextItem[]));

  for (const item of dataItems) {
    let rowIndex = anchors.findIndex((anchor) => Math.abs(item.y - anchor.y) <= ROW_TOLERANCE);
    if (rowIndex === -1) {
      // Wrapped line: the nearest anchor above this item, within tolerance.
      rowIndex = anchors.findIndex(
        (anchor) => anchor.y - item.y > ROW_TOLERANCE && anchor.y - item.y <= WRAPPED_LINE_TOLERANCE,
      );
    }
    if (rowIndex === -1) continue; // footer or other non-row text
    cellsByAnchor[rowIndex][columnIndexFor(item.centerX, boundaries)].push(item);
  }

  return cellsByAnchor.map((cells) => cells.map(assembleCell));
}

function validateRowNumbers(rows: string[][], warnings: string[]): void {
  const numbers = rows.map((row) => Number.parseInt(row[0], 10));
  const invalid = numbers.filter((n) => !Number.isInteger(n) || n <= 0).length;
  if (invalid > 0) warnings.push(`${invalid} row(s) have a non-numeric first column.`);
  const present = new Set(numbers.filter((n) => Number.isInteger(n) && n > 0));
  if (present.size === 0) return;
  const missing: number[] = [];
  for (let n = Math.min(...present); n <= Math.max(...present); n++) {
    if (!present.has(n)) missing.push(n);
  }
  if (missing.length > 0) {
    warnings.push(
      `First-column numbers are not contiguous: ${missing.length} missing ` +
        `(first: ${missing.slice(0, 10).join(", ")}${missing.length > 10 ? ", …" : ""}).`,
    );
  }
  const duplicated = numbers.length - present.size - invalid;
  if (duplicated > 0) warnings.push(`${duplicated} row(s) repeat an earlier first-column number.`);
}

// ---------------------------------------------------------------------------
// Main scraping routine (also exported for reuse)
// ---------------------------------------------------------------------------

export async function scrapePdfToCsv(input: string, options: ScrapeOptions = {}): Promise<ScrapeResult> {
  const { outputPath, delimiter = ",", bom = true, quiet } = options;
  const warnings: string[] = [];

  const bytes = await loadPdfBytes(input);
  const loadingTask = getDocument({
    data: bytes,
    verbosity: 0,
    standardFontDataUrl: pdfjsDistFolder("standard_fonts"),
    cMapUrl: pdfjsDistFolder("cmaps"),
    cMapPacked: true,
  });
  const doc = (await loadingTask.promise) as unknown as PdfDocumentLite;

  try {
    // Detect the layout from the first pages (the header repeats on every
    // page, but page 1 may be a cover/title page in some documents).
    const itemsCache = new Map<number, TextItem[]>();
    const detectionPages: TextItem[][] = [];
    for (let pageNumber = 1; pageNumber <= Math.min(3, doc.numPages); pageNumber++) {
      const items = await getPageItems(doc, pageNumber);
      itemsCache.set(pageNumber, items);
      detectionPages.push(items);
    }
    const { columns, boundaries } = detectColumns(detectionPages, warnings);

    const rows: string[][] = [];
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
      const items = itemsCache.get(pageNumber) ?? (await getPageItems(doc, pageNumber));
      rows.push(...extractRowsFromPage(items, boundaries, columns.length, pageNumber, warnings));
      if (!quiet && pageNumber % 50 === 0) log(`… page ${pageNumber}/${doc.numPages}`, quiet);
    }

    validateRowNumbers(rows, warnings);
    const headers = columns.map((column) => column.label);
    const result: ScrapeResult = { headers, rows, pageCount: doc.numPages, warnings };

    if (outputPath) {
      const directory = path.dirname(path.resolve(outputPath));
      await mkdir(directory, { recursive: true });
      await writeFile(outputPath, rowsToCsv(headers, rows, delimiter, bom), "utf8");
    }
    return result;
  } finally {
    await (loadingTask as { destroy?: () => Promise<void> }).destroy?.().catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function defaultOutputPath(input: string): string {
  let base: string;
  if (/^https?:\/\//i.test(input)) {
    try {
      base = decodeURIComponent(path.basename(new URL(input).pathname));
    } catch {
      base = path.basename(input.split("?")[0]);
    }
  } else {
    base = path.basename(input.split("?")[0]);
  }
  const stem = base.replace(/\.pdf$/i, "") || "output";
  return path.join(process.cwd(), `${stem}.csv`);
}

function printUsage(): void {
  console.log(
    [
      "Usage: bun run scrape-pdf-to-csv.ts <pdf-url-or-path> [options]",
      "",
      "Options:",
      "  -o, --out <file>      Output CSV (default: <pdf-basename>.csv in the cwd)",
      "      --delimiter <char>  Field delimiter (default: ,)",
      "      --no-bom            Do not write a UTF-8 BOM (default: BOM written)",
      "      --quiet             Suppress progress output",
      "  -h, --help            Show this help",
      "",
      "Example:",
      "  bun run scrape-pdf-to-csv.ts https://credidam.ro/wp/wp-content/uploads/2026/08/Membri-Activi-1.pdf",
    ].join("\n"),
  );
}

interface CliArgs {
  input?: string;
  outputPath?: string;
  delimiter: string;
  bom: boolean;
  quiet: boolean;
  help: boolean;
}

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = { delimiter: ",", bom: true, quiet: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      args.help = true;
    } else if (arg === "-o" || arg === "--out") {
      args.outputPath = argv[++i];
      if (!args.outputPath) throw new Error(`Option ${arg} requires a value.`);
    } else if (arg.startsWith("--out=")) {
      args.outputPath = arg.slice("--out=".length);
    } else if (arg === "--delimiter") {
      args.delimiter = argv[++i];
      if (!args.delimiter) throw new Error("Option --delimiter requires a value.");
    } else if (arg.startsWith("--delimiter=")) {
      args.delimiter = arg.slice("--delimiter=".length);
    } else if (arg === "--no-bom") {
      args.bom = false;
    } else if (arg === "--quiet") {
      args.quiet = true;
    } else if (arg.startsWith("-")) {
      throw new Error(`Unknown option: ${arg}`);
    } else if (!args.input) {
      args.input = arg;
    } else {
      throw new Error(`Unexpected extra argument: ${arg}`);
    }
  }
  if (args.delimiter.length !== 1) throw new Error("--delimiter must be a single character.");
  return args;
}

async function main(argv: string[]): Promise<void> {
  const args = parseArgs(argv);
  if (args.help) {
    printUsage();
    return;
  }
  if (!args.input) {
    printUsage();
    console.error("\nError: a PDF URL (or local PDF path) is required.");
    process.exitCode = 1;
    return;
  }

  const outputPath = args.outputPath ?? defaultOutputPath(args.input);
  log(`Downloading/parsing: ${args.input}`, args.quiet);
  const result = await scrapePdfToCsv(args.input, {
    outputPath,
    delimiter: args.delimiter,
    bom: args.bom,
    quiet: args.quiet,
  });

  for (const warning of result.warnings) console.error(`Warning: ${warning}`);
  if (!args.quiet) {
    console.error(
      `Done: ${result.pageCount} page(s), ${result.rows.length} row(s), ` +
        `${result.headers.length} column(s) -> ${outputPath}`,
    );
  }
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  main(process.argv.slice(2)).catch((error: unknown) => {
    console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
