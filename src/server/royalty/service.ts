import {randomUUID} from 'node:crypto';
import {totals, type Assumption, type Comparison, type Connection, type ImportSummary, type Issue,
  type MoneyData, type StatementSource, type Usage, type Work, type Workspace, type WorkspaceKind} from '../../shared/royalty';
import type {Database, QuerySession} from '../db';
import {inWorkspaceSession, royaltyAudit} from './db';
import {demoAsOf, demoAssumptions, demoConnection, demoUsage} from './demo';
import {computeRoyalties} from './engine';
import type {readImport} from './imports';

export class RoyaltyError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export async function listWorkspaces(tx: QuerySession, memberId: string) {
  return tx.query<Workspace>(`
    SELECT w.id, w.name, w.kind, m.role FROM public.workspace w
    JOIN public.workspace_member m ON m.workspace_id = w.id AND m.member_id = $1
    ORDER BY (w.kind = 'artist_self') DESC, w.name, w.id
  `, [memberId]);
}

export async function createWorkspace(tx: QuerySession, name: string, kind: WorkspaceKind) {
  const [created] = await tx.query<{id: string}>('SELECT royalty.create_workspace($1,$2,$3) AS id', [randomUUID(), name, kind]);
  return created.id;
}

export async function getWorkspace(tx: QuerySession, id: string, owner = false) {
  const [workspace] = await tx.query<Workspace>(`
    SELECT id, name, kind, royalty.workspace_role(id) AS role FROM public.workspace WHERE id = $1
  `, [id]);
  if (!workspace) throw new RoyaltyError(404, 'Spațiul de lucru nu există.');
  if (owner && workspace.role !== 'owner') throw new RoyaltyError(403, 'Doar proprietarul poate face această modificare.');
  return workspace;
}

const connectionFor = async (tx: QuerySession, id: string) =>
  (await tx.query<Connection>('SELECT account, kind, capabilities, synthetic FROM royalty.yt_connection WHERE workspace_id = $1', [id]))[0] ?? null;

const worksFor = (tx: QuerySession, id: string) => tx.query<Work>(`
  SELECT id, title, iswc, society_id AS "societyId", share::float8 FROM royalty.work WHERE workspace_id = $1 ORDER BY title,id
`, [id]);

const assumptionsFor = (tx: QuerySession, id: string) => tx.query<Assumption>(`
  SELECT country, rate_bani_per_thousand::float8 AS rate, commission::float8, lag_months AS "lagMonths", source, confidence
  FROM royalty.country_assumption WHERE workspace_id = $1 ORDER BY country
`, [id]);

const statementsFor = (tx: QuerySession, id: string) => tx.query<StatementSource>(`
  SELECT s.row_number AS row, s.work_ref AS "workRef", s.title, s.iswc, s.society_id AS "societyId",
    s.country, s.period, s.paid_bani::float8 AS "paidBani", s.reported_share::float8 AS "reportedShare",
    i.name AS file, i.id AS "importId", s.source_quote AS "sourceQuote"
  FROM royalty.statement_line s JOIN royalty.import_file i ON (i.workspace_id,i.id) = (s.workspace_id,s.import_id)
  WHERE s.workspace_id = $1 AND i.status = 'confirmed'
  ORDER BY period, country, i.name, i.id, row_number
`, [id]);

export async function dashboard(tx: QuerySession, workspace: Workspace): Promise<Omit<MoneyData, 'fixes'>> {
  const {id} = workspace;
  const works = await worksFor(tx, id);
  const [{comparisons}] = await tx.query<{comparisons: Comparison[]}>(`
    SELECT coalesce(jsonb_agg(detail ORDER BY period,country,work_id), '[]'::jsonb) AS comparisons
    FROM royalty.expectation WHERE workspace_id = $1
  `, [id]);
  const issues = await tx.query<Issue>(`
    SELECT id, type, work_id AS "workId", society_id AS "societyId", country, period, at_stake_bani::float8 AS "atStakeBani", evidence
    FROM royalty.issue WHERE workspace_id = $1 ORDER BY at_stake_bani DESC NULLS LAST, id
  `, [id]);
  const imports = await tx.query<ImportSummary>(`
    SELECT id, name, kind, status, synthetic, review FROM royalty.import_file WHERE workspace_id = $1 ORDER BY uploaded_at DESC,id
  `, [id]);
  const usage = await usageFor(tx, id);
  return {
    workspace, works, comparisons, issues, imports, assumptions: await assumptionsFor(tx, id),
    connection: await connectionFor(tx, id), statements: await statementsFor(tx, id),
    sharedWorks: workspace.kind === 'artist_self' ? await tx.query(`
      SELECT share_id AS id, work_id AS "workId", title, workspace_name AS "workspaceName",
        expected_bani AS "expectedBani", received_bani AS "receivedBani" FROM royalty.shared_works()
    `) : [],
    usage,
  };
}

const usageFor = (tx: QuerySession, id: string) => tx.query<Usage>(`
  SELECT id, work_ref AS "workRef", month::text, country, views::float8, label_bani::float8 AS "labelBani",
    covered, conflict, ugc_views::float8 AS "ugcViews"
  FROM royalty.yt_usage_month WHERE workspace_id = $1 ORDER BY month,country,id
`, [id]);

async function recompute(tx: QuerySession, workspace: Workspace) {
  const {id} = workspace;
  const statements = await statementsFor(tx, id);
  if (workspace.kind === 'artist_self') {
    await tx.query('DELETE FROM royalty.work WHERE workspace_id = $1', [id]);
    const candidates = new Map<string, Work>();
    const ambiguous = new Set<string>();
    for (const line of statements) {
      if (!line.title && !line.workRef && !line.iswc) continue;
      const workId = line.workRef ?? line.iswc;
      if (!workId) continue;
      const known = candidates.get(workId);
      if (known && (known.societyId !== line.societyId || known.iswc !== line.iswc)) {
        ambiguous.add(workId);
        continue;
      }
      candidates.set(workId, {id: workId, title: line.title ?? known?.title ?? workId,
        iswc: line.iswc, societyId: line.societyId, share: known && known.share !== line.reportedShare ? null : line.reportedShare});
    }
    await insertWorks(tx, id, null, [...candidates.values()].filter(work => !ambiguous.has(work.id)));
  }
  const connection = await connectionFor(tx, id);
  const {comparisons, issues} = computeRoyalties({
    works: await worksFor(tx, id), usage: await usageFor(tx, id), statements,
    assumptions: await assumptionsFor(tx, id), asOf: connection?.synthetic ? demoAsOf : new Date(),
  });
  await tx.query('DELETE FROM royalty.issue WHERE workspace_id = $1', [id]);
  await tx.query('DELETE FROM royalty.expectation WHERE workspace_id = $1', [id]);
  await tx.query(`
    INSERT INTO royalty.expectation (workspace_id,work_id,country,period,detail)
    SELECT $1,d->>'workId',d->>'country',d->>'period',d FROM jsonb_array_elements($2::jsonb) d
  `, [id, JSON.stringify(comparisons)]);
  await tx.query(`
    INSERT INTO royalty.issue (workspace_id,id,type,work_id,society_id,country,period,at_stake_bani,evidence)
    SELECT $1,id,type,"workId","societyId",country,period,"atStakeBani",evidence
    FROM jsonb_to_recordset($2::jsonb) AS i(
      id text,type text,"workId" text,"societyId" text,country text,period text,"atStakeBani" bigint,evidence jsonb)
  `, [id, JSON.stringify(issues)]);
}

async function insertWorks(tx: QuerySession, id: string, importId: string | null, works: Work[]) {
  await tx.query(`
    INSERT INTO royalty.work (workspace_id,id,title,iswc,society_id,share,import_id)
    SELECT $1,id,title,iswc,"societyId",share,$2
    FROM jsonb_to_recordset($3::jsonb) AS w(id text,title text,iswc text,"societyId" text,share numeric)
  `, [id, importId, JSON.stringify(works)]);
}

export async function saveReview(tx: QuerySession, workspace: Workspace, actor: string, kind: ImportSummary['kind'],
  name: string, parsed: Awaited<ReturnType<typeof readImport>>) {
  const {id} = workspace;
  const connection = await connectionFor(tx, id);
  if (connection?.synthetic && !parsed.synthetic) throw new RoyaltyError(409, 'În spațiul demo poți încărca doar fișiere sintetice.');
  const mixed = await tx.query('SELECT 1 FROM royalty.import_file WHERE workspace_id = $1 AND synthetic <> $2 LIMIT 1', [id, parsed.synthetic]);
  if (mixed.length) throw new RoyaltyError(409, 'Folosește spații de lucru separate pentru fișiere sintetice și reale.');
  const [existing] = await tx.query<{id: string}>(`
    SELECT id FROM royalty.import_file WHERE workspace_id = $1 AND kind = $2 AND checksum = $3
  `, [id, kind, parsed.checksum]);
  if (existing) return existing.id;
  const importId = randomUUID();
  await tx.query(`
    INSERT INTO royalty.import_file(workspace_id,id,name,kind,checksum,status,review,synthetic)
    VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8)
  `, [id, importId, name.slice(0, 160), kind, parsed.checksum, parsed.review.errors.length ? 'failed' : 'review',
    JSON.stringify(parsed.review), parsed.synthetic]);
  await royaltyAudit(tx, actor, 'import.upload', importId);
  return importId;
}

export async function changeImport(tx: QuerySession, workspace: Workspace, actor: string, importId: string, remove: boolean) {
  const {id} = workspace;
  const [entry] = await tx.query<ImportSummary>(`
    SELECT id,name,kind,status,synthetic,review FROM royalty.import_file WHERE workspace_id = $1 AND id = $2
  `, [id, importId]);
  if (!entry) throw new RoyaltyError(404, 'Fișierul nu există.');
  if (entry.kind === 'repertoire' && workspace.role !== 'owner') {
    throw new RoyaltyError(403, 'Doar proprietarul poate modifica repertoriul.');
  }
  if (remove) {
    await tx.query('DELETE FROM royalty.work WHERE workspace_id = $1 AND import_id = $2', [id, importId]);
    await tx.query('DELETE FROM royalty.import_file WHERE workspace_id = $1 AND id = $2', [id, importId]);
  } else {
    if (entry.status === 'confirmed') return;
    if (entry.status !== 'review') throw new RoyaltyError(409, 'Fișierul nu a trecut verificarea.');
    if (entry.kind === 'repertoire') {
      const existing = await tx.query('SELECT 1 FROM royalty.work WHERE workspace_id = $1 LIMIT 1', [id]);
      if (existing.length) throw new RoyaltyError(409, 'Șterge repertoriul anterior înainte de a confirma unul nou.');
      await insertWorks(tx, id, importId, entry.review.works);
    } else {
      await tx.query(`
        INSERT INTO royalty.statement_line(workspace_id,import_id,row_number,work_ref,title,iswc,society_id,country,period,
          paid_bani,reported_share,source_quote)
        SELECT $1,$2,row,"workRef",title,iswc,"societyId",country,period,"paidBani","reportedShare","sourceQuote"
        FROM jsonb_to_recordset($3::jsonb) AS s(row int,"workRef" text,title text,iswc text,"societyId" text,country text,
          period text,"paidBani" bigint,"reportedShare" numeric,"sourceQuote" text)
      `, [id, importId, JSON.stringify(entry.review.lines)]);
    }
    await tx.query("UPDATE royalty.import_file SET status = 'confirmed' WHERE workspace_id = $1 AND id = $2", [id, importId]);
    await royaltyAudit(tx, actor, 'import.confirm', importId);
  }
  await recompute(tx, workspace);
}

export async function connectDemo(tx: QuerySession, workspace: Workspace, actor: string) {
  const {id, kind} = workspace;
  const realImports = await tx.query('SELECT 1 FROM royalty.import_file WHERE workspace_id = $1 AND NOT synthetic LIMIT 1', [id]);
  if (realImports.length) throw new RoyaltyError(409, 'Creează un spațiu separat pentru demonstrație.');
  const connection = demoConnection(kind);
  await tx.query(`
    INSERT INTO royalty.yt_connection (workspace_id, account, kind, capabilities, synthetic)
    VALUES ($1, $2, $3, $4::jsonb, true) ON CONFLICT (workspace_id) DO NOTHING
  `, [id, connection.account, connection.kind, JSON.stringify(connection.capabilities)]);
  const usage = kind === 'artist_self' ? demoUsage.slice(0, 2).map(row => ({...row, labelBani: null})) : demoUsage;
  await tx.query(`
    INSERT INTO royalty.yt_usage_month (workspace_id,id,work_ref,month,country,views,label_bani,covered,conflict,ugc_views)
    SELECT $1,id,"workRef",month,country,views,"labelBani",covered,conflict,"ugcViews"
    FROM jsonb_to_recordset($2::jsonb) AS u(id text,"workRef" text,month date,country text,views bigint,"labelBani" bigint,
      covered boolean,conflict boolean,"ugcViews" bigint) ON CONFLICT DO NOTHING
  `, [id, JSON.stringify(usage)]);
  await tx.query(`
    INSERT INTO royalty.country_assumption (workspace_id,country,rate_bani_per_thousand,commission,lag_months,source,confidence)
    SELECT $1,country,rate,commission,"lagMonths",source,confidence
    FROM jsonb_to_recordset($2::jsonb) AS a(country text,rate numeric,commission numeric,"lagMonths" int,source text,confidence text)
    ON CONFLICT DO NOTHING
  `, [id, JSON.stringify(demoAssumptions)]);
  await recompute(tx, workspace);
  await royaltyAudit(tx, actor, 'yt.connect', id);
}

export async function revokeConnection(tx: QuerySession, workspace: Workspace, actor: string) {
  const {id} = workspace;
  await tx.query('DELETE FROM royalty.yt_connection WHERE workspace_id = $1', [id]);
  await tx.query('DELETE FROM royalty.yt_usage_month WHERE workspace_id = $1', [id]);
  await tx.query('DELETE FROM royalty.country_assumption WHERE workspace_id = $1', [id]);
  await recompute(tx, workspace);
  await royaltyAudit(tx, actor, 'yt.revoke', id);
}

export async function summaryForMember(db: Database, memberId: string) {
  return inWorkspaceSession(db, memberId, async tx => {
    const personal = (await listWorkspaces(tx, memberId)).find(workspace => workspace.kind === 'artist_self');
    if (!personal) return null;
    const rows = await tx.query<{detail: Comparison}>('SELECT detail FROM royalty.expectation WHERE workspace_id = $1', [personal.id]);
    const statements = (await statementsFor(tx, personal.id)).filter(line => line.country !== 'RO');
    return {...totals(rows.map(row => row.detail)),
      receivedBani: statements.length ? statements.reduce((total, line) => total + line.paidBani, 0) : null};
  });
}
