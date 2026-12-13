import {PGlite} from '@electric-sql/pglite';
import schemaSql from './schema.sql' with {type: 'text'};
import demoOperatorSql from './demo/migrations/001-operator.sql' with {type: 'text'};
import royaltySql from './royalty/migrations/001-royalty.sql' with {type: 'text'};
import type {Database, DbRow} from './db';

/**
 * Ephemeral in-memory PGlite database for tests. It never opens the demo data
 * directory, and every caller closes it so no handle survives the test run.
 */
export async function createTestDatabase(): Promise<Database> {
  const pg = new PGlite();
  await pg.waitReady;
  await pg.exec(schemaSql);
  await pg.exec(royaltySql);
  await pg.exec(demoOperatorSql);
  return {
    driver: 'pglite',
    async query<T extends DbRow = DbRow>(text: string, params: unknown[] = []) {
      const result = await pg.query<T>(text, params as never[]);
      return result.rows;
    },
    async exec(text: string) {
      await pg.exec(text);
    },
    transaction: run => pg.transaction(tx => run({
      query: async (text, params = []) => (await tx.query(text, params as never[])).rows as never,
      exec: async text => { await tx.exec(text); },
    })),
    async close() {
      await pg.close();
    },
  };
}

/** A society, one assembly with approved items, plus member and proposal rows. */
export async function seedReportFixture(db: Database, options: {societyId?: string} = {}) {
  const societyId = options.societyId ?? 'upfr';
  await db.query(`
    INSERT INTO society (id, name, full_name, rights_type, collects, represents)
    VALUES ($1, 'UPFR', 'Uniunea Producătorilor de Fonograme', 'producers', 'Drepturi conexe', 'Producători')
    ON CONFLICT (id) DO NOTHING
  `, [societyId]);
  await db.query(`
    INSERT INTO assembly (id, society_id, title, date, place, status)
    VALUES ('asm-1', $1, 'Adunarea Generală de test', '2027-03-20T10:00:00+02:00', 'București', 'upcoming')
    ON CONFLICT (id) DO NOTHING
  `, [societyId]);
  for (const [index, id] of ['item-1', 'item-2', 'item-3'].entries()) {
    await db.query(`
      INSERT INTO agenda_item (
        id, assembly_id, order_index, title, summary_short, summary_long,
        citations, status, reviewed_by, reviewed_at
      ) VALUES ($1, 'asm-1', $2, $3, 'Rezumat', 'Rezumat lung', '[]'::jsonb, 'approved', 'Test', now())
      ON CONFLICT (id) DO NOTHING
    `, [id, index + 1, `Punct ${index + 1}`]);
  }
  await db.query(`
    INSERT INTO agenda_item (
      id, assembly_id, order_index, title, summary_short, summary_long, citations, status
    ) VALUES ('item-draft', 'asm-1', 9, 'Ciornă', 'Rezumat', 'Rezumat lung', '[]'::jsonb, 'draft')
    ON CONFLICT (id) DO NOTHING
  `);
  await db.query(`
    INSERT INTO proposal (id, society_id, title, summary, rationale, status)
    VALUES ('prop-1', $1, 'Propunere de test', 'Rezumat', 'Motiv', 'open')
    ON CONFLICT (id) DO NOTHING
  `, [societyId]);
}

export async function addMember(db: Database, id: string, name = `Membru ${id}`) {
  await db.query(`
    INSERT INTO member (id, name, language, consent_at)
    VALUES ($1, $2, 'ro', now())
    ON CONFLICT (id) DO NOTHING
  `, [id, name]);
}

export async function addView(db: Database, memberId: string, agendaItemId: string) {
  await db.query(`
    INSERT INTO agenda_view (member_id, agenda_item_id)
    VALUES ($1, $2)
    ON CONFLICT (member_id, agenda_item_id) DO NOTHING
  `, [memberId, agendaItemId]);
}

export async function addIntention(db: Database, memberId: string, agendaItemId: string) {
  await db.query(`
    INSERT INTO vote_intention (member_id, agenda_item_id, choice)
    VALUES ($1, $2, 'for')
    ON CONFLICT (member_id, agenda_item_id) DO NOTHING
  `, [memberId, agendaItemId]);
}

export async function addProxy(db: Database, id: string, memberId: string, assemblyId = 'asm-1') {
  await db.query(`
    INSERT INTO proxy_form (id, member_id, assembly_id, holder_name)
    VALUES ($1, $2, $3, 'Mandatar Test')
    ON CONFLICT (id) DO NOTHING
  `, [id, memberId, assemblyId]);
}

export async function addBacking(db: Database, memberId: string, proposalId = 'prop-1') {
  await db.query(`
    INSERT INTO backing (proposal_id, member_id, named)
    VALUES ($1, $2, false)
    ON CONFLICT (proposal_id, member_id) DO NOTHING
  `, [proposalId, memberId]);
}
