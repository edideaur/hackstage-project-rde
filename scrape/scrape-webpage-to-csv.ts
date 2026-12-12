#!/usr/bin/env bun
/**
 * scrape-webpage-to-csv.ts — download a WordPress members-directory page
 * (Elementor loop grid over a custom post type) and convert it to CSV.
 *
 * Usage:
 *   bun run scrape-webpage-to-csv.ts <page-url> [-o output.csv]
 *       [--delimiter ,] [--no-bom] [--quiet] [--post-type <slug>] [--rest-base <url>]
 *   bun run scrape-webpage-to-csv.ts --help
 *
 * Example (UPFR members page):
 *   bun run scrape-webpage-to-csv.ts https://upfr.ro/membrii-upfr/
 *   # -> ./membrii-upfr.csv  (all `producator` posts, title order)
 *
 * How it works:
 *   - The page HTML is fetched and the members post type is read from the
 *     first Elementor loop item (`type-<slug>` class, e.g. "producator").
 *   - The WP REST API is located at <origin>/wp-json (or --rest-base), the
 *     post type's rest_base is looked up in /wp/v2/types, and all posts are
 *     fetched with ?orderby=title&order=asc&_embed=1 — the same order the
 *     directory page renders. (For upfr.ro: 327 posts.)
 *   - Each post becomes one CSV row: Nr | Nume / Denumire | Statut | Link | Logo
 *     Statut is derived from the post's category slugs as displayed by the
 *     directory template ("membri" -> Membru, "producator-independent" ->
 *     Nemembru); titles have HTML entities decoded and whitespace (incl.
 *     NBSP) normalised. Logo is the featured-media URL (empty when none).
 *   - If the page is a PDF instead, use scrape-pdf-to-csv.ts.
 *
 * Assumptions: WordPress with the post type exposed over REST (show_in_rest),
 * alphabetical (title) directory order, one row per post.
 */

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface ScrapeResult {
  headers: string[];
  rows: string[][];
  warnings: string[];
  total: number;
}

interface ScrapeOptions {
  outputPath?: string;
  delimiter?: string;
  bom?: boolean;
  quiet?: boolean;
  postType?: string;
  restBase?: string;
}

interface WpPost {
  id: number;
  link?: string;
  title?: { rendered?: string };
  categories?: number[];
  class_list?: string[];
  _embedded?: {
    "wp:term"?: Array<Array<{ taxonomy?: string; slug?: string }>>;
    "wp:featuredmedia"?: Array<{ source_url?: string }>;
  };
}

// ---------------------------------------------------------------------------
// Small helpers (mirrors scrape-pdf-to-csv.ts conventions)
// ---------------------------------------------------------------------------

function cleanText(value: string): string {
  return value.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
  hellip: "…",
  middot: "·",
  ndash: "–",
  mdash: "—",
};

function decodeHtmlEntities(value: string): string {
  return value.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]+);/g, (match, body: string) => {
    if (body.startsWith("#x") || body.startsWith("#X")) {
      const code = Number.parseInt(body.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    if (body.startsWith("#")) {
      const code = Number.parseInt(body.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return NAMED_ENTITIES[body] ?? match;
  });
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

function log(message: string, quiet?: boolean): void {
  if (!quiet) console.error(message);
}

async function fetchText(url: string): Promise<string> {
  const response = await fetch(url, {
    headers: { "User-Agent": "scrape-webpage-to-csv/1.0 (Bun; WP REST)" },
  });
  if (!response.ok) {
    throw new Error(`Failed to download ${url}: HTTP ${response.status} ${response.statusText}`);
  }
  return response.text();
}

async function fetchJson(url: string): Promise<{ data: unknown; headers: Headers }> {
  const response = await fetch(url, {
    headers: { "User-Agent": "scrape-webpage-to-csv/1.0 (Bun; WP REST)", Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(`Failed to download ${url}: HTTP ${response.status} ${response.statusText}`);
  }
  return { data: (await response.json()) as unknown, headers: response.headers };
}

// ---------------------------------------------------------------------------
// WordPress discovery
// ---------------------------------------------------------------------------

/** Post-type slug from the first Elementor loop item in the page HTML. */
function discoverPostType(html: string): string | undefined {
  const loopItem = html.match(/e-loop-item[^"]*?\btype-([a-z0-9_-]+)\b/);
  if (loopItem) return loopItem[1];
  const published = html.match(/\btype-([a-z0-9_-]+) status-publish\b/);
  return published?.[1];
}

/** REST collection URL for a post type, via /wp/v2/types. */
async function resolveCollectionUrl(
  pageUrl: URL,
  postType: string,
  restBaseOverride: string | undefined,
): Promise<string> {
  const candidates = restBaseOverride
    ? [restBaseOverride.replace(/\/+$/, "")]
    : [`${pageUrl.origin}/wp-json`];
  for (const base of candidates) {
    const typesUrl = `${base}/wp/v2/types`;
    try {
      const { data } = await fetchJson(typesUrl);
      const types = data as Record<string, { rest_base?: string }>;
      const restBase = types[postType]?.rest_base;
      if (restBase) return `${base}/wp/v2/${restBase}`;
    } catch {
      // try the next candidate / fall through to the error below
    }
  }
  throw new Error(
    `Could not find a REST-exposed post type "${postType}" under ${candidates.join(", ")}. ` +
      `The site may not expose it via wp/v2/types; pass --rest-base explicitly if the REST API lives elsewhere.`,
  );
}

function categorySlugsOf(post: WpPost): string[] {
  const fromEmbed: string[] = [];
  for (const group of post._embedded?.["wp:term"] ?? []) {
    for (const term of group) {
      if ((term.taxonomy === "category" || term.taxonomy === undefined) && term.slug) {
        fromEmbed.push(term.slug);
      }
    }
  }
  if (fromEmbed.length > 0) return fromEmbed;
  return (post.class_list ?? [])
    .filter((cls) => cls.startsWith("category-"))
    .map((cls) => cls.slice("category-".length));
}

/** Status label as shown by the directory template, from category slugs. */
function statusOf(post: WpPost, warnings: string[], warned: Set<string>): string {
  const slugs = categorySlugsOf(post);
  if (slugs.includes("membri")) return "Membru";
  if (slugs.includes("producator-independent")) return "Nemembru";
  const key = slugs.join(",") || "(none)";
  if (!warned.has(key)) {
    warned.add(key);
    warnings.push(`Post ${post.id}: unmapped category slug(s) [${key}]; using them as the status.`);
  }
  return slugs.join(", ");
}

function logoOf(post: WpPost): string {
  const media = post._embedded?.["wp:featuredmedia"]?.[0];
  return media?.source_url ?? "";
}

function nameOf(post: WpPost): string {
  const rendered = post.title?.rendered ?? "";
  return cleanText(decodeHtmlEntities(rendered.replace(/<[^>]*>/g, "")));
}

// ---------------------------------------------------------------------------
// Main scraping routine (also exported for reuse)
// ---------------------------------------------------------------------------

export async function scrapeWebpageToCsv(
  input: string,
  options: ScrapeOptions = {},
): Promise<ScrapeResult> {
  const { outputPath, delimiter = ",", bom = true, quiet, postType, restBase } = options;
  const warnings: string[] = [];

  let pageUrl: URL;
  try {
    pageUrl = new URL(input);
  } catch {
    throw new Error(`Not a valid URL: ${input}`);
  }

  const html = await fetchText(pageUrl.href);
  if (html.startsWith("%PDF-")) {
    throw new Error("Input is a PDF; use scrape-pdf-to-csv.ts for PDF tables.");
  }

  const resolvedPostType = postType ?? discoverPostType(html);
  if (!resolvedPostType) {
    throw new Error(
      "Could not find an Elementor loop item (type-<slug>) in the page HTML. " +
        "Pass --post-type <slug> for the members post type.",
    );
  }

  const collectionUrl = await resolveCollectionUrl(pageUrl, resolvedPostType, restBase);
  log(`Post type "${resolvedPostType}" -> ${collectionUrl}`, quiet);

  const perPage = 100;
  const posts: WpPost[] = [];
  const seenIds = new Set<number>();
  let expectedTotal: number | undefined;
  for (let page = 1; ; page++) {
    const url = `${collectionUrl}?per_page=${perPage}&page=${page}&orderby=title&order=asc&_embed=1`;
    const { data, headers } = await fetchJson(url);
    if (!Array.isArray(data)) throw new Error(`Unexpected REST response from ${url} (expected an array).`);
    const totalHeader = headers.get("x-wp-total");
    if (totalHeader !== null) expectedTotal = Number.parseInt(totalHeader, 10);
    const totalPagesHeader = headers.get("x-wp-totalpages");
    const totalPages = totalPagesHeader !== null ? Number.parseInt(totalPagesHeader, 10) : undefined;

    for (const raw of data as WpPost[]) {
      if (seenIds.has(raw.id)) {
        warnings.push(`Duplicate post id ${raw.id} (page ${page}); keeping the first occurrence.`);
        continue;
      }
      seenIds.add(raw.id);
      posts.push(raw);
    }
    if (!quiet) log(`… fetched page ${page}: ${posts.length} post(s)`, quiet);
    if (totalPages !== undefined && page >= totalPages) break;
    if (data.length === 0) break;
    if (totalPages === undefined && data.length < perPage) break;
  }

  if (expectedTotal !== undefined && posts.length !== expectedTotal) {
    warnings.push(`REST reported ${expectedTotal} posts in total, but ${posts.length} were fetched.`);
  }

  const headers = ["Nr", "Nume / Denumire", "Statut", "Link", "Logo"];
  const warnedStatuses = new Set<string>();
  const rows: string[][] = [];
  posts.forEach((post, index) => {
    const name = nameOf(post);
    if (!name) warnings.push(`Post ${post.id} has an empty title.`);
    rows.push([String(index + 1), name, statusOf(post, warnings, warnedStatuses), post.link ?? "", logoOf(post)]);
  });

  const result: ScrapeResult = { headers, rows, warnings, total: posts.length };
  if (outputPath) {
    const directory = path.dirname(path.resolve(outputPath));
    await mkdir(directory, { recursive: true });
    await writeFile(outputPath, rowsToCsv(headers, rows, delimiter, bom), "utf8");
  }
  return result;
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function defaultOutputPath(input: string): string {
  let base = "output";
  try {
    const pathname = new URL(input).pathname.replace(/\/+$/, "");
    base = decodeURIComponent(path.basename(pathname)) || base;
  } catch {
    base = path.basename(input.split("?")[0]) || base;
  }
  return path.join(process.cwd(), `${base.replace(/\.html?$/i, "")}.csv`);
}

function printUsage(): void {
  console.log(
    [
      "Usage: bun run scrape-webpage-to-csv.ts <page-url> [options]",
      "",
      "Options:",
      "  -o, --out <file>       Output CSV (default: <page-basename>.csv in the cwd)",
      "      --delimiter <char>   Field delimiter (default: ,)",
      "      --no-bom             Do not write a UTF-8 BOM (default: BOM written)",
      "      --quiet              Suppress progress output",
      "      --post-type <slug>   Members post type (default: detected from the page)",
      "      --rest-base <url>    WP REST base, e.g. https://example.org/wp-json",
      "                           (default: <origin>/wp-json)",
      "  -h, --help             Show this help",
      "",
      "Example:",
      "  bun run scrape-webpage-to-csv.ts https://upfr.ro/membrii-upfr/",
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
  postType?: string;
  restBase?: string;
}

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = { delimiter: ",", bom: true, quiet: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const valueAfter = (flag: string): string => {
      const value = argv[++i];
      if (!value) throw new Error(`Option ${flag} requires a value.`);
      return value;
    };
    if (arg === "-h" || arg === "--help") {
      args.help = true;
    } else if (arg === "-o" || arg === "--out") {
      args.outputPath = valueAfter(arg);
    } else if (arg.startsWith("--out=")) {
      args.outputPath = arg.slice("--out=".length);
    } else if (arg === "--delimiter") {
      args.delimiter = valueAfter(arg);
    } else if (arg.startsWith("--delimiter=")) {
      args.delimiter = arg.slice("--delimiter=".length);
    } else if (arg === "--no-bom") {
      args.bom = false;
    } else if (arg === "--quiet") {
      args.quiet = true;
    } else if (arg === "--post-type") {
      args.postType = valueAfter(arg);
    } else if (arg.startsWith("--post-type=")) {
      args.postType = arg.slice("--post-type=".length);
    } else if (arg === "--rest-base") {
      args.restBase = valueAfter(arg);
    } else if (arg.startsWith("--rest-base=")) {
      args.restBase = arg.slice("--rest-base=".length);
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
    console.error("\nError: a page URL is required.");
    process.exitCode = 1;
    return;
  }

  const outputPath = args.outputPath ?? defaultOutputPath(args.input);
  log(`Scraping: ${args.input}`, args.quiet);
  const result = await scrapeWebpageToCsv(args.input, {
    outputPath,
    delimiter: args.delimiter,
    bom: args.bom,
    quiet: args.quiet,
    postType: args.postType,
    restBase: args.restBase,
  });

  for (const warning of result.warnings) console.error(`Warning: ${warning}`);
  if (!args.quiet) {
    console.error(
      `Done: ${result.total} row(s), ${result.headers.length} column(s) -> ${outputPath}`,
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
