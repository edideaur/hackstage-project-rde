import {afterAll, beforeAll, describe, expect, test} from 'bun:test';
import {startTestServer, type TestServer} from '../test-helpers';

let server: TestServer;
const newClient = () => server.client.fresh();
const itemWithHiddenAgainst = 'upfr-private-copy-share';

beforeAll(async () => {
  server = await startTestServer();
}, 60_000);
afterAll(async () => {
  await server.stop();
});

async function agendaCounts(itemId: string) {
  const response = await newClient().get('/api/assembly?id=upfr-aga-2026');
  return response.body.agenda.find((item: {id: string}) => item.id === itemId).counts;
}

async function backers() {
  const response = await newClient().get('/api/proposal?id=youtube-monitoring');
  return response.body.proposal.backers as number;
}

describe('member session', () => {
  test('POST /api/member/session validates consent, name, societies and body', async () => {
    const client = newClient();
    expect((await client.post('/api/member/session', {body: 'nu e json'})).status).toBe(400);
    expect((await client.post('/api/member/session', {json: {name: 'Ana', consent: false}})).status).toBe(400);
    expect((await client.post('/api/member/session', {json: {name: 'A', consent: true}})).status).toBe(400);
    expect((await client.post('/api/member/session', {json: {name: 'Ana', consent: true, societies: ['nu-exista']}})).status).toBe(400);
  });

  test('POST /api/member/session creates an HttpOnly session; GET returns it', async () => {
    const client = newClient();
    const created = await client.post('/api/member/session', {
      json: {name: 'Ana Test', consent: true, societies: ['upfr'], memberNumbers: {upfr: ' 123 '}},
    });
    expect(created.status).toBe(200);
    const cookie = created.headers.getSetCookie().join(';');
    expect(cookie).toContain('quorum_member=');
    expect(cookie).toContain('HttpOnly');
    expect(created.headers.get('cache-control')).toBe('no-store');

    const session = await client.get('/api/member/session');
    expect(session.body.member.name).toBe('Ana Test');
    expect(session.body.memberships).toEqual([
      expect.objectContaining({societyId: 'upfr', memberNumber: '123', status: 'claimed'}),
    ]);
  });

  test('GET /api/member/session is empty without a cookie or with a forged one', async () => {
    expect((await newClient().get('/api/member/session')).body).toEqual({member: null, memberships: []});
    const forged = await newClient().get('/api/member/session', {headers: {Cookie: 'quorum_member=falsificat'}});
    expect(forged.body.member).toBeNull();
  });

  test('POST /api/member/logout invalidates the session server-side', async () => {
    const client = newClient();
    await client.joinAsMember();
    const cookie = client.cookieHeader();
    expect((await client.post('/api/member/logout', {json: {}})).status).toBe(200);
    expect((await client.get('/api/member/session')).body.member).toBeNull();
    // The old token no longer works even if a client kept it.
    const replay = await newClient().get('/api/member/session', {headers: {Cookie: cookie}});
    expect(replay.body.member).toBeNull();
  });

  test('POST /api/member/language persists the member choice', async () => {
    expect((await newClient().post('/api/member/language', {json: {language: 'en'}})).status).toBe(401);

    const client = newClient();
    await client.joinAsMember('Limbă Test');
    const english = await client.post('/api/member/language', {json: {language: 'en'}});
    expect(english.status).toBe(200);
    expect(english.body).toEqual({ok: true, language: 'en'});
    expect((await client.get('/api/member/session')).body.member.language).toBe('en');

    expect((await client.post('/api/member/language', {json: {language: 'hu'}})).status).toBe(200);
    expect((await client.get('/api/member/session')).body.member.language).toBe('hu');

    const rejected = await client.post('/api/member/language', {json: {language: 'de'}});
    expect(rejected.status).toBe(400);
    expect(rejected.body.code).toBe('invalid_language');
  });

  test('a new session can start in English and server errors follow Accept-Language', async () => {
    const client = newClient();
    const created = await client.post('/api/member/session', {
      json: {name: 'English Member', consent: true, language: 'en'},
    });
    expect(created.body.member.language).toBe('en');

    const englishError = await newClient().post('/api/member/session', {
      json: {name: 'A', consent: true},
      headers: {'Accept-Language': 'en-GB'},
    });
    expect(englishError.status).toBe(400);
    expect(englishError.body.code).toBe('name_required');
    expect(englishError.body.message).toBe('Tell us how you want to appear in your account.');

    const romanianError = await newClient().post('/api/member/session', {
      json: {name: 'A', consent: true},
    });
    expect(romanianError.body.message).toBe('Spune-ne cum vrei să apari în cont.');
  });

  test('DELETE /api/member/account removes the member and their data', async () => {
    expect((await newClient().delete('/api/member/account')).status).toBe(401);
    const client = newClient();
    await client.joinAsMember('Elena Ștearsă');
    expect((await client.put('/api/member/backing', {json: {proposalId: 'youtube-monitoring'}})).status).toBe(200);
    const before = await backers();
    expect((await client.delete('/api/member/account', {json: {confirm: 'ȘTERGE'}})).status).toBe(200);
    expect((await client.get('/api/member/session')).body.member).toBeNull();
    expect(await backers()).toBe(before - 1);
  });
});

describe('memberships', () => {
  test('POST /api/member/memberships needs a session', async () => {
    expect((await newClient().post('/api/member/memberships', {json: {societies: ['upfr']}})).status).toBe(401);
  });

  test('POST /api/member/memberships validates and replaces the selection', async () => {
    const client = newClient();
    await client.joinAsMember('Maria', ['upfr']);
    expect((await client.post('/api/member/memberships', {json: {}})).status).toBe(400);
    expect((await client.post('/api/member/memberships', {json: {societies: ['a', 'b', 'c', 'd']}})).status).toBe(400);
    expect((await client.post('/api/member/memberships', {json: {societies: ['nu-exista']}})).status).toBe(400);
    const saved = await client.post('/api/member/memberships', {json: {societies: ['credidam']}});
    expect(saved.status).toBe(200);
    expect(saved.body.memberships.map((row: {societyId: string}) => row.societyId)).toEqual(['credidam']);
  });
});

describe('vote intention privacy', () => {
  test('PUT /api/member/intention needs a session and a valid choice', async () => {
    expect((await newClient().put('/api/member/intention', {json: {agendaItemId: itemWithHiddenAgainst, choice: 'for'}})).status).toBe(401);
    const client = newClient();
    await client.joinAsMember();
    expect((await client.put('/api/member/intention', {body: 'x'})).status).toBe(400);
    expect((await client.put('/api/member/intention', {json: {agendaItemId: itemWithHiddenAgainst, choice: 'poate'}})).status).toBe(400);
    expect((await client.put('/api/member/intention', {json: {agendaItemId: 'nu-exista', choice: 'for'}})).status).toBe(404);
  });

  test('a count stays hidden below 3 and appears exactly when the third person votes', async () => {
    // Seed has 2 "against" on this item, so the count is suppressed.
    expect((await agendaCounts(itemWithHiddenAgainst)).against).toBeNull();

    const voter = newClient();
    await voter.joinAsMember('Votant');
    const response = await voter.put('/api/member/intention', {
      json: {agendaItemId: itemWithHiddenAgainst, choice: 'against'},
    });
    expect(response.status).toBe(200);
    expect(response.body.myChoice).toBe('against');
    expect(response.body.counts.against).toBe(3);

    // The voter sees their own choice; an anonymous reader only sees the count.
    const own = await voter.get('/api/assembly?id=upfr-aga-2026');
    expect(own.body.agenda.find((item: {id: string}) => item.id === itemWithHiddenAgainst).myChoice).toBe('against');
    const anonymousView = await newClient().get('/api/assembly?id=upfr-aga-2026');
    expect(anonymousView.body.agenda.find((item: {id: string}) => item.id === itemWithHiddenAgainst).myChoice).toBeNull();
  });

  test('changing or clearing a vote re-hides the count, and repeating is idempotent', async () => {
    const voter = newClient();
    await voter.joinAsMember('Votant doi');
    const body = {agendaItemId: 'upfr-yt-reporting', choice: 'abstain'};
    const first = await voter.put('/api/member/intention', {json: body});
    const second = await voter.put('/api/member/intention', {json: body});
    expect(second.body.counts).toEqual(first.body.counts);

    const cleared = await voter.delete('/api/member/intention?agendaItemId=upfr-yt-reporting');
    expect(cleared.status).toBe(200);
    expect(cleared.body.myChoice).toBeNull();
    const again = await voter.delete('/api/member/intention?agendaItemId=upfr-yt-reporting');
    expect(again.body.counts).toEqual(cleared.body.counts);
    expect((await voter.delete('/api/member/intention')).status).toBe(400);
    expect((await newClient().delete('/api/member/intention?agendaItemId=x')).status).toBe(401);
  });

  test('the response to a vote never exposes who else voted', async () => {
    const voter = newClient();
    await voter.joinAsMember('Votant trei');
    const response = await voter.put('/api/member/intention', {
      json: {agendaItemId: 'upfr-yt-single-source', choice: 'for'},
    });
    expect(response.text).not.toContain('demo-member');
    expect(Object.keys(response.body.counts).sort()).toEqual(['abstain', 'against', 'for', 'total']);
  });
});

describe('backing idempotency', () => {
  test('PUT /api/member/backing needs a session, an id and an open proposal', async () => {
    expect((await newClient().put('/api/member/backing', {json: {proposalId: 'youtube-monitoring'}})).status).toBe(401);
    const client = newClient();
    await client.joinAsMember();
    expect((await client.put('/api/member/backing', {body: 'x'})).status).toBe(400);
    expect((await client.put('/api/member/backing', {json: {}})).status).toBe(400);
    expect((await client.put('/api/member/backing', {json: {proposalId: 'nu-exista'}})).status).toBe(404);
  });

  test('backing twice counts once; named toggles in place; delete is repeatable', async () => {
    const start = await backers();
    const client = newClient();
    await client.joinAsMember('Susținător Numit');

    const first = await client.put('/api/member/backing', {json: {proposalId: 'youtube-monitoring', named: false}});
    const second = await client.put('/api/member/backing', {json: {proposalId: 'youtube-monitoring', named: false}});
    expect(first.body.backers).toBe(start + 1);
    expect(second.body.backers).toBe(start + 1);

    // Anonymous by default: the name is not public until the member opts in.
    expect((await newClient().get('/api/proposal?id=youtube-monitoring')).body.proposal.namedBackers).not.toContain('Susținător Numit');
    const named = await client.put('/api/member/backing', {json: {proposalId: 'youtube-monitoring', named: true}});
    expect(named.body).toMatchObject({myBacking: true, myNamed: true, backers: start + 1});
    expect((await newClient().get('/api/proposal?id=youtube-monitoring')).body.proposal.namedBackers).toContain('Susținător Numit');

    const mine = await client.get('/api/proposal?id=youtube-monitoring');
    expect(mine.body.proposal).toMatchObject({myBacking: true, myNamed: true});

    const removed = await client.delete('/api/member/backing?proposalId=youtube-monitoring');
    expect(removed.body).toMatchObject({myBacking: false, backers: start});
    const removedAgain = await client.delete('/api/member/backing?proposalId=youtube-monitoring');
    expect(removedAgain.body.backers).toBe(start);
    expect((await client.delete('/api/member/backing')).status).toBe(400);
    expect((await newClient().delete('/api/member/backing?proposalId=youtube-monitoring')).status).toBe(401);
  });

  test('two different members each add one', async () => {
    const start = await backers();
    for (const name of ['Prima Persoană', 'A Doua Persoană']) {
      const client = newClient();
      await client.joinAsMember(name);
      await client.put('/api/member/backing', {json: {proposalId: 'youtube-monitoring'}});
      await client.put('/api/member/backing', {json: {proposalId: 'youtube-monitoring'}});
    }
    expect(await backers()).toBe(start + 2);
  });
});

describe('proxy form', () => {
  test('GET and PUT /api/member/proxy need a session', async () => {
    expect((await newClient().get('/api/member/proxy?assemblyId=upfr-aga-2026')).status).toBe(401);
    expect((await newClient().put('/api/member/proxy', {json: {}})).status).toBe(401);
  });

  test('PUT /api/member/proxy validates input and keeps only valid instructions', async () => {
    const client = newClient();
    await client.joinAsMember('Mandant');
    expect((await client.put('/api/member/proxy', {body: 'x'})).status).toBe(400);
    expect((await client.put('/api/member/proxy', {json: {holderName: 'Ion Ionescu'}})).status).toBe(400);
    expect((await client.put('/api/member/proxy', {json: {assemblyId: 'upfr-aga-2026', holderName: 'I'}})).status).toBe(400);
    expect((await client.put('/api/member/proxy', {json: {assemblyId: 'nu-exista', holderName: 'Ion Ionescu'}})).status).toBe(404);

    const saved = await client.put('/api/member/proxy', {
      json: {
        assemblyId: 'upfr-aga-2026',
        holderName: 'Ion Ionescu',
        instructions: {'upfr-yt-reporting': 'for', 'nu-exista': 'for', 'upfr-yt-single-source': 'poate'},
      },
    });
    expect(saved.status).toBe(200);
    expect(saved.body.proxy.instructions).toEqual({'upfr-yt-reporting': 'for'});

    // Saving again replaces the form instead of creating a second one.
    await client.put('/api/member/proxy', {json: {assemblyId: 'upfr-aga-2026', holderName: 'Ion Popescu'}});
    const loaded = await client.get('/api/member/proxy?assemblyId=upfr-aga-2026');
    expect(loaded.body.proxy.holderName).toBe('Ion Popescu');
    expect((await client.get('/api/member/proxy')).status).toBe(400);
  });

  test('a member never sees someone else\'s proxy form', async () => {
    const other = newClient();
    await other.joinAsMember('Alt membru');
    expect((await other.get('/api/member/proxy?assemblyId=upfr-aga-2026')).body.proxy).toBeNull();
  });
});

describe('earnings', () => {
  test('GET /api/earnings needs a session and is labelled mock without an engine', async () => {
    expect((await newClient().get('/api/earnings')).status).toBe(401);
    const client = newClient();
    await client.joinAsMember();
    const response = await client.get('/api/earnings');
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({isMock: true, connected: false, currency: 'RON'});
    expect(response.body.note).toContain('demonstrative');
  });
});

describe('ask the documents', () => {
  test('POST /api/ask needs a session and a real question', async () => {
    expect((await newClient().post('/api/ask', {json: {question: 'Ce spune politica despre YouTube?'}})).status).toBe(401);
    const client = newClient();
    await client.joinAsMember();
    expect((await client.post('/api/ask', {body: 'x'})).status).toBe(400);
    expect((await client.post('/api/ask', {json: {question: 'scurt'}})).status).toBe(400);
  });

  test('answers from the documents with a page citation, offline', async () => {
    const client = newClient();
    await client.joinAsMember();
    const response = await client.post('/api/ask', {json: {question: 'Ce surse digitale ia în calcul politica? YouTube?'}});
    expect(response.status).toBe(200);
    expect(response.body.answered).toBe(true);
    expect(response.body.citations[0].page).toBeGreaterThan(0);
    expect(response.body.citations[0].sourceUrl).toContain('#page=');
  });

  test('says so when the documents do not answer, and suggests agenda topics', async () => {
    const client = newClient();
    await client.joinAsMember();
    const response = await client.post('/api/ask', {json: {question: 'zzzzqqqq xxxxyyyy wwwwvvvv'}});
    expect(response.body.answered).toBe(false);
    expect(response.body.suggestions.length).toBeGreaterThan(0);
  });

  test('limits a member to 20 questions per hour', async () => {
    const client = newClient();
    await client.joinAsMember();
    for (let index = 0; index < 20; index += 1) {
      expect((await client.post('/api/ask', {json: {question: 'Ce spune politica despre YouTube?'}})).status).toBe(200);
    }
    expect((await client.post('/api/ask', {json: {question: 'Ce spune politica despre YouTube?'}})).status).toBe(429);
  });
});
