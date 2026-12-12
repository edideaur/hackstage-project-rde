import {afterAll, beforeAll, describe, expect, test} from 'bun:test';
import {mkdtempSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {closeDatabase, ensureDatabase, type Database} from './db';
import {emptyRetentionResult, retentionConfig, runRetentionSweep} from './retention';

const dataDir = mkdtempSync(join(tmpdir(), 'quorum-retention-'));
Bun.env.PGLITE_DATA_DIR = dataDir;

let db: Database;
const day = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(Date.now() - days * day).toISOString();
const ahead = (days: number) => new Date(Date.now() + days * day).toISOString();

async function member(id: string, name = id) {
  await db.query(
    `INSERT INTO member (id, name, consent_at, consent_version)
     VALUES ($1, $2, now(), 'retention-test')
     ON CONFLICT (id) DO NOTHING`,
    [id, name],
  );
}

async function assembly(id: string, date: string) {
  await db.query(
    `INSERT INTO assembly (id, society_id, title, date, place, status, is_sample)
     VALUES ($1, 'upfr', $1, $2, 'Test', 'past', false)
     ON CONFLICT (id) DO NOTHING`,
    [id, date],
  );
}

async function agendaItem(id: string, assemblyId: string, order: number) {
  await db.query(
    `INSERT INTO agenda_item (id, assembly_id, order_index, title, summary_short, summary_long, status)
     VALUES ($1, $2, $3, $1, 'Rezumat', 'Rezumat lung', 'draft')
     ON CONFLICT (id) DO NOTHING`,
    [id, assemblyId, order],
  );
}

async function exists(table: string, key: string, value: string) {
  const rows = await db.query<{total: number}>(
    `SELECT count(*)::int AS total FROM ${table} WHERE ${key} = $1`,
    [value],
  );
  return (rows[0]?.total ?? 0) > 0;
}

beforeAll(async () => {
  await rm(dataDir, {recursive: true, force: true});
  db = await ensureDatabase();
});

afterAll(async () => {
  await closeDatabase();
  await rm(dataDir, {recursive: true, force: true});
});

describe('retention sweep', () => {
  test('deletes only expired sessions and is safe to run twice', async () => {
    await member('ret-session-member');
    await db.query(`
      INSERT INTO member_session (token_hash, member_id, expires_at) VALUES
        ('ret-session-old', 'ret-session-member', $1),
        ('ret-session-fresh', 'ret-session-member', $2)
    `, [ago(1), ahead(10)]);

    const dryRun = await runRetentionSweep(db, new Date(), {dryRun: true});
    expect(dryRun.sessions).toBe(1);
    expect(await exists('member_session', 'token_hash', 'ret-session-old')).toBe(true);

    const first = await runRetentionSweep(db);
    expect(first.sessions).toBe(1);
    expect(await exists('member_session', 'token_hash', 'ret-session-old')).toBe(false);
    expect(await exists('member_session', 'token_hash', 'ret-session-fresh')).toBe(true);

    const second = await runRetentionSweep(db);
    expect(second.sessions).toBe(0);
  });

  test('keeps intentions and proxy records until the assembly date plus the grace period', async () => {
    await member('ret-assembly-member');
    await assembly('ret-assembly-old', ago(40));
    await assembly('ret-assembly-fresh', ahead(10));
    await agendaItem('ret-item-old', 'ret-assembly-old', 1);
    await agendaItem('ret-item-fresh', 'ret-assembly-fresh', 1);

    await db.query(`
      INSERT INTO vote_intention (member_id, agenda_item_id, choice) VALUES
        ('ret-assembly-member', 'ret-item-old', 'for'),
        ('ret-assembly-member', 'ret-item-fresh', 'against')
    `);
    await db.query(`
      INSERT INTO proxy_form (id, member_id, assembly_id, holder_name) VALUES
        ('ret-proxy-old', 'ret-assembly-member', 'ret-assembly-old', 'Mandatar Vechi'),
        ('ret-proxy-fresh', 'ret-assembly-member', 'ret-assembly-fresh', 'Mandatar Nou')
    `);

    const result = await runRetentionSweep(db);
    expect(result.intentions).toBe(1);
    expect(result.proxyForms).toBe(1);

    expect(await exists('vote_intention', 'agenda_item_id', 'ret-item-old')).toBe(false);
    expect(await exists('vote_intention', 'agenda_item_id', 'ret-item-fresh')).toBe(true);
    expect(await exists('proxy_form', 'id', 'ret-proxy-old')).toBe(false);
    expect(await exists('proxy_form', 'id', 'ret-proxy-fresh')).toBe(true);

    // Anonymous counts keep working and still count the fresh row.
    const counts = await db.query<{agenda_item_id: string; choice: string; total: number}>(
      `SELECT agenda_item_id, choice, total FROM agenda_intention_count
       WHERE agenda_item_id IN ('ret-item-old', 'ret-item-fresh')`,
    );
    expect(counts).toHaveLength(1);
    expect(counts[0]?.agenda_item_id).toBe('ret-item-fresh');
    expect(counts[0]?.total).toBe(1);

    const backingCount = await db.query<{total: number}>(
      `SELECT total FROM proposal_backing_count WHERE proposal_id = 'youtube-monitoring'`,
    );
    expect(backingCount[0]?.total ?? 0).toBeGreaterThan(0);
  });

  test('deletes old agenda views only', async () => {
    await member('ret-view-member');
    await agendaItem('ret-item-view-old', 'ret-assembly-old', 2);
    await agendaItem('ret-item-view-fresh', 'ret-assembly-fresh', 2);
    await db.query(`
      INSERT INTO agenda_view (member_id, agenda_item_id, viewed_at) VALUES
        ('ret-view-member', 'ret-item-view-old', $1),
        ('ret-view-member', 'ret-item-view-fresh', now())
    `, [ago(400)]);

    const result = await runRetentionSweep(db);
    expect(result.agendaViews).toBe(1);
    expect(await exists('agenda_view', 'agenda_item_id', 'ret-item-view-old')).toBe(false);
    expect(await exists('agenda_view', 'agenda_item_id', 'ret-item-view-fresh')).toBe(true);
  });

  test('deletes delivered, failed and skipped email rows but keeps queued and recent ones', async () => {
    await member('ret-email-member');
    await db.query(`
      INSERT INTO email_outbox (id, member_id, category, event_key, to_address, subject, status, created_at, sent_at) VALUES
        ('ret-mail-sent-old', 'ret-email-member', 'assembly_announced', 'k1', 'a@example.ro', 'S', 'sent', $1, $1),
        ('ret-mail-failed-old', 'ret-email-member', 'assembly_announced', 'k2', 'a@example.ro', 'S', 'failed', $1, NULL),
        ('ret-mail-skipped-old', 'ret-email-member', 'assembly_announced', 'k3', 'a@example.ro', 'S', 'skipped', $1, NULL),
        ('ret-mail-queued-old', 'ret-email-member', 'assembly_announced', 'k4', 'a@example.ro', 'S', 'queued', $1, NULL),
        ('ret-mail-sent-fresh', 'ret-email-member', 'assembly_announced', 'k5', 'a@example.ro', 'S', 'sent', now(), now()),
        ('ret-mail-sent-late', 'ret-email-member', 'assembly_announced', 'k6', 'a@example.ro', 'S', 'sent', $1, now())
    `, [ago(100)]);

    const result = await runRetentionSweep(db);
    expect(result.emailOutbox).toBe(3);
    for (const id of ['ret-mail-sent-old', 'ret-mail-failed-old', 'ret-mail-skipped-old']) {
      expect(await exists('email_outbox', 'id', id)).toBe(false);
    }
    for (const id of ['ret-mail-queued-old', 'ret-mail-sent-fresh', 'ret-mail-sent-late']) {
      expect(await exists('email_outbox', 'id', id)).toBe(true);
    }
  });

  test('drops stale push subscriptions and old question counters', async () => {
    await member('ret-device-member');
    await db.query(`
      INSERT INTO push_subscription (id, member_id, endpoint, p256dh, auth, last_seen_at) VALUES
        ('ret-push-old', 'ret-device-member', 'https://push.example/old', 'k', 'a', $1),
        ('ret-push-fresh', 'ret-device-member', 'https://push.example/fresh', 'k', 'a', now())
    `, [ago(200)]);
    await db.query(`
      INSERT INTO question_log (id, member_id, asked_at) VALUES
        ('ret-question-old', 'ret-device-member', $1),
        ('ret-question-fresh', 'ret-device-member', now())
    `, [ago(100)]);

    const result = await runRetentionSweep(db);
    expect(result.pushSubscriptions).toBe(1);
    expect(result.questionLogs).toBe(1);
    expect(await exists('push_subscription', 'id', 'ret-push-old')).toBe(false);
    expect(await exists('push_subscription', 'id', 'ret-push-fresh')).toBe(true);
    expect(await exists('question_log', 'id', 'ret-question-old')).toBe(false);
    expect(await exists('question_log', 'id', 'ret-question-fresh')).toBe(true);
  });

  test('anonymises old audit actors and IP hashes, not recent rows', async () => {
    await db.query(`
      INSERT INTO audit_log (id, actor, action, object_type, object_id, ip_hash, at) VALUES
        ('ret-audit-old-mail', 'admin@example.ro', 'admin.signin', 'admin_session', 'x', 'hash-old', $1),
        ('ret-audit-old-mail-2', 'admin2@example.ro', 'admin.signin', 'admin_session', 'y', NULL, $1),
        ('ret-audit-recent', 'admin3@example.ro', 'admin.signin', 'admin_session', 'z', 'hash-new', now()),
        ('ret-audit-system', 'system', 'membership.proof_deleted', 'membership', 'm', NULL, $1)
    `, [ago(800)]);

    const result = await runRetentionSweep(db);
    expect(result.auditActors).toBe(2);

    const rows = await db.query<{id: string; actor: string; ip_hash: string | null}>(
      `SELECT id, actor, ip_hash FROM audit_log
       WHERE id IN ('ret-audit-old-mail', 'ret-audit-old-mail-2', 'ret-audit-recent', 'ret-audit-system')`,
    );
    const byId = Object.fromEntries(rows.map(row => [row.id, row]));
    expect(byId['ret-audit-old-mail']?.actor).toBe('anonymised');
    expect(byId['ret-audit-old-mail']?.ip_hash).toBeNull();
    expect(byId['ret-audit-old-mail-2']?.actor).toBe('anonymised');
    expect(byId['ret-audit-recent']?.actor).toBe('admin3@example.ro');
    expect(byId['ret-audit-recent']?.ip_hash).toBe('hash-new');
    expect(byId['ret-audit-system']?.actor).toBe('system');

    const again = await runRetentionSweep(db);
    expect(again.auditActors).toBe(0);
  });

  test('is idempotent once every due row is handled', async () => {
    const result = await runRetentionSweep(db);
    expect(result).toEqual(emptyRetentionResult());
  });

  test('account deletion cascades every personal table added since EDI-44', async () => {
    await member('ret-cascade-member');
    await db.query(`INSERT INTO membership (member_id, society_id, status) VALUES ('ret-cascade-member', 'upfr', 'claimed')`);
    await db.query(`INSERT INTO vote_intention (member_id, agenda_item_id, choice) VALUES ('ret-cascade-member', 'ret-item-fresh', 'for')`);
    await db.query(`INSERT INTO backing (proposal_id, member_id, named) VALUES ('youtube-monitoring', 'ret-cascade-member', false)`);
    await db.query(`INSERT INTO proxy_form (id, member_id, assembly_id, holder_name) VALUES ('ret-cascade-proxy', 'ret-cascade-member', 'ret-assembly-fresh', 'Mandatar')`);
    await db.query(`INSERT INTO agenda_view (member_id, agenda_item_id) VALUES ('ret-cascade-member', 'ret-item-fresh')`);
    await db.query(`INSERT INTO question_log (id, member_id) VALUES ('ret-cascade-question', 'ret-cascade-member')`);
    await db.query(`INSERT INTO member_session (token_hash, member_id, expires_at) VALUES ('ret-cascade-session', 'ret-cascade-member', $1)`, [ahead(1)]);
    await db.query(`
      INSERT INTO membership_proof (id, member_id, society_id, storage_key, mime, size, sha256)
      VALUES ('ret-cascade-proof', 'ret-cascade-member', 'upfr', 'ret/key', 'application/pdf', 12, 'hash')
    `);
    await db.query(`INSERT INTO push_subscription (id, member_id, endpoint, p256dh, auth) VALUES ('ret-cascade-push', 'ret-cascade-member', 'https://push.example/cascade', 'k', 'a')`);
    await db.query(`INSERT INTO push_preference (member_id, type) VALUES ('ret-cascade-member', 'assembly_announced')`);
    await db.query(`INSERT INTO push_quiet_hours (member_id) VALUES ('ret-cascade-member')`);
    await db.query(`INSERT INTO email_preference (member_id, category) VALUES ('ret-cascade-member', 'assembly_announced')`);
    await db.query(`
      INSERT INTO email_outbox (id, member_id, category, event_key, to_address, subject, status)
      VALUES ('ret-cascade-mail', 'ret-cascade-member', 'assembly_announced', 'cascade', 'a@example.ro', 'S', 'queued')
    `);

    await db.query('DELETE FROM member WHERE id = $1', ['ret-cascade-member']);

    for (const [table, key] of [
      ['membership', 'member_id'],
      ['vote_intention', 'member_id'],
      ['backing', 'member_id'],
      ['proxy_form', 'member_id'],
      ['agenda_view', 'member_id'],
      ['question_log', 'member_id'],
      ['member_session', 'member_id'],
      ['membership_proof', 'member_id'],
      ['push_subscription', 'member_id'],
      ['push_preference', 'member_id'],
      ['push_quiet_hours', 'member_id'],
      ['email_preference', 'member_id'],
      ['email_outbox', 'member_id'],
    ]) {
      expect(await exists(table, key, 'ret-cascade-member')).toBe(false);
    }
  });

  test('exposes safe defaults for every period', () => {
    const config = retentionConfig();
    expect(config).toEqual({
      intentionGraceDays: 30,
      proxyGraceDays: 30,
      agendaViewDays: 365,
      emailDays: 90,
      pushDays: 180,
      questionDays: 90,
      auditAnonymiseDays: 720,
    });
  });
});
