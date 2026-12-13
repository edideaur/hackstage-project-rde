import {afterAll, beforeAll, expect, test} from 'bun:test';
import {randomBytes, randomUUID} from 'node:crypto';
import {issueTypes, type MoneyData} from '../../shared/royalty';
import {proposalsForIssueType} from '../civic/royalty-links';
import type {Database} from '../db';
import {addMember, createTestDatabase} from '../test-db';
import {createRoyaltyRoutes} from './api';
import {inWorkspaceSession} from './db';
import {demoArtistStatement, demoRepertoire, demoStatement, seedRoyaltyCivicDemo} from './demo';
import {parseImport, readImport} from './imports';
import {mockRoot} from './youtube/client';
import {decryptRefreshToken, encryptRefreshToken} from './youtube/token';

let db: Database;
let routes: ReturnType<typeof createRoyaltyRoutes>;
const owner = `mem_${randomUUID()}`;
const artist = `mem_${randomUUID()}`;
const analyst = `mem_${randomUUID()}`;
const request = (path: string, method: string, member: string, body?: unknown) => new Request(`http://localhost${path}`, {
  method, headers: body instanceof FormData ? {'test-member': member}
    : {'test-member': member, ...(body ? {'Content-Type': 'application/json'} : {})},
  body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
});

beforeAll(async () => {
  db = await createTestDatabase();
  await addMember(db, owner);
  await addMember(db, artist);
  await addMember(db, analyst);
  await seedRoyaltyCivicDemo(db);
  routes = createRoyaltyRoutes({
    db, demo: true, development: false,
    memberFor: async req => req.headers.get('test-member') ? {id: req.headers.get('test-member')!} : null,
    fixesFor: types => proposalsForIssueType(db, types),
    societyName: async () => 'RoSong',
  });
});
afterAll(async () => db?.close());

test('royalty role has no civic table privileges and RLS filters unrelated workspaces', async () => {
  const [workspace] = await db.query<{id: string}>(`
    INSERT INTO public.workspace (id,name,kind,created_by) VALUES ($1,'Test','label',$2) RETURNING id
  `, [randomUUID(), owner]);
  await db.query('INSERT INTO public.workspace_member VALUES ($1,$2,$3)', [workspace.id, owner, 'owner']);
  await db.query("INSERT INTO royalty.work VALUES ($1,'PRIVATE','Private work',NULL,'rosong',0.5,NULL)", [workspace.id]);
  for (const table of ['vote_intention', 'proxy_form', 'backing']) {
    await expect(inWorkspaceSession(db, owner, tx => tx.query(`SELECT * FROM royalty.work CROSS JOIN public.${table}`)))
      .rejects.toMatchObject({code: '42501'});
  }
  await inWorkspaceSession(db, artist, async tx => {
    expect(await tx.query('SELECT * FROM royalty.work WHERE workspace_id = $1', [workspace.id])).toEqual([]);
    expect(await tx.query('SELECT * FROM public.workspace_member WHERE workspace_id = $1', [workspace.id])).toEqual([]);
  });
  await expect(inWorkspaceSession(db, artist, tx => tx.query(
    "INSERT INTO royalty.work VALUES ($1,'UNAUTHORIZED','Private work',NULL,'rosong',1,NULL)", [workspace.id],
  ))).rejects.toMatchObject({code: '42501'});
});

test('demo API reconciles CSV/PDF, diagnoses seven issue types, and scopes sharing to one work', async () => {
  const registry = routes['/api/royalty/workspaces'];
  expect((await registry.GET(request('/api/royalty/workspaces', 'GET', ''))).status).toBe(401);
  const created = await registry.POST(request('/api/royalty/workspaces', 'POST', owner, {name: 'Lumen Records', kind: 'label'}));
  expect(created.status).toBe(201);
  const {id: workspaceId} = await created.json();
  const personal = await registry.POST(request('/api/royalty/workspaces', 'POST', artist, {kind: 'artist_self'}));
  const {id: personalId} = await personal.json();
  const repeated = await registry.POST(request('/api/royalty/workspaces', 'POST', artist, {kind: 'artist_self'}));
  expect((await repeated.json()).id).toBe(personalId);
  const connection = routes['/api/royalty/connection'];
  expect((await connection.POST(request('/api/royalty/connection', 'POST', owner, {workspaceId}))).status).toBe(200);
  const imports = routes['/api/royalty/imports'];
  const fixture = routes['/api/royalty/demo-file'];
  const pdf = await fixture.GET(request('/api/royalty/demo-file?name=pdf', 'GET', owner));
  expect(pdf.headers.get('Content-Type')).toBe('application/pdf');
  const pdfFile = new File([await pdf.arrayBuffer()], 'demo.pdf', {type: 'application/pdf'});
  const parsedPdf = await readImport(pdfFile, 'statement');
  expect(parsedPdf.review.errors).toEqual([]);
  expect(parsedPdf.review.totalBani).toBe(1_295_500);
  expect(parsedPdf.synthetic).toBe(true);

  async function upload(actor: string, workspace: string, kind: string, file: File) {
    const form = new FormData();
    form.set('workspaceId', workspace);
    form.set('kind', kind);
    form.set('file', file);
    return imports.POST(request('/api/royalty/imports', 'POST', actor, form));
  }
  async function confirm(actor: string, workspace: string, kind: string, file: File) {
    const uploaded = await upload(actor, workspace, kind, file);
    expect(uploaded.status).toBe(201);
    const {id: importId} = await uploaded.json();
    expect((await imports.PATCH(request('/api/royalty/imports', 'PATCH', actor, {workspaceId: workspace, importId}))).status).toBe(200);
    return importId;
  }

  await confirm(owner, workspaceId, 'repertoire', new File([demoRepertoire], 'repertoire.csv'));
  const statementId = await confirm(owner, workspaceId, 'statement', pdfFile);
  const duplicate = await upload(owner, workspaceId, 'statement', new File([demoStatement], 'statement.csv'));
  expect((await duplicate.json()).id).toBe(statementId);
  const getDashboard = (member: string, workspace: string) => routes['/api/royalty/dashboard'].GET(
    request(`/api/royalty/dashboard?workspace=${workspace}`, 'GET', member),
  );
  const result = await getDashboard(owner, workspaceId);
  expect(result.status).toBe(200);
  expect(result.headers.get('Cache-Control')).toContain('no-store');
  const data = await result.json() as MoneyData;
  expect(new Set(data.issues.map(issue => issue.type))).toEqual(new Set(issueTypes));
  const issue = data.issues.find(issue => issue.type === 'missing_iswc')!;
  expect(issue).toMatchObject({workId: 'W02', country: 'IT', atStakeBani: 1_185_600});
  expect(data.comparisons.find(row => row.workId === 'W02')?.receivedBani).toBe(0);
  expect(data.issues.find(issue => issue.type === 'late_not_lost')?.atStakeBani).toBeNull();
  expect(data.fixes.unallocated_foreign?.rosong[0].proposalId).toBe('rosong-foreign-statements');
  expect(await getDashboard(artist, workspaceId).then(response => response.status)).toBe(404);
  const draft = await routes['/api/royalty/claim-draft'].POST(request('/api/royalty/claim-draft', 'POST', owner, {workspaceId, issueId: issue.id}));
  expect((await draft.json()).draft).toContain('11856,00 lei');

  const access = routes['/api/royalty/access'];
  expect((await access.POST(request('/api/royalty/access', 'POST', owner,
    {workspaceId, action: 'invite', memberId: analyst}))).status).toBe(200);
  expect(await getDashboard(analyst, workspaceId).then(response => response.status)).toBe(200);
  expect((await connection.DELETE(request('/api/royalty/connection', 'DELETE', analyst, {workspaceId}))).status).toBe(403);
  expect((await access.POST(request('/api/royalty/access', 'POST', owner,
    {workspaceId, action: 'share', memberId: artist, workId: 'W02'}))).status).toBe(200);
  const shared = await (await getDashboard(artist, personalId)).json() as MoneyData;
  expect(shared.sharedWorks).toHaveLength(1);
  expect(shared.sharedWorks[0]).toMatchObject({workId: 'W02', expectedBani: 1_185_600, receivedBani: 0});
  expect(shared.issues).toEqual([]);
  expect(shared.statements).toEqual([]);
  expect((await access.POST(request('/api/royalty/access', 'POST', owner,
    {workspaceId, action: 'revoke', memberId: artist, workId: 'W02'}))).status).toBe(200);
  expect((await (await getDashboard(artist, personalId)).json()).sharedWorks).toEqual([]);

  expect((await connection.POST(request('/api/royalty/connection', 'POST', artist, {workspaceId: personalId}))).status).toBe(200);
  const before = await (await getDashboard(artist, personalId)).json() as MoneyData;
  expect(before.usage).toHaveLength(6);
  expect(before.usage.every(row => row.labelBani === null)).toBe(true);
  expect(before.comparisons).toHaveLength(0);
  await confirm(artist, personalId, 'statement', new File([demoArtistStatement], 'nova.csv'));
  const after = await (await getDashboard(artist, personalId)).json() as MoneyData;
  expect(after.comparisons.find(row => row.workId === 'W02')?.expectedBani).toBe(592_800);
  const summary = await routes['/api/royalty/member-summary'].GET(request('/api/royalty/member-summary', 'GET', artist));
  expect((await summary.json()).summary.receivedBani).toBe(236_875);
  expect((await imports.DELETE(request('/api/royalty/imports', 'DELETE', owner, {workspaceId, importId: statementId}))).status).toBe(200);
  const removed = await (await getDashboard(owner, workspaceId)).json() as MoneyData;
  expect(removed.statements).toEqual([]);
  expect(removed.comparisons.find(row => row.workId === 'W02')?.receivedBani).toBeNull();
  expect((await routes['/api/royalty/mock-health'].GET()).status).toBe(404);
});

test('rejects unreconciled statements and does not model missing money as zero', () => {
  expect(parseImport(demoStatement.replace('12955.00', '12956.00'), 'statement').review.errors).not.toEqual([]);
  expect(parseImport(demoStatement.replace('W01,,', '"W01,,'), 'statement').review.errors).not.toEqual([]);
});

test('refresh-token envelopes are randomized, authenticated and bound to the workspace', () => {
  const key = randomBytes(32).toString('base64');
  const cipher = encryptRefreshToken('test-token', 'workspace-1', key);
  expect(cipher).not.toContain('test-token');
  expect(cipher).not.toBe(encryptRefreshToken('test-token', 'workspace-1', key));
  expect(decryptRefreshToken(cipher, 'workspace-1', key)).toBe('test-token');
  expect(() => decryptRefreshToken(cipher, 'workspace-2', key)).toThrow();
  expect(() => decryptRefreshToken(cipher, 'workspace-1', randomBytes(32).toString('base64'))).toThrow();
  expect(() => mockRoot({YT_ROOT_URL: 'https://accounts.google.com'})).toThrow();
  expect(mockRoot({}).origin).toBe('http://localhost:4010');
});
