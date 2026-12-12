import {hashIp, logAudit, requestIp, type IpServer} from './audit';
import {getDatabase, type Database} from './db';
import {
  buildReport,
  checkNeutralityPhrases,
  describeCitationFailure,
  normalizeQuote,
  verifyCitations as verifyCitationList,
  type CheckReport,
  type NeutralityFlag,
  type SourceChunk,
} from './summary-checks';

// Admin review of agenda-item summaries. Only `approved` summaries are public
// (every member-facing query filters on it), so approve/unpublish is the
// publish switch. Every action, including blocked ones, appends an audit_log
// row through logAudit(); audit rows are never updated or deleted.

const noStore = {'Cache-Control': 'no-store'};

type Actor = {id: string; name: string; email: string};

type ItemRow = {
  id: string;
  assembly_id: string;
  assembly_title: string;
  society_name: string;
  order_index: number;
  title: string;
  source_document_id: string | null;
  summary_short: string;
  summary_long: string;
  impact_performer: string | null;
  impact_songwriter: string | null;
  impact_producer: string | null;
  citations: unknown;
  status: string;
  reviewed_by: string | null;
  reviewed_at: string | Date | null;
  checks: unknown;
};

type Citation = {page: number; quote: string; section?: string};

function json(data: unknown, status = 200) {
  return Response.json(data, {status, headers: noStore});
}

function parseCitations(value: unknown): Citation[] {
  let parsed: unknown = value;
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];
  const result: Citation[] = [];
  for (const entry of parsed) {
    if (typeof entry !== 'object' || entry === null) continue;
    const {page, quote, section} = entry as Record<string, unknown>;
    if (typeof page === 'number' && typeof quote === 'string') {
      result.push({page, quote, section: typeof section === 'string' ? section : undefined});
    }
  }
  return result;
}

// Verbatim means the same words in the same order. Whitespace, quote style,
// dashes and soft hyphens are normalised so PDF extraction noise does not
// fail an honest quote.
export function normalizeForQuote(value: string) {
  return normalizeQuote(value);
}

function excerptAround(text: string, quote: string) {
  const flat = text.replace(/\s+/g, ' ').trim();
  const index = flat.toLowerCase().indexOf(quote.replace(/\s+/g, ' ').trim().toLowerCase());
  if (index < 0) return flat.slice(0, 600);
  const start = Math.max(0, index - 200);
  return `${start > 0 ? '…' : ''}${flat.slice(start, index + quote.length + 200)}${index + quote.length + 200 < flat.length ? '…' : ''}`;
}

async function verifyCitations(db: Database, item: ItemRow) {
  const citations = parseCitations(item.citations);
  let chunks: SourceChunk[] = [];
  if (item.source_document_id && citations.length > 0) {
    chunks = await db.query<SourceChunk>(
      'SELECT page, section, text FROM chunk WHERE document_id = $1 ORDER BY page, id',
      [item.source_document_id],
    );
  }
  const pages = new Map<number, string>();
  for (const chunk of chunks) {
    pages.set(chunk.page, `${pages.get(chunk.page) ?? ''} ${chunk.text}`.trim());
  }
  return verifyCitationList(
    citations.map(({page, quote}) => ({page, quote})),
    chunks,
  ).map((check, index) => ({
    page: check.page,
    quote: check.quote,
    section: citations[index]?.section ?? null,
    isVerified: check.ok,
    reason: check.reason,
    reasonText: check.ok
      ? 'Citatul apare cuvânt cu cuvânt pe pagina indicată.'
      : describeCitationFailure(check),
    foundOnPage: check.foundOnPage,
    excerpt: pages.get(check.page) ? excerptAround(pages.get(check.page)!, check.quote) : null,
  }));
}

function iso(value: string | Date | null) {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : value;
}


function parseStored(value: unknown): CheckReport | null {
  let parsed: unknown = value;
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const report = parsed as Partial<CheckReport>;
  return Array.isArray(report.citations) && report.neutrality ? (report as CheckReport) : null;
}

function itemFields(item: ItemRow) {
  const fields: Record<string, string> = {
    one_line: item.summary_short,
    explanation: item.summary_long,
  };
  if (item.impact_performer) fields.impact_performer = item.impact_performer;
  if (item.impact_songwriter) fields.impact_songwriter = item.impact_songwriter;
  if (item.impact_producer) fields.impact_producer = item.impact_producer;
  return fields;
}

// Live phrase-list flags on the current text, plus model flags from the
// generation-time report while the text is unchanged since then.
function neutralityFlagsFor(item: ItemRow): NeutralityFlag[] {
  const flags = checkNeutralityPhrases(itemFields(item));
  const stored = parseStored(item.checks);
  const keys = new Set(flags.map(flag => `${flag.field}|${flag.text}`));
  for (const flag of stored?.neutrality.flags ?? []) {
    if (flag.source === 'model' && !keys.has(`${flag.field}|${flag.text}`)) flags.push(flag);
  }
  return flags;
}

function storedChecks(item: ItemRow) {
  const stored = parseStored(item.checks);
  return stored ? {checkedAt: stored.checkedAt, passed: stored.passed, method: stored.neutrality.method} : null;
}

// Recompute the offline report for the current text after an edit.
async function freshReport(db: Database, item: ItemRow): Promise<CheckReport> {
  const citations = parseCitations(item.citations);
  let chunks: Array<{page: number; section: string | null; text: string}> = [];
  if (item.source_document_id) {
    chunks = await db.query('SELECT page, section, text FROM chunk WHERE document_id = $1 ORDER BY page, id', [
      item.source_document_id,
    ]);
  }
  return buildReport(
    verifyCitationList(citations.map(({page, quote}) => ({page, quote})), chunks),
    {method: 'phrase_list', flags: checkNeutralityPhrases(itemFields(item))},
  );
}

const itemSelect = `
  SELECT ai.id, ai.assembly_id, a.title AS assembly_title, s.name AS society_name,
         ai.order_index, ai.title, ai.source_document_id, ai.summary_short, ai.summary_long,
         ai.impact_performer, ai.impact_songwriter, ai.impact_producer, ai.citations,
         ai.status, ai.reviewed_by, ai.reviewed_at, ai.checks
  FROM agenda_item ai
  JOIN assembly a ON a.id = ai.assembly_id
  JOIN society s ON s.id = a.society_id
`;

async function presentItem(db: Database, item: ItemRow) {
  const citations = await verifyCitations(db, item);
  return {
    id: item.id,
    assembly: {id: item.assembly_id, title: item.assembly_title, society: item.society_name},
    order: item.order_index,
    title: item.title,
    status: item.status,
    summaryShort: item.summary_short,
    summaryLong: item.summary_long,
    impact: {
      performer: item.impact_performer,
      songwriter: item.impact_songwriter,
      producer: item.impact_producer,
    },
    citations,
    allCitationsVerified: citations.length > 0 && citations.every(citation => citation.isVerified),
    neutralityFlags: neutralityFlagsFor(item),
    checks: storedChecks(item),
    reviewedBy: item.reviewed_by,
    reviewedAt: iso(item.reviewed_at),
  };
}

function snapshot(item: ItemRow) {
  return {
    status: item.status,
    summaryShort: item.summary_short,
    summaryLong: item.summary_long,
    impactPerformer: item.impact_performer,
    impactSongwriter: item.impact_songwriter,
    impactProducer: item.impact_producer,
    reviewedBy: item.reviewed_by,
    reviewedAt: iso(item.reviewed_at),
  };
}

async function audit(
  actor: Actor,
  action: string,
  objectId: string,
  before: unknown,
  after: unknown,
  detail?: unknown,
  ipHash?: string | null,
) {
  await logAudit({
    actor: actor.email,
    action,
    objectType: 'agenda_item',
    objectId,
    before,
    after,
    detail,
    ipHash,
  });
}

async function loadItem(db: Database, id: string) {
  const rows = await db.query<ItemRow>(`${itemSelect} WHERE ai.id = $1 LIMIT 1`, [id]);
  return rows[0] ?? null;
}

export async function listReviewItems() {
  const db = await getDatabase();
  const rows = await db.query<ItemRow>(`${itemSelect} ORDER BY a.date, ai.order_index`);
  const items = await Promise.all(rows.map(row => presentItem(db, row)));
  return json({items});
}

function cleanText(value: unknown, max: number): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') return undefined;
  return value.trim().slice(0, max);
}

export async function reviewAction(request: Request, actor: Actor, server?: IpServer | null) {
  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (typeof parsed !== 'object' || parsed === null) throw new Error('shape');
    body = parsed as Record<string, unknown>;
  } catch {
    return json({message: 'Cererea nu este validă.'}, 400);
  }

  const id = typeof body.id === 'string' ? body.id : '';
  const action = body.action;
  if (!id || (action !== 'edit' && action !== 'approve' && action !== 'unpublish')) {
    return json({message: 'Alege un punct și o acțiune.'}, 400);
  }

  const ipHash = hashIp(requestIp(request, server));
  const db = await getDatabase();
  const before = await loadItem(db, id);
  if (!before) return json({message: 'Punctul de agendă nu există.'}, 404);

  if (action === 'edit') {
    const next = {
      summaryShort: cleanText(body.summaryShort, 600) ?? before.summary_short,
      summaryLong: cleanText(body.summaryLong, 4000) ?? before.summary_long,
      impactPerformer: body.impactPerformer === undefined ? before.impact_performer : cleanText(body.impactPerformer, 1500) || null,
      impactSongwriter: body.impactSongwriter === undefined ? before.impact_songwriter : cleanText(body.impactSongwriter, 1500) || null,
      impactProducer: body.impactProducer === undefined ? before.impact_producer : cleanText(body.impactProducer, 1500) || null,
    };
    if (!next.summaryShort || !next.summaryLong) {
      return json({message: 'Rezumatul scurt și cel lung nu pot fi goale.'}, 400);
    }
    // Editing an approved summary keeps it published, so the change is public at
    // once; the editor becomes the reviewer of record. Drafts stay unpublished.
    const isPublished = before.status === 'approved';
    await db.query(`
      UPDATE agenda_item
      SET summary_short = $2, summary_long = $3,
          impact_performer = $4, impact_songwriter = $5, impact_producer = $6,
          reviewed_by = CASE WHEN $7 THEN $8 ELSE reviewed_by END,
          reviewed_at = CASE WHEN $7 THEN now() ELSE reviewed_at END
      WHERE id = $1
    `, [id, next.summaryShort, next.summaryLong, next.impactPerformer, next.impactSongwriter,
      next.impactProducer, isPublished, actor.email]);
    let after = (await loadItem(db, id))!;
    await db.query('UPDATE agenda_item SET checks = $2::jsonb WHERE id = $1', [id, JSON.stringify(await freshReport(db, after))]);
    after = (await loadItem(db, id))!;
    await audit(actor, 'summary.edit', id, snapshot(before), snapshot(after), undefined, ipHash);
    return json({item: await presentItem(db, after)});
  }

  if (action === 'approve') {
    const citations = await verifyCitations(db, before);
    const failing = citations.filter(citation => !citation.isVerified);
    if (citations.length === 0 || failing.length > 0) {
      await audit(actor, 'summary.approve_blocked', id, snapshot(before), null, {
        reason: citations.length === 0
          ? 'no citations'
          : failing.map(citation => `${citation.page}: ${citation.reason}`).join('; '),
        failingPages: failing.map(citation => citation.page),
        failingReasons: failing.map(citation => citation.reason),
      }, ipHash);
      return json({
        message: citations.length === 0
          ? 'Nu poți aproba un rezumat fără citate din documentul sursă.'
          : `Aprobarea este blocată: ${failing.length} citat(e) nu trec verificarea (${failing.map(citation => `pagina ${citation.page}: ${citation.reasonText}`).join('; ')}).`,
      }, 409);
    }
    const flags = neutralityFlagsFor(before);
    if (flags.length > 0) {
      await audit(actor, 'summary.approve_blocked', id, snapshot(before), null, {
        reason: 'recommendation or judgment language',
        flags: flags.map(flag => ({field: flag.field, text: flag.text, reason: flag.reason, source: flag.source})),
      }, ipHash);
      return json({
        message: `Aprobarea este blocată: textul conține formulări de recomandare sau judecată (${flags.map(flag => `"${flag.text}"`).join(', ')}). Reformulează descriptiv.`,
      }, 409);
    }
    await db.query(`
      UPDATE agenda_item SET status = 'approved', reviewed_by = $2, reviewed_at = now() WHERE id = $1
    `, [id, actor.email]);
    const after = (await loadItem(db, id))!;
    await audit(actor, 'summary.approve', id, snapshot(before), snapshot(after), undefined, ipHash);
    return json({item: await presentItem(db, after)});
  }

  await db.query(`UPDATE agenda_item SET status = 'needs_review' WHERE id = $1`, [id]);
  const after = (await loadItem(db, id))!;
  await audit(actor, 'summary.unpublish', id, snapshot(before), snapshot(after), undefined, ipHash);
  return json({item: await presentItem(db, after)});
}
