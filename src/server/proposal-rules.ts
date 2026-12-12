// Pure rules for member proposals: states, limits and field validation.
// Kept free of database access so they can be unit tested directly.

export const proposalStatuses = ['draft', 'pending_review', 'open', 'closed', 'rejected'] as const;
export type ProposalStatus = (typeof proposalStatuses)[number];

export const proposalLimits = {
  // Drafts, proposals in review and open proposals all count as active.
  maxActivePerMember: 3,
  createsPerHour: 5,
  reportsPerHour: 10,
};

// Public pages show only these statuses. Drafts, pending and rejected stay private.
export const publicStatuses: ProposalStatus[] = ['open', 'closed'];

const transitions: Record<ProposalStatus, ProposalStatus[]> = {
  draft: ['pending_review'],
  pending_review: ['open', 'rejected'],
  open: ['rejected'],
  rejected: ['pending_review'],
  closed: [],
};

export function canTransition(from: ProposalStatus, to: ProposalStatus) {
  return transitions[from].includes(to);
}

export function isProposalStatus(value: unknown): value is ProposalStatus {
  return typeof value === 'string' && (proposalStatuses as readonly string[]).includes(value);
}

export type ProposalSource = {label: string; url: string};

export type ProposalFields = {
  title: string;
  summary: string;
  rationale: string;
  requestedAction: string;
  sources: ProposalSource[];
};

export const fieldBounds = {
  title: {min: 8, max: 140},
  summary: {min: 20, max: 300},
  rationale: {min: 50, max: 3000},
  requestedAction: {min: 20, max: 600},
  sources: {max: 5},
  sourceLabel: {max: 120},
  sourceUrl: {max: 500},
  reportReason: {min: 10, max: 500},
  rejectionReason: {min: 10, max: 1000},
  editNote: {min: 5, max: 500},
};

export type Validation<T> = {ok: true; value: T} | {ok: false; message: string};

function clean(value: unknown) {
  // Strip control characters but keep line breaks, then trim.
  return typeof value === 'string'
    // eslint-disable-next-line no-control-regex
    ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim()
    : '';
}

export function cleanText(value: unknown) {
  return clean(value);
}

export function checkLength(
  value: string,
  label: string,
  bounds: {min: number; max: number},
): string | null {
  if (value.length < bounds.min) return `${label} trebuie să aibă cel puțin ${bounds.min} de caractere.`;
  if (value.length > bounds.max) return `${label} poate avea cel mult ${bounds.max} de caractere.`;
  return null;
}

const ipv4 = /^\d{1,3}(\.\d{1,3}){3}$/;

// Sources are public links shown to other members: http or https, a real host
// name, no credentials in the URL.
export function parseSourceUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.username || url.password) return null;
  if (!url.hostname.includes('.') || ipv4.test(url.hostname) || url.hostname.startsWith('[')) return null;
  return url.href;
}

export function normalizeSources(raw: unknown): Validation<ProposalSource[]> {
  if (raw === undefined || raw === null) return {ok: true, value: []};
  if (!Array.isArray(raw)) return {ok: false, message: 'Sursele trebuie trimise ca listă de linkuri.'};
  if (raw.length > fieldBounds.sources.max) {
    return {ok: false, message: `Poți adăuga cel mult ${fieldBounds.sources.max} surse.`};
  }
  const sources: ProposalSource[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    const rawUrl = typeof entry === 'string' ? entry : (entry as {url?: unknown} | null)?.url;
    const rawLabel = typeof entry === 'object' && entry !== null ? (entry as {label?: unknown}).label : '';
    const urlText = clean(rawUrl);
    if (urlText.length > fieldBounds.sourceUrl.max) {
      return {ok: false, message: 'Un link de sursă este prea lung.'};
    }
    const href = parseSourceUrl(urlText);
    if (!href) return {ok: false, message: `Sursa „${urlText.slice(0, 60)}” nu este un link http sau https valid.`};
    if (seen.has(href)) continue;
    seen.add(href);
    const label = clean(rawLabel).slice(0, fieldBounds.sourceLabel.max) || new URL(href).hostname.replace(/^www\./, '');
    sources.push({label, url: href});
  }
  return {ok: true, value: sources};
}

type Body = Record<string, unknown>;

// Validates the editable wording. With `partial` only the supplied fields are checked
// (admin edits); otherwise every text field is required.
export function validateFields(body: Body, partial: boolean): Validation<Partial<ProposalFields>> {
  const value: Partial<ProposalFields> = {};
  const text: Array<['title' | 'summary' | 'rationale' | 'requestedAction', string]> = [
    ['title', 'Titlul'],
    ['summary', 'Rezumatul'],
    ['rationale', 'Motivarea'],
    ['requestedAction', 'Acțiunea cerută'],
  ];
  for (const [key, label] of text) {
    if (body[key] === undefined && partial) continue;
    const field = clean(body[key]);
    const error = checkLength(field, label, fieldBounds[key]);
    if (error) return {ok: false, message: error};
    value[key] = field;
  }
  if (body.sources !== undefined || !partial) {
    const sources = normalizeSources(body.sources);
    if (!sources.ok) return sources;
    value.sources = sources.value;
  }
  return {ok: true, value};
}

export function deriveSummary(requestedAction: string) {
  const flat = requestedAction.replace(/\s+/g, ' ').trim();
  return flat.length <= fieldBounds.summary.max ? flat : `${flat.slice(0, fieldBounds.summary.max - 1).trimEnd()}…`;
}

export function diffFields(before: ProposalFields, after: ProposalFields) {
  const changedBefore: Record<string, unknown> = {};
  const changedAfter: Record<string, unknown> = {};
  for (const key of ['title', 'summary', 'rationale', 'requestedAction', 'sources'] as const) {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
      changedBefore[key] = before[key];
      changedAfter[key] = after[key];
    }
  }
  return {before: changedBefore, after: changedAfter, changed: Object.keys(changedAfter).length > 0};
}
