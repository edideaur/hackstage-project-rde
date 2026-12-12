import {afterAll, beforeAll, beforeEach, describe, expect, test} from 'bun:test';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

Bun.env.PGLITE_DATA_DIR = mkdtempSync(join(tmpdir(), 'quorum-audit-'));

import {createAdminRoutes} from './admin-api';
import {auditCsv, csvCell} from './audit-api';
import {hashIp, logAudit} from './audit';
import {closeDatabase, ensureDatabase, getDatabase, type Database} from './db';

type AdminAuth = Parameters<typeof createAdminRoutes>[0];

const adminAuth = {
  api: {
    getSession: async () => ({user: {id: 'admin-1', name: 'Admin', email: 'admin@quorum.test'}}),
  },
} as unknown as AdminAuth;

const anonymousAuth = {
  api: {getSession: async () => null},
} as unknown as AdminAuth;

const adminRoutes = createAdminRoutes(adminAuth);
const anonymousRoutes = createAdminRoutes(anonymousAuth);

let db: Database;

function auditRequest(query = '', base = '/api/admin/audit') {
  return new Request(`http://localhost${base}${query ? `?${query}` : ''}`, {
    headers: {cookie: 'quorum.session=test'},
  });
}

async function readJson(response: Response) {
  return await response.json() as Record<string, unknown>;
}

async function seedSummaryRows() {
  await logAudit({
    actor: 'ana@quorum.test',
    action: 'summary.approve',
    objectType: 'agenda_item',
    objectId: 'item-1',
    before: {status: 'draft', summaryShort: 'înainte'},
    after: {status: 'approved', summaryShort: 'după'},
  });
  await logAudit({
    actor: 'bogdan@quorum.test',
    action: 'admin.signin',
    objectType: 'admin_session',
    objectId: 'bogdan@quorum.test',
    ipHash: hashIp('192.0.2.10'),
    detail: {status: 200},
  });
  await logAudit({
    actor: 'ana@quorum.test',
    action: 'summary.edit',
    objectType: 'agenda_item',
    objectId: 'item-2',
  });
}

beforeAll(async () => {
  db = await ensureDatabase();
});

beforeEach(async () => {
  // Throwaway PGlite directory only. Production audit rows are append-only and
  // no application route deletes them.
  await db.query('DELETE FROM audit_log');
});

afterAll(async () => {
  await closeDatabase();
});

describe('audit filters', () => {
  test('filters by actor, object type and object id', async () => {
    await seedSummaryRows();

    const byActor = await readJson(await adminRoutes['/api/admin/audit'].GET(auditRequest('actor=ana')));
    expect(byActor.total).toBe(2);
    expect((byActor.items as Array<{actor: string}>).every(item => item.actor === 'ana@quorum.test')).toBe(true);

    const byType = await readJson(await adminRoutes['/api/admin/audit'].GET(auditRequest('objectType=admin_session')));
    expect(byType.total).toBe(1);

    const byObject = await readJson(await adminRoutes['/api/admin/audit'].GET(
      auditRequest('actor=ana&objectType=agenda_item&objectId=item-1'),
    ));
    expect(byObject.total).toBe(1);
    expect((byObject.items as Array<{objectId: string}>)[0]?.objectId).toBe('item-1');
  });

  test('returns before and after snapshots', async () => {
    await seedSummaryRows();
    const payload = await readJson(await adminRoutes['/api/admin/audit'].GET(auditRequest('objectId=item-1')));
    const item = (payload.items as Array<{before: unknown; after: unknown}>)[0];
    expect(item?.before).toEqual({status: 'draft', summaryShort: 'înainte'});
    expect(item?.after).toEqual({status: 'approved', summaryShort: 'după'});
  });

  test('filters by date range and keeps the whole end day', async () => {
    await db.query(
      `INSERT INTO audit_log (id, actor, action, object_type, object_id, at)
       VALUES ('old-1', 'old@quorum.test', 'summary.edit', 'agenda_item', 'item-old', '2020-03-04T12:00:00Z')`,
    );
    await seedSummaryRows();

    const inRange = await readJson(await adminRoutes['/api/admin/audit'].GET(
      auditRequest('from=2020-01-01&to=2020-03-04'),
    ));
    expect(inRange.total).toBe(1);
    expect((inRange.items as Array<{objectId: string}>)[0]?.objectId).toBe('item-old');

    const outside = await readJson(await adminRoutes['/api/admin/audit'].GET(auditRequest('from=2030-01-01')));
    expect(outside.total).toBe(0);
  });

  test('rejects an invalid date with 400 instead of 500', async () => {
    const response = await adminRoutes['/api/admin/audit'].GET(auditRequest('from=2026-13-45'));
    expect(response.status).toBe(400);
    expect((await readJson(response)).message).toBe('Data de început nu este validă.');

    const reversed = await adminRoutes['/api/admin/audit'].GET(auditRequest('from=2026-12-12&to=2026-01-01'));
    expect(reversed.status).toBe(400);
  });

  test('clamps the limit and the offset', async () => {
    await seedSummaryRows();

    const tooBig = await readJson(await adminRoutes['/api/admin/audit'].GET(auditRequest('limit=10000')));
    expect(tooBig.limit).toBe(200);

    const invalid = await readJson(await adminRoutes['/api/admin/audit'].GET(auditRequest('limit=abc')));
    expect(invalid.limit).toBe(50);

    const zero = await readJson(await adminRoutes['/api/admin/audit'].GET(auditRequest('limit=0&offset=-3')));
    expect(zero.limit).toBe(1);
    expect(zero.offset).toBe(0);
  });
});

describe('CSV export', () => {
  test('escapes quotes, commas and newlines per RFC 4180', () => {
    expect(csvCell('simplu')).toBe('simplu');
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('a"b')).toBe('"a""b"');
    expect(csvCell('a\nb')).toBe('"a\nb"');
    expect(csvCell('a\rb')).toBe('"a\rb"');
    expect(csvCell(null)).toBe('');
    expect(csvCell({a: 1})).toBe('"{""a"":1}"');
  });

  test('downloads an escaped CSV with the audit filename', async () => {
    await logAudit({
      actor: 'Popescu, "Ana"\nsecund',
      action: 'summary.edit',
      objectType: 'agenda_item',
      objectId: 'item,csv',
      before: {note: 'o "citat", virgulă'},
      after: null,
    });

    const adminResponse = await adminRoutes['/api/admin/audit.csv'].GET(auditRequest());
    expect(adminResponse.status).toBe(200);
    expect(adminResponse.headers.get('content-type')).toContain('text/csv');
    expect(adminResponse.headers.get('content-disposition')).toMatch(
      /^attachment; filename="quorum-audit-\d{4}-\d{2}-\d{2}\.csv"$/,
    );
    expect(adminResponse.headers.get('cache-control')).toBe('no-store');

    const text = await adminResponse.text();
    expect(text.startsWith('id,at,actor,action,object_type,object_id,before,after,ip_hash,detail')).toBe(true);
    expect(text).toContain('"Popescu, ""Ana""\nsecund"');
    expect(text).toContain('"item,csv"');
    expect(text).toContain('"{""note"":""o \\""citat\\"", virgulă""}"');
  });

  test('builds a full CSV from audit items', () => {
    const csv = auditCsv([{
      id: 'row-1',
      at: '2026-12-12T08:00:00.000Z',
      actor: 'ana@quorum.test',
      action: 'summary.approve',
      objectType: 'agenda_item',
      objectId: 'item-1',
      detail: {},
      before: {status: 'draft'},
      after: {status: 'approved'},
      ipHash: null,
    }]);
    expect(csv).toContain('row-1,2026-12-12T08:00:00.000Z,ana@quorum.test');
    expect(csv.endsWith('\r\n')).toBe(true);
  });
});

describe('admin guard', () => {
  test('returns 403 for a non-admin and records the failed attempt', async () => {
    const response = await anonymousRoutes['/api/admin/audit'].GET(auditRequest('actor=ana'));
    expect(response.status).toBe(403);

    const csvResponse = await anonymousRoutes['/api/admin/audit.csv'].GET(auditRequest());
    expect(csvResponse.status).toBe(403);

    const db = await getDatabase();
    const rows = await db.query<{actor: string; action: string; object_id: string}>(
      `SELECT actor, action, object_id FROM audit_log WHERE action = 'admin.access_denied' ORDER BY at`,
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]?.actor).toBe('anonim');
    expect(rows[0]?.object_id).toBe('/api/admin/audit');
  });
});

describe('IP hashing', () => {
  test('hashes the address and never keeps the raw value', () => {
    const digest = hashIp('192.0.2.10');
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(digest).not.toContain('192.0.2.10');
    expect(hashIp('192.0.2.10')).toBe(digest);
    expect(hashIp('192.0.2.11')).not.toBe(digest);
    expect(hashIp(null)).toBeNull();
  });
});
