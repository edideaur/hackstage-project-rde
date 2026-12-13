import {randomUUID} from 'node:crypto';
import type {DemoLaunch, DemoPersona} from '../shared/demo-personas';
import type {MoneyData, Workspace, WorkspaceKind} from '../shared/royalty';
import {transact, type Database} from './db';
import {seedDemoOperator} from './demo/operator';
import {startSessionWithDatabase} from './member-api';
import {inWorkspaceSession} from './royalty/db';
import {
  demoArtistStatement, demoAsOf, demoAssumptions, demoConnection,
  demoRepertoire, demoStatement, demoUsageFor, seedRoyaltyCivicDemo,
} from './royalty/demo';
import {computeRoyalties} from './royalty/engine';
import {parseImport, readImport} from './royalty/imports';
import {changeImport, connectDemo, createWorkspace, getWorkspace, saveReview} from './royalty/service';

const demoOwnerId = 'quorum_demo_analyst_workspace_owner';
const repertoireFile = 'SYNTHETIC_repertoire_lumen_publishing.csv';
const statementFile = 'SYNTHETIC_rosong_2025.csv';
const artistFile = 'SYNTHETIC_rosong_nova_lune.csv';
const roSongProposal = 'rosong-foreign-statements';

const people: Record<Exclude<DemoPersona, 'operator'>, {name: string; workspace: string; kind: WorkspaceKind}> = {
  member: {name: 'Mara Ionescu · demo', workspace: 'Personal', kind: 'artist_self'},
  artist: {name: 'Nova Lune · demo', workspace: 'Personal', kind: 'artist_self'},
  label: {name: 'Ioana Ionescu · demo', workspace: 'Lumen Records', kind: 'label'},
  publisher: {name: 'Sorin Pavel · demo', workspace: 'Lumen Publishing', kind: 'publisher'},
  analyst: {name: 'Daria Popescu · demo', workspace: 'Lumen Records', kind: 'label'},
  proposer: {name: 'Andrei Marin · demo', workspace: 'Personal', kind: 'artist_self'},
};

const textFile = (name: string, value: string) => new File([value], name, {type: 'text/csv'});
const catalogueImport = {name: repertoireFile, kind: 'repertoire', value: demoRepertoire} as const;
const labelImport = {name: statementFile, kind: 'statement', value: demoStatement} as const;
const artistImport = {name: artistFile, kind: 'statement', value: demoArtistStatement} as const;
const pendingImport = {
  name: 'SYNTHETIC_rosong_franta_2025-Q4.csv',
  kind: 'statement',
  value: [
    '# SYNTHETIC QUORUM DEMO',
    'work_id,title,iswc,society_id,country,period,paid_ron,share',
    'W06,,T0000000066,rosong,FR,2025-Q4,2150.00,1',
    'TOTAL,2150.00',
  ].join('\n'),
} as const;

export function sampleDashboard(): MoneyData {
  const workspace: Workspace = {id: 'public-demo', name: 'Lumen Records', kind: 'label', role: 'owner'};
  const works = parseImport(demoRepertoire, 'repertoire').review.works;
  const statements = parseImport(demoStatement, 'statement').review.lines.map(line => ({
    ...line, file: statementFile, importId: 'public-demo-statement',
  }));
  const usage = demoUsageFor(workspace.kind);
  return {
    workspace, works, statements, usage,
    ...computeRoyalties({works, usage, statements, assumptions: demoAssumptions, asOf: demoAsOf}),
    assumptions: demoAssumptions,
    imports: [],
    connection: demoConnection(workspace.kind),
    sharedWorks: [],
    fixes: {},
  };
}

export async function launchDemoPersona(db: Database, request: Request, persona: DemoPersona) {
  const profile = persona === 'operator' ? null : people[persona];
  if (profile) await seedRoyaltyCivicDemo(db);
  // An existing signed-in account is never modified when opening a demo.
  const headers = new Headers({'Content-Type': 'application/json'});
  const language = request.headers.get('Accept-Language');
  if (language) headers.set('Accept-Language', language);
  const onboarding = await startSessionWithDatabase(db, new Request(request.url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      name: profile?.name ?? 'Operator · demo', consent: true,
      societies: persona === 'operator' ? [] : persona === 'proposer' ? ['rosong'] : ['upfr', 'ucmr-ada', 'credidam'],
    }),
  }));
  if (!onboarding.ok) return onboarding;
  const {member: {id: memberId}} = await onboarding.json() as {member: {id: string}};
  const cookie = onboarding.headers.get('Set-Cookie');
  const launch = (body: DemoLaunch) => Response.json(body, {
    headers: {'Cache-Control': 'no-store', ...(cookie ? {'Set-Cookie': cookie} : {})},
  });

  try {
    if (!profile) {
      await seedDemoOperator(db, memberId);
      return launch({memberId, path: '/members/demo/operator'});
    }
    if (persona === 'proposer') {
      await transact(db, async tx => {
        await tx.query(`
          UPDATE membership SET status = 'verified', verified_at = now()
          WHERE member_id = $1 AND society_id = 'rosong'
        `, [memberId]);
        await tx.query(`INSERT INTO proposer_grant(member_id, granted_by) VALUES ($1,'synthetic-demo')`, [memberId]);
        await tx.query(`
          INSERT INTO proposal (id, society_id, title, summary, rationale, requested_action, status, proposer_id, is_sample, origin_issue_type)
          VALUES ($1, 'rosong', 'Un calendar public al repartizărilor externe',
            'Un calendar trimestrial ar arăta când sunt așteptate extrasele pe țări.',
            'Un termen vizibil ajută membrii să deosebească întârzierile de sumele neatribuite.',
            'Publicarea pe site a unui calendar trimestrial al repartizărilor externe.',
            'draft', $2, true, 'late_not_lost')
        `, [`prop_demo_${randomUUID()}`, memberId]);
        await tx.query('INSERT INTO backing(proposal_id, member_id, named) VALUES ($1,$2,false)', [roSongProposal, memberId]);
      });
    } else if (persona === 'analyst') {
      await db.query(`INSERT INTO member(id, name) VALUES ($1,'Lumen · demo') ON CONFLICT DO NOTHING`, [demoOwnerId]);
    }

    const owner = persona === 'analyst' ? demoOwnerId : memberId;
    const files = profile.kind === 'artist_self' ? [artistImport] : [catalogueImport, labelImport, pendingImport];
    const imports = await Promise.all(files.map(async file => ({
      ...file, parsed: await readImport(textFile(file.name, file.value), file.kind),
    })));
    const workspaceId = await inWorkspaceSession(db, owner, async tx => {
      const id = await createWorkspace(tx, profile.workspace, profile.kind);
      const workspace = await getWorkspace(tx, id, true);
      await connectDemo(tx, workspace, owner);
      for (const file of imports) {
        const importId = await saveReview(tx, workspace, owner, file.kind, file.name, file.parsed);
        if (file.name !== pendingImport.name) await changeImport(tx, workspace, owner, importId, false);
      }
      if (persona === 'analyst') {
        await tx.query(`INSERT INTO public.workspace_member(workspace_id, member_id, role) VALUES ($1,$2,'analyst')`, [id, memberId]);
      }
      return id;
    });

    return launch({
      memberId, workspaceId, path: persona === 'proposer' ? '/members/proposals/new' : '/members',
    });
  } catch (error) {
    await transact(db, async tx => {
      await tx.query("DELETE FROM proposal WHERE proposer_id = $1 AND society_id = 'rosong' AND is_sample AND status = 'draft'", [memberId]);
      await tx.query('DELETE FROM member WHERE id = $1', [memberId]);
    });
    throw error;
  }
}
