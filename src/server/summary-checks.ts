// The trust layer for summaries: "no quote, no publication; no recommendation,
// no publication". Everything here except the optional model call is pure, so it
// runs in tests and CI with no network and no API keys.

export type SourceChunk = {page: number; section: string | null; text: string};
export type CitationInput = {page: number; quote: string};

// Verbatim means the same words in the same order. Whitespace, quote style,
// dashes and soft hyphens are normalised so PDF extraction noise does not fail
// an honest quote. Wording, numbers and page are never normalised away.
export function normalizeQuote(value: string) {
  return value
    .normalize('NFC')
    .replace(/­/g, '')
    .replace(/[„”“"«»]/g, '"')
    .replace(/[’‘`´]/g, "'")
    .replace(/[–—−]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function fold(text: string) {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ');
}

const MIN_QUOTE_CHARS = 10;

export type CitationFailure =
  | 'invalid_page'
  | 'quote_too_short'
  | 'page_not_in_document'
  | 'not_verbatim'
  | 'found_on_other_page';

export type CitationCheck = {
  page: number;
  quote: string;
  ok: boolean;
  reason: CitationFailure | null;
  // When the quote exists but on a different page, where it was found.
  foundOnPage: number | null;
};

function pageTexts(chunks: SourceChunk[]) {
  const pages = new Map<number, string>();
  for (const chunk of chunks) pages.set(chunk.page, `${pages.get(chunk.page) ?? ''} ${chunk.text}`.trim());
  return pages;
}

export function verifyCitations(citations: CitationInput[], chunks: SourceChunk[]): CitationCheck[] {
  const pages = pageTexts(chunks);
  const normalized = new Map([...pages].map(([page, text]) => [page, normalizeQuote(text)]));

  return citations.map(({page, quote}) => {
    const fail = (reason: CitationFailure, foundOnPage: number | null = null): CitationCheck => ({
      page, quote, ok: false, reason, foundOnPage,
    });
    if (!Number.isInteger(page) || page < 1) return fail('invalid_page');
    const needle = normalizeQuote(quote);
    if (needle.length < MIN_QUOTE_CHARS) return fail('quote_too_short');
    const onPage = normalized.get(page);
    if (onPage === undefined) return fail('page_not_in_document');
    if (onPage.includes(needle)) return {page, quote, ok: true, reason: null, foundOnPage: page};
    for (const [other, text] of normalized) {
      if (other !== page && text.includes(needle)) return fail('found_on_other_page', other);
    }
    return fail('not_verbatim');
  });
}

export function describeCitationFailure(check: CitationCheck) {
  switch (check.reason) {
    case 'invalid_page': return 'pagina nu este un număr valid';
    case 'quote_too_short': return 'citatul este prea scurt';
    case 'page_not_in_document': return `pagina ${check.page} nu există în fragmentele furnizate`;
    case 'found_on_other_page': return `citatul nu este pe pagina ${check.page}, ci pe pagina ${check.foundOnPage}`;
    default: return `citatul nu apare cuvânt cu cuvânt pe pagina ${check.page}`;
  }
}

// ---------- Neutrality ----------

export type SummaryFields = Record<string, string>;

export type NeutralityFlag = {
  field: string;
  text: string;
  reason: string;
  source: 'phrase_list' | 'model';
};

// Romanian banned-phrase list: directive or judgmental language about how to
// vote. Patterns run on accent-folded lowercase text (JS `\b` ignores accents).
const bannedPatterns: Array<{pattern: RegExp; reason: string}> = [
  {pattern: /\b(nu )?ar trebui sa (vot|aprob|sustin|resping|alegi|alegeti|abtin)/, reason: 'îndeamnă la o alegere de vot'},
  {pattern: /\bar fi bine sa (vot|aprob|sustin|resping|alegi|alegeti)/, reason: 'îndeamnă la o alegere de vot'},
  {pattern: /\bvot(eaza|ati|ezi|eze)\b/, reason: 'instrucțiune de vot'},
  {pattern: /\b(iti|va|te|v-?) ?(recomand|sugerez|sfatuiesc|indemn)/, reason: 'recomandare personală'},
  {pattern: /\b(recomand|recomandam|sugeram|sfatuim|indemnam)\b/, reason: 'recomandare'},
  {pattern: /\bvotul (tau |dumneavoastra )?(ideal|corect|potrivit)/, reason: 'spune care ar fi votul corect'},
  {pattern: /\b(este|e) (o )?(propunere|decizie|regula) (buna|rea|nedreapta|dezavantajoasa)\b/, reason: 'judecată de valoare'},
  {pattern: /\b(in mod clar|evident|categoric) (dezavantaj|avantaj|nedrept|gresit)/, reason: 'judecată de valoare'},
  {pattern: /\b(trebuie|merita) (respins|aprobat|sustinut|votat)/, reason: 'îndeamnă la o alegere de vot'},
];

export function findRecommendation(text: string): string | null {
  const folded = fold(text);
  for (const {pattern} of bannedPatterns) {
    const match = pattern.exec(folded);
    if (match) return match[0];
  }
  return null;
}

export function checkNeutralityPhrases(fields: SummaryFields): NeutralityFlag[] {
  const flags: NeutralityFlag[] = [];
  for (const [field, text] of Object.entries(fields)) {
    const folded = fold(text);
    const hits: Array<{start: number; end: number; text: string; reason: string}> = [];
    for (const {pattern, reason} of bannedPatterns) {
      const match = pattern.exec(folded);
      if (match) hits.push({start: match.index, end: match.index + match[0].length, text: match[0], reason});
    }
    // Several patterns can describe the same words; report each stretch once.
    hits.sort((a, b) => a.start - b.start || b.end - a.end);
    let coveredUntil = -1;
    for (const hit of hits) {
      if (hit.start < coveredUntil) continue;
      coveredUntil = hit.end;
      flags.push({field, text: hit.text, reason: hit.reason, source: 'phrase_list'});
    }
  }
  return flags;
}

// A cheaper second model judges language the phrase list cannot see. It is
// injected so tests can stub it, and any failure falls back to the phrase list
// alone: the list always runs, the model can only add flags.
export type NeutralityModelCall = (fields: SummaryFields) => Promise<unknown>;

function parseModelFlags(raw: unknown, fields: SummaryFields): NeutralityFlag[] | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const list = (raw as {flags?: unknown}).flags;
  if (!Array.isArray(list)) return null;
  const flags: NeutralityFlag[] = [];
  for (const entry of list) {
    if (typeof entry !== 'object' || entry === null) return null;
    const {field, text, reason} = entry as Record<string, unknown>;
    if (typeof field !== 'string' || !(field in fields) || typeof text !== 'string' || typeof reason !== 'string') return null;
    flags.push({field, text: text.slice(0, 200), reason: reason.slice(0, 200), source: 'model'});
  }
  return flags;
}

export async function checkNeutrality(
  fields: SummaryFields,
  modelCall?: NeutralityModelCall,
): Promise<{method: 'model' | 'phrase_list'; flags: NeutralityFlag[]}> {
  const flags = checkNeutralityPhrases(fields);
  if (!modelCall) return {method: 'phrase_list', flags};
  try {
    const modelFlags = parseModelFlags(await modelCall(fields), fields);
    if (!modelFlags) return {method: 'phrase_list', flags};
    return {method: 'model', flags: [...flags, ...modelFlags]};
  } catch {
    return {method: 'phrase_list', flags};
  }
}

// ---------- Stored report ----------

export type CheckReport = {
  checkedAt: string;
  citations: CitationCheck[];
  neutrality: {method: 'model' | 'phrase_list'; flags: NeutralityFlag[]};
  passed: boolean;
};

export function buildReport(
  citations: CitationCheck[],
  neutrality: CheckReport['neutrality'],
  now = new Date(),
): CheckReport {
  return {
    checkedAt: now.toISOString(),
    citations,
    neutrality,
    passed: citations.length > 0 && citations.every(c => c.ok) && neutrality.flags.length === 0,
  };
}
