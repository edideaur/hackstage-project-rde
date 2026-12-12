import {afterAll, beforeAll, describe, expect, test} from 'bun:test';
import {createHash} from 'node:crypto';
import {startTestServer, type ApiResponse, type TestClient, type TestServer} from '../test-helpers';

// Cross-member privacy audit for the member and public APIs.
//
// The fixture adds a few quiet agenda items and proposals so the audit can use
// counts of 1 or 2 without overlapping the seeded demo rows. Every member here
// is created through the real join endpoint, so their session cookies are real.

const assemblyId = 'upfr-aga-2026';
const quietItem = 'fx-privacy-quiet';
const thresholdItem = 'fx-privacy-threshold';
const deleteItem = 'fx-privacy-delete';
const quietProposal = 'fx-privacy-proposal';
const deleteProposal = 'fx-privacy-delete-proposal';
const namedProposal = 'fx-privacy-named-proposal';

const fixtureSql = `
  INSERT INTO agenda_item (
    id, assembly_id, order_index, title, summary_short, summary_long,
    citations, status, reviewed_by, reviewed_at
  ) VALUES
    ('${quietItem}', '${assemblyId}', 7, 'Punct privat liniștit', 'Scurt', 'Lung', '[]'::jsonb, 'approved', 'Audit', now()),
    ('${thresholdItem}', '${assemblyId}', 8, 'Punct pentru prag', 'Scurt', 'Lung', '[]'::jsonb, 'approved', 'Audit', now()),
    ('${deleteItem}', '${assemblyId}', 9, 'Punct pentru ștergere', 'Scurt', 'Lung', '[]'::jsonb, 'approved', 'Audit', now())
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO proposal (id, society_id, title, summary, rationale, status, is_sample)
  VALUES
    ('${quietProposal}', 'upfr', 'Propunere liniștită', 'Rezumat public', 'Motiv public', 'open', false),
    ('${deleteProposal}', 'upfr', 'Propunere pentru ștergere', 'Rezumat public', 'Motiv public', 'open', false),
    ('${namedProposal}', 'upfr', 'Propunere cu nume opt-in', 'Rezumat public', 'Motiv public', 'open', false)
  ON CONFLICT (id) DO NOTHING;
`;

type MemberSession = {member: {id: string; name: string}; memberships: Array<{societyId: string}>};
type MemberFixture = {client: TestClient; session: MemberSession; email: string | null};

let server: TestServer;
let alice: MemberFixture;
let bob: MemberFixture;
let aliceToken: string;
let bobToken: string;

const anonymous = () => server.client.fresh();

function ok(response: ApiResponse) {
  expect(response.status).toBe(200);
  return response;
}

async function expectFailed(response: ApiResponse, status: number) {
  expect(response.status).toBe(status);
  return response;
}

async function createMember(name: string, societies: string[], email: string | null = null): Promise<MemberFixture> {
  const client = server.client.fresh();
  const session = await client.joinAsMember(name, societies) as MemberSession;
  if (email) {
    ok(await client.put('/api/member/email-preferences', {
      json: {email, consent: true, categories: {assembly_announced: true}},
    }));
  }
  return {client, session, email};
}

function tokenOf(client: TestClient) {
  const match = /(?:^|;\s*)quorum_member=([^;]+)/.exec(client.cookieHeader());
  if (!match) throw new Error('missing member session cookie');
  return decodeURIComponent(match[1]!);
}

function sha256(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

function countsFor(response: ApiResponse, itemId: string) {
  const item = response.body.agenda.find((entry: {id: string}) => entry.id === itemId);
  if (!item) throw new Error(`missing agenda item ${itemId}`);
  return item.counts as {for: number | null; against: number | null; abstain: number | null; total: number | null};
}

function proposalFor(response: ApiResponse, proposalId: string) {
  const proposal = response.body.proposals.find((entry: {id: string}) => entry.id === proposalId);
  if (!proposal) throw new Error(`missing proposal ${proposalId}`);
  return proposal as {myBacking: boolean | null; backers: number};
}

function containsNone(text: string, values: Array<string | null | undefined>) {
  for (const value of values) {
    if (!value) continue;
    expect(text).not.toContain(value);
  }
}

beforeAll(async () => {
  server = await startTestServer({fixtureSql});
  alice = await createMember('Alice Privacy Audit', ['upfr'], 'alice.privacy@example.test');
  bob = await createMember('Bob Privacy Audit', ['credidam'], 'bob.privacy@example.test');
  aliceToken = tokenOf(alice.client);
  bobToken = tokenOf(bob.client);

  // Different intentions on the same agenda item: two responses, below the
  // suppression threshold, so the public payload must not expose either choice.
  ok(await alice.client.put('/api/member/intention', {json: {agendaItemId: quietItem, choice: 'for'}}));
  ok(await bob.client.put('/api/member/intention', {json: {agendaItemId: quietItem, choice: 'against'}}));

  // Different backings: Alice backs the quiet proposal anonymously, Bob backs
  // the demo proposal anonymously. Public named-backer lists must stay empty.
  ok(await alice.client.put('/api/member/backing', {json: {proposalId: quietProposal, named: false}}));
  ok(await bob.client.put('/api/member/backing', {json: {proposalId: 'youtube-monitoring', named: false}}));

  // Different proxy forms, including different holder names and instructions.
  ok(await alice.client.put('/api/member/proxy', {
    json: {assemblyId, holderName: 'Holder Alice', instructions: {[quietItem]: 'for'}},
  }));
  ok(await bob.client.put('/api/member/proxy', {
    json: {assemblyId, holderName: 'Holder Bob', instructions: {[quietItem]: 'against'}},
  }));
}, 60_000);

afterAll(async () => {
  await server.stop();
});

describe('member session isolation', () => {
  test('each session reads only its own profile and memberships', async () => {
    const aliceSession = ok(await alice.client.get('/api/member/session'));
    expect(aliceSession.body.member).toMatchObject({id: alice.session.member.id, name: 'Alice Privacy Audit'});
    expect(aliceSession.body.memberships.map((row: {societyId: string}) => row.societyId)).toEqual(['upfr']);
    containsNone(aliceSession.text, [bob.session.member.id, 'Bob Privacy Audit', 'bob.privacy@example.test']);

    const bobSession = ok(await bob.client.get('/api/member/session'));
    expect(bobSession.body.member).toMatchObject({id: bob.session.member.id, name: 'Bob Privacy Audit'});
    expect(bobSession.body.memberships.map((row: {societyId: string}) => row.societyId)).toEqual(['credidam']);
    containsNone(bobSession.text, [alice.session.member.id, 'Alice Privacy Audit', 'alice.privacy@example.test']);
  });

  test('each export contains its own intentions, backings and proxy only', async () => {
    const aliceExport = ok(await alice.client.get('/api/member/export'));
    expect(aliceExport.body.profile).toMatchObject({id: alice.session.member.id, name: 'Alice Privacy Audit'});
    expect(aliceExport.body.intentions).toEqual([
      expect.objectContaining({agendaItemId: quietItem, choice: 'for'}),
    ]);
    expect(aliceExport.body.backings).toEqual([
      expect.objectContaining({proposalId: quietProposal, named: false}),
    ]);
    expect(aliceExport.body.proxyForms).toEqual([
      expect.objectContaining({assemblyId, holderName: 'Holder Alice'}),
    ]);
    containsNone(aliceExport.text, [
      bob.session.member.id,
      'Bob Privacy Audit',
      'bob.privacy@example.test',
      'Holder Bob',
      'youtube-monitoring',
    ]);

    const bobExport = ok(await bob.client.get('/api/member/export'));
    expect(bobExport.body.profile).toMatchObject({id: bob.session.member.id, name: 'Bob Privacy Audit'});
    expect(bobExport.body.intentions).toEqual([
      expect.objectContaining({agendaItemId: quietItem, choice: 'against'}),
    ]);
    expect(bobExport.body.backings).toEqual([
      expect.objectContaining({proposalId: 'youtube-monitoring', named: false}),
    ]);
    expect(bobExport.body.proxyForms).toEqual([
      expect.objectContaining({assemblyId, holderName: 'Holder Bob'}),
    ]);
    containsNone(bobExport.text, [
      alice.session.member.id,
      'Alice Privacy Audit',
      'alice.privacy@example.test',
      'Holder Alice',
      quietProposal,
    ]);
  });

  test('email preferences and proxy forms stay per member', async () => {
    const aliceEmail = ok(await alice.client.get('/api/member/email-preferences'));
    expect(aliceEmail.body.email).toBe('alice.privacy@example.test');
    containsNone(aliceEmail.text, ['bob.privacy@example.test']);

    const bobEmail = ok(await bob.client.get('/api/member/email-preferences'));
    expect(bobEmail.body.email).toBe('bob.privacy@example.test');
    containsNone(bobEmail.text, ['alice.privacy@example.test']);

    const aliceProxy = ok(await alice.client.get(`/api/member/proxy?assemblyId=${assemblyId}`));
    expect(aliceProxy.body.proxy).toMatchObject({holderName: 'Holder Alice', instructions: {[quietItem]: 'for'}});
    containsNone(aliceProxy.text, ['Holder Bob']);

    const bobProxy = ok(await bob.client.get(`/api/member/proxy?assemblyId=${assemblyId}`));
    expect(bobProxy.body.proxy).toMatchObject({holderName: 'Holder Bob', instructions: {[quietItem]: 'against'}});
    containsNone(bobProxy.text, ['Holder Alice']);
  });

  test('proxy delivery state and holder links stay with the owning member', async () => {
    const sent = ok(await alice.client.post('/api/member/proxy/sent', {json: {assemblyId}}));
    expect(sent.body.delivery).toMatchObject({state: 'sent_by_member'});

    const holderToken = ok(await alice.client.post('/api/member/proxy/holder-token', {json: {assemblyId}}));
    expect(typeof holderToken.body.token).toBe('string');

    const aliceStatus = ok(await alice.client.get(`/api/member/proxy/status?assemblyId=${assemblyId}`));
    expect(aliceStatus.body.delivery).toMatchObject({state: 'sent_by_member', hasActiveToken: true});

    const bobStatus = ok(await bob.client.get(`/api/member/proxy/status?assemblyId=${assemblyId}`));
    expect(bobStatus.body.delivery).toMatchObject({state: 'prepared', hasActiveToken: false});
    containsNone(bobStatus.text, ['Holder Alice', holderToken.body.token]);

    // Bob's own form is still only prepared, so he cannot mint a link for Alice.
    const bobMint = await expectFailed(await bob.client.post('/api/member/proxy/holder-token', {
      json: {assemblyId},
    }), 409);
    containsNone(bobMint.text, [holderToken.body.token]);

    // The public page is reachable only with the one-time token; it shows the
    // holder name Alice wrote, never Alice's account name or email.
    const confirmation = ok(await anonymous().get(
      `/api/proxy/confirm?token=${encodeURIComponent(holderToken.body.token)}`,
    ));
    expect(confirmation.body.confirmation).toMatchObject({holderName: 'Holder Alice', societyName: 'UPFR'});
    containsNone(confirmation.text, [
      'Alice Privacy Audit',
      'alice.privacy@example.test',
      'Bob Privacy Audit',
      'bob.privacy@example.test',
    ]);
  });

  test('the public pages return only the caller\'s own choice and backing flags', async () => {
    const aliceAssembly = ok(await alice.client.get(`/api/assembly?id=${assemblyId}`));
    expect(aliceAssembly.body.agenda.find((item: {id: string}) => item.id === quietItem).myChoice).toBe('for');
    const bobAssembly = ok(await bob.client.get(`/api/assembly?id=${assemblyId}`));
    expect(bobAssembly.body.agenda.find((item: {id: string}) => item.id === quietItem).myChoice).toBe('against');
    const anonymousAssembly = ok(await anonymous().get(`/api/assembly?id=${assemblyId}`));
    expect(anonymousAssembly.body.agenda.find((item: {id: string}) => item.id === quietItem).myChoice).toBeNull();

    const aliceProposals = ok(await alice.client.get('/api/proposals'));
    expect(proposalFor(aliceProposals, quietProposal).myBacking).toBe(true);
    expect(proposalFor(aliceProposals, 'youtube-monitoring').myBacking).toBe(false);
    const bobProposals = ok(await bob.client.get('/api/proposals'));
    expect(proposalFor(bobProposals, quietProposal).myBacking).toBe(false);
    expect(proposalFor(bobProposals, 'youtube-monitoring').myBacking).toBe(true);

    const aliceDetail = ok(await alice.client.get(`/api/proposal?id=${quietProposal}`));
    expect(aliceDetail.body.proposal).toMatchObject({myBacking: true, myNamed: false, namedBackers: []});
    const bobDetail = ok(await bob.client.get(`/api/proposal?id=${quietProposal}`));
    expect(bobDetail.body.proposal).toMatchObject({myBacking: false, myNamed: null, namedBackers: []});
    const bobDemoDetail = ok(await bob.client.get('/api/proposal?id=youtube-monitoring'));
    expect(bobDemoDetail.body.proposal).toMatchObject({myBacking: true, myNamed: false});
    const aliceDemoDetail = ok(await alice.client.get('/api/proposal?id=youtube-monitoring'));
    expect(aliceDemoDetail.body.proposal).toMatchObject({myBacking: false, myNamed: null});
  });
});

describe('public payloads expose only anonymous aggregates', () => {
  const identities = () => [
    'Alice Privacy Audit',
    'Bob Privacy Audit',
    'alice.privacy@example.test',
    'bob.privacy@example.test',
    'Holder Alice',
    'Holder Bob',
    alice.session.member.id,
    bob.session.member.id,
  ];

  test('/api/assembly hides 1-2 intentions, including the total', async () => {
    const response = ok(await anonymous().get(`/api/assembly?id=${assemblyId}`));
    expect(countsFor(response, quietItem)).toEqual({for: null, against: null, abstain: null, total: null});
    expect(response.body.agenda.every((item: {myChoice: string | null}) => item.myChoice === null)).toBe(true);
    containsNone(response.text, identities());
  });

  test('/api/proposal shows only the live anonymous backing count and no names', async () => {
    const response = ok(await anonymous().get(`/api/proposal?id=${quietProposal}`));
    // The public backing counter is an intentional live aggregate (it is not a
    // private vote intention); it carries no member identity.
    expect(response.body.proposal).toMatchObject({backers: 1, namedBackers: [], myBacking: null, myNamed: null});
    containsNone(response.text, identities());
  });

  test('/api/proposals lists counters without names or emails', async () => {
    const response = ok(await anonymous().get('/api/proposals'));
    expect(proposalFor(response, quietProposal).backers).toBe(1);
    containsNone(response.text, identities());
  });

  test('/api/report contains no identifiers and only suppressed or >=3 counts', async () => {
    const response = ok(await anonymous().get('/api/report'));
    containsNone(response.text, [...identities(), 'member_id', 'memberId', 'agenda_view', 'proxy_form']);
    expect(response.body.suppression.minimum).toBe(3);
    for (const assembly of response.body.assemblies) {
      for (const value of Object.values(assembly.counts) as Array<number | null>) {
        expect(value === null || value >= 3).toBe(true);
      }
    }
    for (const step of response.body.funnel.steps) {
      expect(step.count === null || step.count >= 3).toBe(true);
    }
  });

  test('share metadata uses public titles only, never member or holder names', async () => {
    const assemblyShare = ok(await anonymous().get(`/members/assemblies/${assemblyId}`));
    expect(assemblyShare.text).toContain('og:title');
    containsNone(assemblyShare.text, identities());

    const proposalShare = ok(await anonymous().get(`/members/proposals/${quietProposal}`));
    expect(proposalShare.text).toContain('og:title');
    expect(proposalShare.text).toContain('Propunere liniștită');
    containsNone(proposalShare.text, identities());
  });

  test('the society list carries no member identity', async () => {
    const response = ok(await anonymous().get('/api/societies'));
    containsNone(response.text, identities());
  });
});

describe('small-count suppression', () => {
  test('the total appears only when at least three intentions exist', async () => {
    const voters: MemberFixture[] = [];
    for (let index = 0; index < 5; index += 1) {
      voters.push(await createMember(`Threshold Voter ${index}`, ['upfr']));
    }

    const first = ok(await voters[0]!.client.put('/api/member/intention', {
      json: {agendaItemId: thresholdItem, choice: 'for'},
    }));
    expect(first.body.counts).toEqual({for: null, against: null, abstain: null, total: null});

    ok(await voters[1]!.client.put('/api/member/intention', {
      json: {agendaItemId: thresholdItem, choice: 'for'},
    }));
    const third = ok(await voters[2]!.client.put('/api/member/intention', {
      json: {agendaItemId: thresholdItem, choice: 'against'},
    }));
    expect(third.body.counts).toEqual({for: null, against: null, abstain: null, total: 3});

    ok(await voters[3]!.client.put('/api/member/intention', {
      json: {agendaItemId: thresholdItem, choice: 'abstain'},
    }));
    const fifth = ok(await voters[4]!.client.put('/api/member/intention', {
      json: {agendaItemId: thresholdItem, choice: 'for'},
    }));
    expect(fifth.body.counts).toEqual({for: 3, against: null, abstain: null, total: 5});

    const publicAssembly = ok(await anonymous().get(`/api/assembly?id=${assemblyId}`));
    expect(countsFor(publicAssembly, thresholdItem)).toEqual({for: 3, against: null, abstain: null, total: 5});
  });
});

describe('earnings and engine scoping', () => {
  async function engineFailsForAnonymous() {
    expect((await anonymous().get('/api/earnings')).status).toBe(401);
    expect((await anonymous().get('/api/member-earnings')).status).toBe(401);
    expect((await anonymous().post('/api/engine/session', {json: {}})).status).toBe(401);
    expect((await anonymous().delete('/api/member/engine-link')).status).toBe(401);
  }

  test('every engine route rejects an anonymous caller', async () => {
    await engineFailsForAnonymous();
  });

  test('an engine link and the supplied id are scoped to the session member', async () => {
    const earner = await createMember('Earner Privacy Audit', ['upfr']);
    const other = await createMember('Other Engine Audit', ['upfr']);

    const connected = ok(await earner.client.post('/api/engine/session', {
      json: {memberId: other.session.member.id},
    }));
    expect(connected.body).toMatchObject({connected: true, mode: 'mock'});

    const earnerView = ok(await earner.client.get(
      `/api/member-earnings?memberId=${encodeURIComponent(other.session.member.id)}`,
    ));
    expect(earnerView.body).toMatchObject({connected: true});
    containsNone(earnerView.text, [other.session.member.id, 'Other Engine Audit']);

    const otherView = ok(await other.client.get(
      `/api/member-earnings?memberId=${encodeURIComponent(earner.session.member.id)}`,
    ));
    expect(otherView.body).toMatchObject({connected: false, rows: []});
    containsNone(otherView.text, [earner.session.member.id, 'Earner Privacy Audit']);

    const legacy = ok(await other.client.get(
      `/api/earnings?memberId=${encodeURIComponent(earner.session.member.id)}`,
    ));
    expect(legacy.body).toMatchObject({isMock: true, connected: false});
    containsNone(legacy.text, [earner.session.member.id, 'Earner Privacy Audit']);
  });

  test('the engine token endpoint rejects a member session and a bogus token', async () => {
    const member = await createMember('Engine Token Audit', ['upfr']);
    const memberAsBearer = await expectFailed(await member.client.get(
      `/api/uncounted-views?isrc=ROIRM2500001&memberId=${encodeURIComponent(member.session.member.id)}`,
      {headers: {Authorization: `Bearer ${member.client.cookieHeader()}`}},
    ), 401);
    containsNone(memberAsBearer.text, [member.session.member.id, tokenOf(member.client)]);

    const bogus = await expectFailed(await anonymous().get('/api/uncounted-views?isrc=ROIRM2500001', {
      headers: {Authorization: 'Bearer not-an-engine-token'},
    }), 401);
    expect(bogus.body.message.toLowerCase()).toContain('token');
  });
});

describe('account deletion stays inside one member', () => {
  test('deleting Alice leaves Bob and the anonymous aggregates working', async () => {
    const dana = await createMember('Dana Delete Audit', ['upfr'], 'dana.delete@example.test');
    const erin = await createMember('Erin Keep Audit', ['upfr'], 'erin.keep@example.test');
    const danaToken = tokenOf(dana.client);

    ok(await dana.client.put('/api/member/intention', {json: {agendaItemId: deleteItem, choice: 'for'}}));
    ok(await erin.client.put('/api/member/intention', {json: {agendaItemId: deleteItem, choice: 'against'}}));
    ok(await dana.client.put('/api/member/backing', {json: {proposalId: deleteProposal, named: false}}));
    ok(await erin.client.put('/api/member/backing', {json: {proposalId: deleteProposal, named: false}}));
    ok(await dana.client.put('/api/member/proxy', {
      json: {assemblyId, holderName: 'Holder Dana', instructions: {[deleteItem]: 'for'}},
    }));
    ok(await erin.client.put('/api/member/proxy', {
      json: {assemblyId, holderName: 'Holder Erin', instructions: {[deleteItem]: 'against'}},
    }));

    const beforeAssembly = ok(await anonymous().get(`/api/assembly?id=${assemblyId}`));
    expect(countsFor(beforeAssembly, deleteItem)).toEqual({for: null, against: null, abstain: null, total: null});
    const beforeProposal = ok(await anonymous().get(`/api/proposal?id=${deleteProposal}`));
    expect(beforeProposal.body.proposal.backers).toBe(2);

    const deleted = ok(await dana.client.delete('/api/member/account', {json: {confirm: 'ȘTERGE'}}));
    expect(deleted.body.deleted).toMatchObject({member: 1, intentions: 1, backings: 1, proxyForms: 1});
    expect(deleted.headers.get('set-cookie')).toContain('Max-Age=0');
    containsNone(deleted.text, [danaToken, sha256(danaToken), 'Dana Delete Audit', 'dana.delete@example.test']);

    expect(ok(await dana.client.get('/api/member/session')).body.member).toBeNull();

    const erinSession = ok(await erin.client.get('/api/member/session'));
    expect(erinSession.body.member).toMatchObject({id: erin.session.member.id, name: 'Erin Keep Audit'});
    const erinExport = ok(await erin.client.get('/api/member/export'));
    expect(erinExport.body.intentions).toEqual([expect.objectContaining({agendaItemId: deleteItem, choice: 'against'})]);
    expect(erinExport.body.backings).toEqual([expect.objectContaining({proposalId: deleteProposal})]);
    expect(erinExport.body.proxyForms).toEqual([expect.objectContaining({holderName: 'Holder Erin'})]);
    containsNone(erinExport.text, [
      dana.session.member.id,
      'Dana Delete Audit',
      'dana.delete@example.test',
      'Holder Dana',
    ]);

    const afterAssembly = ok(await anonymous().get(`/api/assembly?id=${assemblyId}`));
    expect(countsFor(afterAssembly, deleteItem)).toEqual({for: null, against: null, abstain: null, total: null});
    const afterProposal = ok(await anonymous().get(`/api/proposal?id=${deleteProposal}`));
    expect(afterProposal.body.proposal.backers).toBe(1);
    containsNone(afterProposal.text, [
      dana.session.member.id,
      'Dana Delete Audit',
      'dana.delete@example.test',
      'Holder Dana',
      erin.session.member.id,
      'Erin Keep Audit',
      'erin.keep@example.test',
      'Holder Erin',
    ]);

    const report = ok(await anonymous().get('/api/report'));
    containsNone(report.text, [
      dana.session.member.id,
      'Dana Delete Audit',
      'dana.delete@example.test',
      'erin.keep@example.test',
      'Holder Dana',
      'Holder Erin',
    ]);
  });
});

describe('session token secrecy', () => {
  test('no member or public endpoint echoes a session token, cookie or hash', async () => {
    const tokens = [aliceToken, bobToken];
    const paths = [
      '/api/member/session',
      '/api/member/export',
      `/api/member/proxy?assemblyId=${assemblyId}`,
      `/api/member/proxy/status?assemblyId=${assemblyId}`,
      '/api/member/email-preferences',
      `/api/assembly?id=${assemblyId}`,
      `/api/proposal?id=${quietProposal}`,
      '/api/proposals',
      '/api/report',
      '/api/earnings',
      '/api/member-earnings',
      '/api/societies',
      `/members/proposals/${quietProposal}`,
      `/members/assemblies/${assemblyId}`,
    ];

    for (const path of paths) {
      const response = ok(await alice.client.get(path));
      for (const token of tokens) {
        expect(response.text).not.toContain(token);
        expect(response.text).not.toContain(sha256(token));
      }
      expect(response.text).not.toContain('token_hash');
      expect(response.text).not.toContain('tokenHash');
      expect(response.headers.getSetCookie().join(';')).not.toContain('quorum_member');
    }
  });
});

describe('intentional public opt-in', () => {
  test('only a backer who explicitly opts in appears by name', async () => {
    const named = await createMember('Named Backer Public', ['upfr'], 'named.backer@example.test');
    ok(await named.client.put('/api/member/backing', {json: {proposalId: namedProposal, named: true}}));

    const optedIn = ok(await anonymous().get(`/api/proposal?id=${namedProposal}`));
    expect(optedIn.body.proposal.namedBackers).toEqual(['Named Backer Public']);
    expect(optedIn.body.proposal.backers).toBe(1);
    expect(optedIn.text).not.toContain('named.backer@example.test');

    ok(await named.client.put('/api/member/backing', {json: {proposalId: namedProposal, named: false}}));
    const anonymousAgain = ok(await anonymous().get(`/api/proposal?id=${namedProposal}`));
    expect(anonymousAgain.body.proposal.namedBackers).toEqual([]);
    expect(anonymousAgain.body.proposal.backers).toBe(1);
  });
});
