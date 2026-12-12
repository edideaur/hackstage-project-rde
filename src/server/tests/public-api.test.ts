import {afterAll, beforeAll, describe, expect, test} from 'bun:test';
import {startTestServer, type TestServer} from '../test-helpers';

let server: TestServer;
const anonymous = () => server.client.fresh();

beforeAll(async () => {
  server = await startTestServer();
}, 60_000);
afterAll(async () => {
  await server.stop();
});

describe('health and static shell', () => {
  test('GET /api/health reports the database driver', async () => {
    const response = await anonymous().get('/api/health');
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({status: 'ok', database: 'pglite'});
  });

  test('serves the app shell, PWA files and share metadata', async () => {
    const client = anonymous();
    expect((await client.get('/')).status).toBe(200);
    expect((await client.get('/manifest.webmanifest')).status).toBe(200);
    expect((await client.get('/sw.js')).status).toBe(200);
    const share = await client.get('/members/proposals/youtube-monitoring');
    expect(share.status).toBe(200);
    expect(share.text).toContain('og:title');
    expect(share.text).toContain('Adoptă monitorizarea independentă pe YouTube');
  });

  test('unknown paths are a plain 404 and never a stack trace', async () => {
    const response = await anonymous().get('/nu-exista');
    expect(response.status).toBe(404);
    expect(response.text).toBe('Not found');
  });
});

describe('societies', () => {
  test('GET /api/societies lists the three societies in order, anonymous', async () => {
    const response = await anonymous().get('/api/societies');
    expect(response.status).toBe(200);
    expect(response.body.societies.map((society: {id: string}) => society.id)).toEqual(['upfr', 'ucmr-ada', 'credidam']);
    expect(response.body.societies[0].membershipStatus).toBeNull();
  });
});

describe('assemblies', () => {
  test('GET /api/assemblies lists every labelled sample, the past one first', async () => {
    const response = await anonymous().get('/api/assemblies');
    expect(response.status).toBe(200);
    expect(response.body.assemblies).toHaveLength(4);
    expect(response.body.assemblies[0]).toMatchObject({
      id: 'upfr-aga-past-demo',
      status: 'past',
      agendaCount: 3,
      isSample: true,
    });
    expect(response.body.assemblies[0].title).toContain('demonstrativ');
    expect(response.body.assemblies.map((assembly: {id: string}) => assembly.id).sort()).toEqual([
      'credidam-aga-2026', 'ucmr-ada-aga-2026', 'upfr-aga-2026', 'upfr-aga-past-demo',
    ]);
    for (const id of ['upfr-aga-2026', 'ucmr-ada-aga-2026', 'credidam-aga-2026']) {
      expect(response.body.assemblies.find((assembly: {id: string}) => assembly.id === id)).toMatchObject({
        agendaCount: 3,
        isSample: true,
      });
    }
  });

  test('GET /api/assembly validates the id and returns 404 for unknown assemblies', async () => {
    expect((await anonymous().get('/api/assembly')).status).toBe(400);
    expect((await anonymous().get('/api/assembly?id=nu-exista')).status).toBe(404);
  });

  test('GET /api/assembly returns only approved items with citations and a source link', async () => {
    const response = await anonymous().get('/api/assembly?id=upfr-aga-2026');
    expect(response.status).toBe(200);
    expect(response.body.agenda).toHaveLength(3);
    const first = response.body.agenda[0];
    expect(first.citations[0].page).toBe(11);
    expect(first.sourceUrl).toContain('upfr.ro');
    expect(first.myChoice).toBeNull();
  });

  test('vote intention counts below the minimum are hidden for anonymous readers', async () => {
    const response = await anonymous().get('/api/assembly?id=upfr-aga-2026');
    const [singleSource, , privateCopy] = response.body.agenda;
    // Seed: 5 for, 3 against, 2 abstain on the first item.
    expect(singleSource.counts).toEqual({for: 5, against: 3, abstain: null, total: 10});
    // Seed: 6 for, 2 against, 3 abstain on the third item.
    expect(privateCopy.counts).toEqual({for: 6, against: null, abstain: 3, total: 11});
    // Nobody's identity is part of the public payload.
    expect(response.text).not.toContain('demo-member');
  });
});

describe('proposals', () => {
  test('GET /api/proposals lists the open proposal with a live backer count', async () => {
    const response = await anonymous().get('/api/proposals');
    expect(response.status).toBe(200);
    expect(response.body.proposals[0]).toMatchObject({id: 'youtube-monitoring', status: 'open', backers: 8, myBacking: null});
  });

  test('GET /api/proposal validates the id and returns 404 for unknown proposals', async () => {
    expect((await anonymous().get('/api/proposal')).status).toBe(400);
    expect((await anonymous().get('/api/proposal?id=nu-exista')).status).toBe(404);
  });

  test('GET /api/proposal returns the detail and never lists anonymous backers', async () => {
    const response = await anonymous().get('/api/proposal?id=youtube-monitoring');
    expect(response.status).toBe(200);
    expect(response.body.proposal).toMatchObject({id: 'youtube-monitoring', backers: 8, namedBackers: []});
    expect(response.body.proposal.myBacking).toBeNull();
    expect(response.text).not.toContain('demo-member');
  });
});

describe('gallery and sign-in boundary', () => {
  test('GET /api/gallery is public', async () => {
    const response = await anonymous().get('/api/gallery');
    expect(response.status).toBe(200);
    expect(Array.isArray(response.body)).toBe(true);
  });

  test('GET /api/workspace/gallery needs a signed-in operator', async () => {
    expect((await anonymous().get('/api/workspace/gallery')).status).toBe(401);
    const admin = anonymous();
    await admin.signInAsAdmin();
    expect((await admin.get('/api/workspace/gallery')).status).toBe(200);
  });

  test('GET /api/auth/get-session is null when signed out and set after sign-in', async () => {
    const client = anonymous();
    expect((await client.get('/api/auth/get-session')).body).toBeNull();
    await client.signInAsAdmin();
    const session = await client.get('/api/auth/get-session');
    expect(session.body.user.email).toBe('demo@everyday.gallery');
    expect(session.headers.get('cache-control')).toBe('no-store');
  });

  test('POST /api/auth/sign-in/email rejects a wrong password', async () => {
    const response = await anonymous().post('/api/auth/sign-in/email', {
      json: {email: 'demo@everyday.gallery', password: 'gresit-gresit'},
    });
    expect(response.status).toBe(401);
  });

  test('POST /api/auth/sign-out ends the session', async () => {
    const client = anonymous();
    await client.signInAsAdmin();
    expect((await client.post('/api/auth/sign-out', {json: {}})).status).toBe(200);
    expect((await client.get('/api/admin/session')).body).toEqual({isAdmin: false});
  });
});
