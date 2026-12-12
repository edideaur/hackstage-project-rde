import {getDatabase} from './db';

// Read side of the append-only audit trail. Filters are parsed once and reused
// by the JSON viewer and the CSV export so both always agree. Bad input returns
// a Romanian message (400) instead of falling through as a database error.

export const auditLimitDefault = 50;
export const auditLimitMax = 200;
export const auditCsvRowCap = 10000;

export type AuditFilters = {
  actor: string;
  objectType: string;
  objectId: string;
  from: string | null;
  fromIso: string | null;
  to: string | null;
  toIso: string | null;
  toExclusive: boolean;
  limit: number;
  offset: number;
};

export type AuditRow = {
  id: string;
  at: string | Date;
  actor: string;
  action: string;
  object_type: string;
  object_id: string;
  detail: unknown;
  before: unknown;
  after: unknown;
  ip_hash: string | null;
};

export type AuditItem = {
  id: string;
  at: string;
  actor: string;
  action: string;
  objectType: string;
  objectId: string;
  detail: unknown;
  before: unknown;
  after: unknown;
  ipHash: string | null;
};

export type AuditPage = {
  items: AuditItem[];
  total: number;
  limit: number;
  offset: number;
};

type ParseResult =
  | {ok: true; filters: AuditFilters}
  | {ok: false; message: string};

type DateBound = {iso: string; exclusive: boolean};

const dateOnlyPattern = /^\d{4}-\d{2}-\d{2}$/;

function textParam(value: string | null, max: number) {
  return (value ?? '').trim().slice(0, max);
}

export function clampLimit(raw: string | null): number {
  if (!raw || raw.trim() === '') return auditLimitDefault;
  const value = Number(raw);
  if (!Number.isFinite(value)) return auditLimitDefault;
  return Math.min(auditLimitMax, Math.max(1, Math.trunc(value)));
}

function clampOffset(raw: string | null): number {
  if (!raw || raw.trim() === '') return 0;
  const value = Number(raw);
  if (!Number.isFinite(value)) return 0;
  return Math.min(1_000_000, Math.max(0, Math.trunc(value)));
}

function parseBound(raw: string, isEnd: boolean): DateBound | null {
  if (dateOnlyPattern.test(raw)) {
    const [year, month, day] = raw.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      return null;
    }
    if (isEnd) date.setUTCDate(date.getUTCDate() + 1);
    return {iso: date.toISOString(), exclusive: isEnd};
  }

  const parsed = Date.parse(raw);
  if (Number.isNaN(parsed)) return null;
  return {iso: new Date(parsed).toISOString(), exclusive: false};
}

export function parseAuditFilters(search: URLSearchParams): ParseResult {
  const actor = textParam(search.get('actor'), 200);
  const objectType = textParam(search.get('objectType'), 80);
  const objectId = textParam(search.get('objectId'), 200);
  const rawFrom = textParam(search.get('from'), 40);
  const rawTo = textParam(search.get('to'), 40);

  const from = rawFrom ? parseBound(rawFrom, false) : null;
  if (rawFrom && !from) return {ok: false, message: 'Data de început nu este validă.'};
  const to = rawTo ? parseBound(rawTo, true) : null;
  if (rawTo && !to) return {ok: false, message: 'Data de sfârșit nu este validă.'};
  if (from && to && Date.parse(from.iso) > Date.parse(to.iso)) {
    return {ok: false, message: 'Data de început este după data de sfârșit.'};
  }

  return {
    ok: true,
    filters: {
      actor,
      objectType,
      objectId,
      from: rawFrom || null,
      fromIso: from?.iso ?? null,
      to: rawTo || null,
      toIso: to?.iso ?? null,
      toExclusive: to?.exclusive ?? false,
      limit: clampLimit(search.get('limit')),
      offset: clampOffset(search.get('offset')),
    },
  };
}

function buildWhere(filters: AuditFilters) {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filters.actor) {
    params.push(filters.actor);
    conditions.push(`position(lower($${params.length}) in lower(actor)) > 0`);
  }
  if (filters.objectType) {
    params.push(filters.objectType);
    conditions.push(`object_type = $${params.length}`);
  }
  if (filters.objectId) {
    params.push(filters.objectId);
    conditions.push(`object_id = $${params.length}`);
  }
  if (filters.fromIso) {
    params.push(filters.fromIso);
    conditions.push(`at >= $${params.length}`);
  }
  if (filters.toIso) {
    params.push(filters.toIso);
    conditions.push(`at ${filters.toExclusive ? '<' : '<='} $${params.length}`);
  }

  return {
    clause: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '',
    params,
  };
}

function parseJson(value: unknown) {
  if (typeof value !== 'string') return value ?? null;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value;
  }
}

function iso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value;
}

export function presentAuditRow(row: AuditRow): AuditItem {
  return {
    id: row.id,
    at: iso(row.at),
    actor: row.actor,
    action: row.action,
    objectType: row.object_type,
    objectId: row.object_id,
    detail: parseJson(row.detail),
    before: parseJson(row.before),
    after: parseJson(row.after),
    ipHash: row.ip_hash,
  };
}

const selectColumns = `
  id, at, actor, action, object_type, object_id, detail, before, after, ip_hash
`;

export async function queryAuditPage(filters: AuditFilters): Promise<AuditPage> {
  const db = await getDatabase();
  const where = buildWhere(filters);
  const [rows, totals] = await Promise.all([
    db.query<AuditRow>(
      `SELECT ${selectColumns} FROM audit_log ${where.clause}
       ORDER BY at DESC, id DESC
       LIMIT $${where.params.length + 1} OFFSET $${where.params.length + 2}`,
      [...where.params, filters.limit, filters.offset],
    ),
    db.query<{total: number}>(
      `SELECT count(*)::int AS total FROM audit_log ${where.clause}`,
      where.params,
    ),
  ]);

  return {
    items: rows.map(presentAuditRow),
    total: totals[0]?.total ?? 0,
    limit: filters.limit,
    offset: filters.offset,
  };
}

export async function queryAuditExport(filters: AuditFilters): Promise<AuditItem[]> {
  const db = await getDatabase();
  const where = buildWhere(filters);
  const rows = await db.query<AuditRow>(
    `SELECT ${selectColumns} FROM audit_log ${where.clause}
     ORDER BY at DESC, id DESC
     LIMIT $${where.params.length + 1}`,
    [...where.params, auditCsvRowCap],
  );
  return rows.map(presentAuditRow);
}

// RFC 4180: quote fields containing a quote, comma, CR or LF and double the
// embedded quotes. Values that are not strings are serialised as JSON.
export function csvCell(value: unknown): string {
  let text: string;
  if (value === null || value === undefined) text = '';
  else if (typeof value === 'string') text = value;
  else text = JSON.stringify(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

const csvHeader = [
  'id', 'at', 'actor', 'action', 'object_type', 'object_id', 'before', 'after', 'ip_hash', 'detail',
];

export function auditCsv(items: AuditItem[]): string {
  const lines = [csvHeader.join(',')];
  for (const item of items) {
    lines.push([
      item.id,
      item.at,
      item.actor,
      item.action,
      item.objectType,
      item.objectId,
      item.before,
      item.after,
      item.ipHash,
      item.detail,
    ].map(csvCell).join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}
