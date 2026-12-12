#!/usr/bin/env bun
/**
 * merge-members-csv.ts — merge the three members-list CSVs produced by the
 * scrapers in this folder into one cross-referenced CSV (one row per person).
 *
 * Inputs (defaults resolved next to this script):
 *   Membri-Activi-1.csv                    CREDIDAM (scrape-pdf-to-csv.ts)
 *   Lista-membri-UCMR-ADA-la-01.10.2026.csv UCMR-ADA (scrape-pdf-to-csv.ts)
 *   membrii-upfr.csv                        UPFR     (scrape-webpage-to-csv.ts)
 *
 * Usage:
 *   bun run merge-members-csv.ts [-o membri-unificati.csv] [--credidam <file>]
 *       [--ucmr <file>] [--upfr <file>] [--delimiter ,] [--no-bom] [--quiet]
 *
 * Output columns:
 *   Nr | NumeComplet | Pseudonim | Tip | Surse |
 *   CREDIDAM_NrCRD | CREDIDAM_DataMembru | CREDIDAM_DataRevocare1 |
 *   CREDIDAM_DataRedobandire1 | CREDIDAM_DataRevocare2 | CREDIDAM_DataRedobandire2 |
 *   UCMR_Nr | UCMR_AnulMembru | UCMR_Calitate |
 *   UPFR_Nr | UPFR_Statut | UPFR_Link | UPFR_Logo |
 *   MetodaPotrivire | Observatii
 * Rows are sorted alphabetically by folded display name. When a cluster
 * contains several rows from the same source (duplicate registrations,
 * homonyms), their values are joined with ";" and flagged in Observatii.
 *
 * Matching (union-find over all source rows, strongest stage first):
 *   1. exact folded name tokens        4. legal forms removed (SRL, SA, ...)
 *   2. compact (spacing/punct removed) 5. pseudonym == other source's name
 *   3. token multiset (order-free)        (guarded, see below)
 *   6. partial: CREDIDAM surname is a prefix of the UCMR name and the given
 *      names are subsequences of each other (unique candidate, diff <= 2)
 *   7. partial company: shorter nostrip name is a subsequence of the longer
 *      (unique candidate, diff <= 3)
 * Folding = NFD diacritic stripping + upper-case, so "Bârzeianu" == "BARZEIANU".
 * The pseudonym stage only merges when the result would not contain two
 * different CREDIDAM civil names (avoids bridging homonyms through a
 * stage name). MetodaPotrivire records the strongest rule that linked each
 * cluster; partial matches are therefore identifiable for review.
 *
 * Tip (Persoană fizică / Companie) is a heuristic: any CREDIDAM row means
 * a natural person (CREDIDAM lists individuals); otherwise an "Editor"
 * calitate, a legal-form token, or company keywords (MUSIC, MEDIA, ...)
 * in an UPFR name mean a company.
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type SourceKind = "C" | "U" | "P";

interface CredRow {
  nrCrd: string;
  nume: string;
  prenume: string;
  pseudonim: string;
  dataMembru: string;
  revocare1: string;
  redobandire1: string;
  revocare2: string;
  redobandire2: string;
}

interface UcmrRow {
  nr: string;
  anul: string;
  name: string;
  calitate: string;
}

interface UpfrRow {
  nr: string;
  name: string;
  statut: string;
  link: string;
  logo: string;
}

interface MemberRow {
  kind: SourceKind;
  ref: number; // index into the per-source array
  tokens: string[];
  nostripTokens: string[];
  surnameTokens: string[]; // CREDIDAM only
  givenTokens: string[]; // CREDIDAM only
  pseudoTokens: string[]; // CREDIDAM only
  civilKey: string; // CREDIDAM only: exact folded civil name
}

interface MergeResult {
  headers: string[];
  rows: string[][];
  warnings: string[];
  stats: Record<string, number>;
}

interface MergeOptions {
  credidamPath?: string;
  ucmrPath?: string;
  upfrPath?: string;
  outputPath?: string;
  delimiter?: string;
  bom?: boolean;
  quiet?: boolean;
}

const SOURCE_LABEL: Record<SourceKind, string> = { C: "CREDIDAM", U: "UCMR-ADA", P: "UPFR" };
const LEGAL_FORMS = new Set([
  "SRL", "SA", "SC", "SNC", "II", "IF", "PFA", "INC", "LTD", "LIMITED", "GMBH", "CORP", "LLC", "SRLD",
]);
const COMPANY_KEYWORDS = new Set([
  "MUSIC", "MEDIA", "PRODUCTION", "PRODUCTIONS", "RECORDS", "RECORDING", "PUBLISHING",
  "ENTERTAINMENT", "CREATIVE", "AGENCY", "STUDIO", "GROUP", "LABEL", "LABELS",
]);

// ---------------------------------------------------------------------------
// CSV helpers (RFC 4180 parse/write; mirrors the scrapers' conventions)
// ---------------------------------------------------------------------------

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function readTable(text: string, requiredHeaders: string[], label: string): Record<string, string>[] {
  const table = parseCsv(text);
  if (table.length === 0) throw new Error(`${label}: empty CSV.`);
  const headers = table[0].map((h) => h.trim());
  for (const required of requiredHeaders) {
    if (!headers.includes(required)) {
      throw new Error(`${label}: missing expected column "${required}" (found: ${headers.join(", ")}).`);
    }
  }
  return table.slice(1).map((cells) => {
    const record: Record<string, string> = {};
    headers.forEach((header, i) => {
      record[header] = cells[i] ?? "";
    });
    return record;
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

function cleanText(value: string): string {
  return value.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

function log(message: string, quiet?: boolean): void {
  if (!quiet) console.error(message);
}

function joinDistinct(values: string[]): string {
  const seen: string[] = [];
  for (const value of values) {
    const cleaned = cleanText(value);
    if (cleaned && !seen.includes(cleaned)) seen.push(cleaned);
  }
  return seen.join(";");
}

// ---------------------------------------------------------------------------
// Name folding / tokenisation
// ---------------------------------------------------------------------------

const SPECIAL_LETTERS: Record<string, string> = {
  "Æ": "AE", "æ": "AE", "Œ": "OE", "œ": "OE", "Ø": "O", "ø": "O",
  "Ł": "L", "ł": "L", "Đ": "D", "đ": "D", "Ð": "D", "ð": "D",
  "Þ": "TH", "þ": "TH", "ẞ": "SS", "ß": "SS",
};

export function foldName(value: string): string {
  let folded = "";
  for (const ch of value) folded += SPECIAL_LETTERS[ch] ?? ch;
  return folded
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();
}

export function nameTokens(value: string): string[] {
  return foldName(value).match(/[A-Z0-9]+/g) ?? [];
}

/** Tokens with legal-form tokens and a trailing S.R.L.-style suffix removed. */
function nostripTokens(tokens: string[]): string[] {
  const result = [...tokens];
  for (const suffix of ["SRL", "SA"]) {
    const n = suffix.length;
    if (result.length >= n && result.slice(-n).join("") === suffix && result.slice(-n).every((t) => t.length === 1)) {
      result.length -= n;
      break;
    }
  }
  return result.filter((token) => !LEGAL_FORMS.has(token));
}

function isSubsequence(needle: string[], haystack: string[]): boolean {
  let i = 0;
  for (const token of haystack) {
    if (token === needle[i]) i++;
    if (i === needle.length) return true;
  }
  return needle.length === 0;
}

// ---------------------------------------------------------------------------
// Union-find
// ---------------------------------------------------------------------------

class UnionFind {
  private parent: number[];

  constructor(size: number) {
    this.parent = Array.from({ length: size }, (_, i) => i);
  }

  find(x: number): number {
    let root = x;
    while (this.parent[root] !== root) root = this.parent[root];
    while (this.parent[x] !== root) {
      const next = this.parent[x];
      this.parent[x] = root;
      x = next;
    }
    return root;
  }

  union(a: number, b: number): boolean {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra === rb) return false;
    this.parent[ra] = rb;
    return true;
  }

  clusters(): Map<number, number[]> {
    const map = new Map<number, number[]>();
    for (let i = 0; i < this.parent.length; i++) {
      const root = this.find(i);
      const members = map.get(root);
      if (members) members.push(i);
      else map.set(root, [i]);
    }
    return map;
  }
}

// ---------------------------------------------------------------------------
// Loading + row normalisation
// ---------------------------------------------------------------------------

async function loadMembers(
  credidamPath: string,
  ucmrPath: string,
  upfrPath: string,
): Promise<{ cred: CredRow[]; ucmr: UcmrRow[]; upfr: UpfrRow[] }> {
  const [credText, ucmrText, upfrText] = await Promise.all([
    readFile(credidamPath, "utf8").catch(() => {
      throw new Error(`Cannot read CREDIDAM CSV: ${credidamPath}`);
    }),
    readFile(ucmrPath, "utf8").catch(() => {
      throw new Error(`Cannot read UCMR-ADA CSV: ${ucmrPath}`);
    }),
    readFile(upfrPath, "utf8").catch(() => {
      throw new Error(`Cannot read UPFR CSV: ${upfrPath}`);
    }),
  ]);

  const cred: CredRow[] = readTable(
    credText,
    ["NrCRD", "Nume", "Prenume", "Pseudonim/Nume de scena"],
    "CREDIDAM CSV",
  ).map((r) => ({
    nrCrd: r["NrCRD"],
    nume: r["Nume"],
    prenume: r["Prenume"],
    pseudonim: r["Pseudonim/Nume de scena"],
    dataMembru: r["Data la care a devenit membru"] ?? "",
    revocare1: r["Data cerere revocare mandat acordat CREDIDAM"] ?? "",
    redobandire1: r["Data solicitare redobandire calitate membru CREDIDAM"] ?? "",
    revocare2: r["Data cerere revocare mandat acordat CREDIDAM - 2"] ?? "",
    redobandire2: r["Data solicitare redobandire calitate membru CREDIDAM - 2"] ?? "",
  }));

  const ucmr: UcmrRow[] = readTable(
    ucmrText,
    ["Nr. Crt", "Anul la care a devenit membru", "Nume / Denumire", "Calitate"],
    "UCMR-ADA CSV",
  ).map((r) => ({
    nr: r["Nr. Crt"],
    anul: r["Anul la care a devenit membru"],
    name: r["Nume / Denumire"],
    calitate: r["Calitate"],
  }));

  const upfr: UpfrRow[] = readTable(
    upfrText,
    ["Nr", "Nume / Denumire", "Statut", "Link", "Logo"],
    "UPFR CSV",
  ).map((r) => ({
    nr: r["Nr"],
    name: r["Nume / Denumire"],
    statut: r["Statut"],
    link: r["Link"],
    logo: r["Logo"],
  }));

  return { cred, ucmr, upfr };
}

function toMemberRows(
  cred: CredRow[],
  ucmr: UcmrRow[],
  upfr: UpfrRow[],
): MemberRow[] {
  const rows: MemberRow[] = [];
  cred.forEach((r, ref) => {
    const tokens = [...nameTokens(r.nume), ...nameTokens(r.prenume)];
    rows.push({
      kind: "C",
      ref,
      tokens,
      nostripTokens: nostripTokens(tokens),
      surnameTokens: nameTokens(r.nume),
      givenTokens: nameTokens(r.prenume),
      pseudoTokens: nameTokens(r.pseudonim),
      civilKey: tokens.join(" "),
    });
  });
  ucmr.forEach((r, ref) => {
    const tokens = nameTokens(r.name);
    rows.push({
      kind: "U",
      ref,
      tokens,
      nostripTokens: nostripTokens(tokens),
      surnameTokens: [],
      givenTokens: [],
      pseudoTokens: [],
      civilKey: "",
    });
  });
  upfr.forEach((r, ref) => {
    const tokens = nameTokens(r.name);
    rows.push({
      kind: "P",
      ref,
      tokens,
      nostripTokens: nostripTokens(tokens),
      surnameTokens: [],
      givenTokens: [],
      pseudoTokens: [],
      civilKey: "",
    });
  });
  return rows;
}

// ---------------------------------------------------------------------------
// Matching stages
// ---------------------------------------------------------------------------

function unionByKey(rows: MemberRow[], uf: UnionFind, keyOf: (row: MemberRow) => string): number {
  const groups = new Map<string, number[]>();
  rows.forEach((row, i) => {
    const key = keyOf(row);
    if (!key) return;
    const group = groups.get(key);
    if (group) group.push(i);
    else groups.set(key, [i]);
  });
  let unions = 0;
  for (const group of groups.values()) {
    for (let j = 1; j < group.length; j++) {
      if (uf.union(group[0], group[j])) unions++;
    }
  }
  return unions;
}

function pseudonymUnions(rows: MemberRow[], uf: UnionFind): number {
  // CREDIDAM civil-name keys per (pre-stage) cluster, for the guard below.
  const clusters = uf.clusters();
  const credCivilKeysByRoot = new Map<number, Set<string>>();
  for (const [root, members] of clusters) {
    const keys = new Set<string>();
    for (const i of members) {
      if (rows[i].kind === "C" && rows[i].civilKey) keys.add(rows[i].civilKey);
    }
    credCivilKeysByRoot.set(root, keys);
  }

  const byExact = new Map<string, number[]>();
  const byCompact = new Map<string, number[]>();
  rows.forEach((row, i) => {
    if (row.kind === "C") return;
    for (const [map, key] of [
      [byExact, row.tokens.join(" ")],
      [byCompact, row.tokens.join("")],
    ] as const) {
      if (!key) continue;
      const group = map.get(key);
      if (group) group.push(i);
      else map.set(key, [i]);
    }
  });

  let unions = 0;
  rows.forEach((row, i) => {
    if (row.kind !== "C" || row.pseudoTokens.length < 2) return;
    const candidates = new Set<number>([
      ...(byExact.get(row.pseudoTokens.join(" ")) ?? []),
      ...(byCompact.get(row.pseudoTokens.join("")) ?? []),
    ]);
    for (const j of candidates) {
      const rootI = uf.find(i);
      const rootJ = uf.find(j);
      if (rootI === rootJ) continue;
      const mergedCivil = new Set<string>([
        ...(credCivilKeysByRoot.get(rootI) ?? []),
        ...(credCivilKeysByRoot.get(rootJ) ?? []),
        row.civilKey,
      ]);
      if (mergedCivil.size > 1) continue; // would bridge two different CREDIDAM persons
      if (uf.union(i, j)) unions++;
    }
  });
  return unions;
}

/** CREDIDAM↔UCMR partial: surname prefix + given-name subsequence, diff <= 2. */
function personPartialMatch(credRow: MemberRow, ucmrRow: MemberRow): boolean {
  const surname = credRow.surnameTokens;
  if (surname.length === 0) return false;
  if (ucmrRow.tokens.slice(0, surname.length).join(" ") !== surname.join(" ")) return false;
  if (Math.abs(credRow.tokens.length - ucmrRow.tokens.length) > 2) return false;
  const rest = ucmrRow.tokens.slice(surname.length);
  return (
    isSubsequence(credRow.givenTokens, rest) || isSubsequence(rest, credRow.givenTokens)
  );
}

/** UCMR↔UPFR partial: shorter nostrip name is a subsequence of the longer. */
function companyPartialMatch(a: MemberRow, b: MemberRow): boolean {
  const [shorter, longer] =
    a.nostripTokens.length <= b.nostripTokens.length
      ? [a.nostripTokens, b.nostripTokens]
      : [b.nostripTokens, a.nostripTokens];
  if (shorter.length === longer.length) return false;
  if (longer.length - shorter.length > 3) return false;
  if (shorter.length < 2 && !(shorter.length === 1 && shorter[0].length >= 5)) return false;
  return isSubsequence(shorter, longer);
}

function partialUnions(
  rows: MemberRow[],
  uf: UnionFind,
  kindA: SourceKind,
  kindB: SourceKind,
  match: (a: MemberRow, b: MemberRow) => boolean,
  indexTokensOf: (row: MemberRow) => string[],
): number {
  const clusters = uf.clusters();
  const rootOfKind = new Map<number, SourceKind[]>();
  for (const [root, members] of clusters) {
    rootOfKind.set(root, members.map((i) => rows[i].kind));
  }
  const eligible = (i: number, mustHave: SourceKind, mustNotHave: SourceKind): boolean => {
    const kinds = rootOfKind.get(uf.find(i)) ?? [];
    return kinds.includes(mustHave) && !kinds.includes(mustNotHave);
  };

  // Index kind-B rows by their tokens for candidate generation.
  const posting = new Map<string, number[]>();
  rows.forEach((row, i) => {
    if (row.kind !== kindB || !eligible(i, kindB, kindA)) return;
    for (const token of new Set(indexTokensOf(row))) {
      const list = posting.get(token);
      if (list) list.push(i);
      else posting.set(token, [i]);
    }
  });

  // Candidate cluster pairs.
  const pairCountsByRootA = new Map<number, Set<number>>();
  const pairCountsByRootB = new Map<number, Set<number>>();
  const representative = new Map<string, [number, number]>();
  rows.forEach((row, i) => {
    if (row.kind !== kindA || !eligible(i, kindA, kindB)) return;
    const candidates = new Set<number>();
    for (const token of new Set(indexTokensOf(row))) {
      for (const j of posting.get(token) ?? []) candidates.add(j);
    }
    for (const j of candidates) {
      if (!match(row, rows[j])) continue;
      const rootA = uf.find(i);
      const rootB = uf.find(j);
      const pairKey = `${rootA}|${rootB}`;
      if (!representative.has(pairKey)) representative.set(pairKey, [i, j]);
      (pairCountsByRootA.get(rootA) ?? pairCountsByRootA.set(rootA, new Set()).get(rootA)!).add(rootB);
      (pairCountsByRootB.get(rootB) ?? pairCountsByRootB.set(rootB, new Set()).get(rootB)!).add(rootA);
    }
  });

  let unions = 0;
  for (const [rootA, rootsB] of pairCountsByRootA) {
    if (rootsB.size !== 1) continue;
    const [rootB] = rootsB;
    if ((pairCountsByRootB.get(rootB)?.size ?? 0) !== 1) continue;
    const rep = [...representative.entries()].find(([key]) => key === `${rootA}|${rootB}`)?.[1];
    if (rep && uf.union(rep[0], rep[1])) unions++;
  }
  return unions;
}

// ---------------------------------------------------------------------------
// Cluster labelling
// ---------------------------------------------------------------------------

const METHOD_PRIORITY: Array<{ label: string; test: (a: MemberRow, b: MemberRow) => boolean }> = [
  { label: "Nume exact", test: (a, b) => a.tokens.join(" ") === b.tokens.join(" ") && a.tokens.length > 0 },
  { label: "Nume compact", test: (a, b) => a.tokens.join("") === b.tokens.join("") && a.tokens.length > 0 },
  {
    label: "Tokeni reordonați",
    test: (a, b) => [...a.tokens].sort().join(" ") === [...b.tokens].sort().join(" ") && a.tokens.length > 0,
  },
  {
    label: "Nume fără formă juridică",
    test: (a, b) =>
      a.nostripTokens.length > 0 &&
      (a.nostripTokens.join(" ") === b.nostripTokens.join(" ") ||
        a.nostripTokens.join("") === b.nostripTokens.join("") ||
        [...a.nostripTokens].sort().join(" ") === [...b.nostripTokens].sort().join(" ")),
  },
  {
    label: "Pseudonim",
    test: (a, b) => {
      const [cred, other] = a.kind === "C" ? [a, b] : b.kind === "C" ? [b, a] : [undefined, undefined];
      if (!cred || !other || cred.pseudoTokens.length < 2) return false;
      return (
        cred.pseudoTokens.join(" ") === other.tokens.join(" ") ||
        cred.pseudoTokens.join("") === other.tokens.join("")
      );
    },
  },
  {
    label: "Parțial — nume extins/redus",
    test: (a, b) => {
      const [cred, ucmr] =
        a.kind === "C" && b.kind === "U" ? [a, b] : b.kind === "C" && a.kind === "U" ? [b, a] : [undefined, undefined];
      return cred !== undefined && ucmr !== undefined && personPartialMatch(cred, ucmr);
    },
  },
  {
    label: "Parțial — denumire prescurtată",
    test: (a, b) => {
      const kinds = new Set([a.kind, b.kind]);
      return kinds.has("U") && kinds.has("P") && companyPartialMatch(a, b);
    },
  },
];

function methodOfCluster(members: MemberRow[]): string {
  const kinds = new Set(members.map((m) => m.kind));
  if (kinds.size > 1) {
    for (const { label, test } of METHOD_PRIORITY) {
      for (const a of members) {
        for (const b of members) {
          if (a !== b && a.kind !== b.kind && test(a, b)) return label;
        }
      }
    }
    return "Potrivire indirectă";
  }
  return members.length > 1 ? "Nume identic în sursă" : "Sursă unică";
}

function isCompany(
  credRows: CredRow[],
  ucmrRows: UcmrRow[],
  upfrRows: UpfrRow[],
  members: MemberRow[],
): boolean {
  if (credRows.length > 0) return false; // CREDIDAM lists natural persons
  if (ucmrRows.some((r) => r.calitate === "Editor")) return true;
  const hasLegalForm = members.some((m) => m.tokens.length !== m.nostripTokens.length);
  if (hasLegalForm) return true;
  if (upfrRows.length > 0) {
    return members.some((m) => m.kind === "P" && m.tokens.some((t) => COMPANY_KEYWORDS.has(t)));
  }
  return false;
}

// ---------------------------------------------------------------------------
// Main merging routine (also exported for reuse)
// ---------------------------------------------------------------------------

export async function mergeMembersCsv(
  credidamPath: string,
  ucmrPath: string,
  upfrPath: string,
  options: MergeOptions = {},
): Promise<MergeResult> {
  const { outputPath, delimiter = ",", bom = true, quiet } = options;
  const warnings: string[] = [];
  const stats: Record<string, number> = {};

  const { cred, ucmr, upfr } = await loadMembers(credidamPath, ucmrPath, upfrPath);
  stats.credidamRows = cred.length;
  stats.ucmrRows = ucmr.length;
  stats.upfrRows = upfr.length;

  const rows = toMemberRows(cred, ucmr, upfr);
  const uf = new UnionFind(rows.length);

  const stages: Array<[string, (row: MemberRow) => string]> = [
    ["exact", (r) => r.tokens.join(" ")],
    ["compact", (r) => r.tokens.join("")],
    ["sorted", (r) => [...r.tokens].sort().join(" ")],
    ["nostripExact", (r) => r.nostripTokens.join(" ")],
    ["nostripCompact", (r) => r.nostripTokens.join("")],
    ["nostripSorted", (r) => [...r.nostripTokens].sort().join(" ")],
  ];
  for (const [label, keyOf] of stages) {
    const unions = unionByKey(rows, uf, keyOf);
    stats[`unions_${label}`] = unions;
    log(`… stage ${label}: +${unions} unions`, quiet);
  }
  stats.unions_pseudonym = pseudonymUnions(rows, uf);
  log(`… stage pseudonym: +${stats.unions_pseudonym} unions`, quiet);

  stats.unions_partialPerson = partialUnions(
    rows,
    uf,
    "C",
    "U",
    (c, u) => personPartialMatch(c, u),
    (r) => (r.kind === "C" ? r.surnameTokens.slice(0, 1) : r.tokens.slice(0, 1)),
  );
  log(`… stage partialPerson: +${stats.unions_partialPerson} unions`, quiet);

  stats.unions_partialCompany = partialUnions(
    rows,
    uf,
    "P",
    "U",
    (p, u) => companyPartialMatch(p, u),
    (r) => r.nostripTokens,
  );
  log(`… stage partialCompany: +${stats.unions_partialCompany} unions`, quiet);

  const clusters = [...uf.clusters().values()];
  stats.clusters = clusters.length;

  interface Assembled {
    sortKey: string;
    cells: string[];
    method: string;
  }
  const assembled: Assembled[] = [];

  for (const memberIdxs of clusters) {
    const members = memberIdxs.map((i) => rows[i]);
    const credRows = members
      .filter((m) => m.kind === "C")
      .map((m) => cred[m.ref])
      .sort((a, b) => Number(a.nrCrd) - Number(b.nrCrd));
    const ucmrRows = members
      .filter((m) => m.kind === "U")
      .map((m) => ucmr[m.ref])
      .sort((a, b) => Number(a.nr) - Number(b.nr));
    const upfrRows = members
      .filter((m) => m.kind === "P")
      .map((m) => upfr[m.ref])
      .sort((a, b) => Number(a.nr) - Number(b.nr));

    const sourcesPresent: string[] = [];
    if (credRows.length > 0) sourcesPresent.push(SOURCE_LABEL.C);
    if (ucmrRows.length > 0) sourcesPresent.push(SOURCE_LABEL.U);
    if (upfrRows.length > 0) sourcesPresent.push(SOURCE_LABEL.P);

    // Display-name preference: CREDIDAM civil name (proper case), then UPFR
    // (spaced display form), then UCMR-ADA (often glued uppercase, e.g.
    // "1ARTISTMUSIC SRL").
    const displayName =
      credRows.length > 0
        ? cleanText(`${credRows[0].nume} ${credRows[0].prenume}`)
        : cleanText(upfrRows[0]?.name ?? ucmrRows[0]?.name ?? "");

    const method = methodOfCluster(members);
    stats[`method_${method}`] = (stats[`method_${method}`] ?? 0) + 1;

    const flags: string[] = [];
    if (credRows.length > 1) flags.push(`Înregistrări multiple CREDIDAM ×${credRows.length}`);
    if (ucmrRows.length > 1) flags.push(`Înregistrări multiple UCMR-ADA ×${ucmrRows.length}`);
    if (upfrRows.length > 1) flags.push(`Înregistrări multiple UPFR ×${upfrRows.length}`);

    assembled.push({
      sortKey: nameTokens(displayName).join(" "),
      method,
      cells: [
        "", // Nr, filled after sorting
        displayName,
        joinDistinct(credRows.map((r) => r.pseudonim)),
        isCompany(credRows, ucmrRows, upfrRows, members) ? "Companie" : "Persoană fizică",
        sourcesPresent.join("+"),
        credRows.map((r) => r.nrCrd).join(";"),
        joinDistinct(credRows.map((r) => r.dataMembru)),
        joinDistinct(credRows.map((r) => r.revocare1)),
        joinDistinct(credRows.map((r) => r.redobandire1)),
        joinDistinct(credRows.map((r) => r.revocare2)),
        joinDistinct(credRows.map((r) => r.redobandire2)),
        ucmrRows.map((r) => r.nr).join(";"),
        joinDistinct(ucmrRows.map((r) => r.anul)),
        joinDistinct(ucmrRows.map((r) => r.calitate)),
        upfrRows.map((r) => r.nr).join(";"),
        joinDistinct(upfrRows.map((r) => r.statut)),
        joinDistinct(upfrRows.map((r) => r.link)),
        joinDistinct(upfrRows.map((r) => r.logo)),
        method,
        flags.join("; "),
      ],
    });
  }

  // Codepoint sort (not locale-aware) so the output is identical across runtimes.
  assembled.sort((a, b) => {
    if (a.sortKey !== b.sortKey) return a.sortKey < b.sortKey ? -1 : 1;
    const tieA = a.cells.slice(1).join(" ");
    const tieB = b.cells.slice(1).join(" ");
    return tieA < tieB ? -1 : tieA > tieB ? 1 : 0;
  });
  assembled.forEach((entry, i) => {
    entry.cells[0] = String(i + 1);
  });

  const headers = [
    "Nr",
    "NumeComplet",
    "Pseudonim",
    "Tip",
    "Surse",
    "CREDIDAM_NrCRD",
    "CREDIDAM_DataMembru",
    "CREDIDAM_DataRevocare1",
    "CREDIDAM_DataRedobandire1",
    "CREDIDAM_DataRevocare2",
    "CREDIDAM_DataRedobandire2",
    "UCMR_Nr",
    "UCMR_AnulMembru",
    "UCMR_Calitate",
    "UPFR_Nr",
    "UPFR_Statut",
    "UPFR_Link",
    "UPFR_Logo",
    "MetodaPotrivire",
    "Observatii",
  ];
  const outRows = assembled.map((entry) => entry.cells);
  stats.rowsWritten = outRows.length;

  if (outputPath) {
    const directory = path.dirname(path.resolve(outputPath));
    await mkdir(directory, { recursive: true });
    await writeFile(outputPath, rowsToCsv(headers, outRows, delimiter, bom), "utf8");
  }
  return { headers, rows: outRows, warnings, stats };
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function scriptDirectory(): string {
  return path.dirname(fileURLToPath(import.meta.url));
}

function printUsage(): void {
  console.log(
    [
      "Usage: bun run merge-members-csv.ts [options]",
      "",
      "Inputs (defaults: the three source CSVs next to this script):",
      "      --credidam <file>    CREDIDAM CSV   (default: Membri-Activi-1.csv)",
      "      --ucmr <file>        UCMR-ADA CSV   (default: Lista-membri-UCMR-ADA-la-01.10.2026.csv)",
      "      --upfr <file>        UPFR CSV       (default: membrii-upfr.csv)",
      "",
      "Options:",
      "  -o, --out <file>       Output CSV (default: membri-unificati.csv in the cwd)",
      "      --delimiter <char>   Field delimiter (default: ,)",
      "      --no-bom             Do not write a UTF-8 BOM (default: BOM written)",
      "      --quiet              Suppress progress output",
      "  -h, --help             Show this help",
    ].join("\n"),
  );
}

interface CliArgs {
  credidamPath: string;
  ucmrPath: string;
  upfrPath: string;
  outputPath: string;
  delimiter: string;
  bom: boolean;
  quiet: boolean;
  help: boolean;
}

function parseArgs(argv: string[]): CliArgs {
  const dir = scriptDirectory();
  const args: CliArgs = {
    credidamPath: path.join(dir, "Membri-Activi-1.csv"),
    ucmrPath: path.join(dir, "Lista-membri-UCMR-ADA-la-01.10.2026.csv"),
    upfrPath: path.join(dir, "membrii-upfr.csv"),
    outputPath: path.join(process.cwd(), "membri-unificati.csv"),
    delimiter: ",",
    bom: true,
    quiet: false,
    help: false,
  };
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
    } else if (arg === "--credidam") {
      args.credidamPath = valueAfter(arg);
    } else if (arg.startsWith("--credidam=")) {
      args.credidamPath = arg.slice("--credidam=".length);
    } else if (arg === "--ucmr") {
      args.ucmrPath = valueAfter(arg);
    } else if (arg.startsWith("--ucmr=")) {
      args.ucmrPath = arg.slice("--ucmr=".length);
    } else if (arg === "--upfr") {
      args.upfrPath = valueAfter(arg);
    } else if (arg.startsWith("--upfr=")) {
      args.upfrPath = arg.slice("--upfr=".length);
    } else if (arg === "--delimiter") {
      args.delimiter = valueAfter(arg);
    } else if (arg.startsWith("--delimiter=")) {
      args.delimiter = arg.slice("--delimiter=".length);
    } else if (arg === "--no-bom") {
      args.bom = false;
    } else if (arg === "--quiet") {
      args.quiet = true;
    } else if (arg.startsWith("-")) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      throw new Error(`Unexpected argument: ${arg} (use --credidam/--ucmr/--upfr/-o)`);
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
  const result = await mergeMembersCsv(args.credidamPath, args.ucmrPath, args.upfrPath, {
    outputPath: args.outputPath,
    delimiter: args.delimiter,
    bom: args.bom,
    quiet: args.quiet,
  });

  for (const warning of result.warnings) console.error(`Warning: ${warning}`);
  if (!args.quiet) {
    console.error(
      `Done: ${result.stats.credidamRows} CREDIDAM + ${result.stats.ucmrRows} UCMR-ADA + ${result.stats.upfrRows} UPFR rows ` +
        `-> ${result.rows.length} unified rows -> ${args.outputPath}`,
    );
    const methodStats = Object.entries(result.stats)
      .filter(([key]) => key.startsWith("method_"))
      .map(([key, value]) => `${key.slice("method_".length)}: ${value}`)
      .join("; ");
    if (methodStats) console.error(`By match method: ${methodStats}`);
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
