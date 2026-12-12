import {afterAll, beforeAll, describe, expect, test} from 'bun:test';
import {normalizeForQuote, reviewAction} from '../admin-review-api';
import type {Database} from '../db';
import {openTestDatabase} from '../test-helpers';

const actor = {id: 'admin-test', name: 'Test', email: 'test-admin@example.test'};

describe('normalizeForQuote', () => {
  test('ignores case, whitespace, quote style, dashes and soft hyphens', () => {
    expect(normalizeForQuote('  Termenul   „de”\ncomunicare ')).toBe('termenul "de" comunicare');
    expect(normalizeForQuote('45 – 60 de zile')).toBe(normalizeForQuote('45 - 60 de zile'));
    expect(normalizeForQuote('rapor­tează')).toBe('raportează');
    expect(normalizeForQuote('L’audit')).toBe(normalizeForQuote("L'audit"));
  });

  test('keeps different words different', () => {
    expect(normalizeForQuote('exclusiv la YouTube')).not.toBe(normalizeForQuote('exclusiv la Spotify'));
  });

  test('matches composed and decomposed Romanian diacritics', () => {
    expect(normalizeForQuote('ș'.normalize('NFD'))).toBe(normalizeForQuote('ș'));
  });
});

describe('citation verification and the audit log', () => {
  let db: Database;
  let cleanup: () => Promise<void>;

  beforeAll(async () => {
    ({db, cleanup} = await openTestDatabase());
    await db.exec(`
      INSERT INTO agenda_item (id, assembly_id, order_index, title, source_document_id, summary_short, summary_long, citations, status)
      VALUES
        ('c-wrong-page', 'upfr-aga-2026', 4, 'Citat de pe altă pagină', 'upfr-policy-2026', 's', 'l',
          '[{"page": 11, "quote": "Rapoartele sunt supuse auditului."}]'::jsonb, 'needs_review'),
        ('c-one-bad', 'upfr-aga-2026', 5, 'Un citat bun, unul fals', 'upfr-policy-2026', 's', 'l',
          '[{"page": 12, "quote": "Rapoartele sunt supuse auditului."}, {"page": 12, "quote": "Raportul se depune oricând."}]'::jsonb, 'needs_review'),
        ('c-no-doc', 'upfr-aga-2026', 6, 'Fără document sursă', NULL, 's', 'l',
          '[{"page": 12, "quote": "Rapoartele sunt supuse auditului."}]'::jsonb, 'needs_review'),
        ('c-good', 'upfr-aga-2026', 7, 'Citat valid', 'upfr-policy-2026', 's', 'l',
          '[{"page": 12, "quote": "Rapoartele sunt supuse auditului."}]'::jsonb, 'needs_review');
    `);
  }, 60_000);
  afterAll(async () => {
    await cleanup();
  });

  const act = (id: string, action: string) =>
    reviewAction(new Request('http://test.local/api/admin/review', {
      method: 'POST',
      body: JSON.stringify({id, action}),
    }), actor);

  async function status(id: string) {
    const rows = await db.query<{status: string}>('SELECT status FROM agenda_item WHERE id = $1', [id]);
    return rows[0]?.status;
  }

  test('a real quote on the wrong page does not verify', async () => {
    const response = await act('c-wrong-page', 'approve');
    expect(response.status).toBe(409);
    expect(await status('c-wrong-page')).toBe('needs_review');
  });

  test('one failing citation blocks the whole summary', async () => {
    const response = await act('c-one-bad', 'approve');
    expect(response.status).toBe(409);
    expect((await response.json() as {message: string}).message).toContain('1 citat');
  });

  test('a summary whose source document is missing cannot be approved', async () => {
    expect((await act('c-no-doc', 'approve')).status).toBe(409);
  });

  test('blocked approvals are written to the audit log with the reason', async () => {
    const rows = await db.query<{detail: {reason: string; failingPages: number[]}}>(`
      SELECT detail FROM audit_log WHERE action = 'summary.approve_blocked' AND object_id = 'c-one-bad'
    `);
    expect(rows).toHaveLength(1);
    expect(rows[0].detail.reason).toContain('verbatim');
    expect(rows[0].detail.failingPages).toEqual([12]);
  });

  test('a verified summary is approved and the actor is recorded', async () => {
    const response = await act('c-good', 'approve');
    expect(response.status).toBe(200);
    expect(await status('c-good')).toBe('approved');
    const rows = await db.query<{actor: string}>(`
      SELECT actor FROM audit_log WHERE action = 'summary.approve' AND object_id = 'c-good'
    `);
    expect(rows.map(row => row.actor)).toEqual([actor.email]);
  });
});
