import {randomUUID} from 'node:crypto';
import {transact, type Database, type QuerySession} from '../db';

let restrictedPool: Bun.SQL | undefined;

export function royaltyAvailable(db: Database) {
  return db.driver === 'pglite' || Boolean(Bun.env.ROYALTY_DATABASE_URL?.trim());
}

export async function inWorkspaceSession<T>(
  db: Database,
  memberId: string,
  run: (session: QuerySession) => Promise<T>,
): Promise<T> {
  async function scoped(tx: QuerySession) {
    await tx.exec('SET LOCAL ROLE quorum_royalty');
    await tx.query(`SELECT set_config('app.member_id', $1, true)`, [memberId]);
    return run(tx);
  }
  if (db.driver === 'pglite') return transact(db, scoped);

  const url = Bun.env.ROYALTY_DATABASE_URL?.trim();
  if (!url) throw new Error('ROYALTY_DATABASE_URL is not configured');
  restrictedPool ??= new Bun.SQL(url);
  return await restrictedPool.begin(async connection => {
    const [access] = await connection.unsafe<{forbidden: boolean}[]>(`
      SELECT EXISTS (
        SELECT FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolcreaterole OR rolbypassrls)
        UNION ALL
        SELECT FROM unnest(ARRAY['public.vote_intention','public.proxy_form','public.backing']) AS tables(name)
        WHERE has_table_privilege(current_user, name, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      ) AS forbidden
    `);
    if (access.forbidden) throw new Error('Royalty login has excessive privileges');
    return scoped({
      query: (text, params = []) => connection.unsafe(text, params),
      exec: async text => { await connection.unsafe(text); },
    });
  });
}

export async function royaltyAudit(tx: QuerySession, actor: string, action: string, id: string) {
  await tx.query(`
    INSERT INTO public.audit_log(id, actor, action, object_type, object_id)
    VALUES ($1, $2, $3, 'royalty', $4)
  `, [randomUUID(), actor, action, id]);
}
