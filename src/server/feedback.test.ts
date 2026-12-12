import {afterAll, beforeAll, describe, expect, test} from 'bun:test';
import {startTestServer, type TestClient, type TestServer} from './test-helpers';

// Three past assemblies so every case gets its own response set and the tests
// do not depend on execution order. The demo seed already provides `upfr`.
const fixtureSql = `
  INSERT INTO assembly (id, society_id, title, date, place, status) VALUES
    ('fb-asm-1', 'upfr', 'Adunarea încheiată unu', '2026-05-01T10:00:00+03:00', 'Cluj', 'past'),
    ('fb-asm-2', 'upfr', 'Adunarea încheiată doi', '2026-05-02T10:00:00+03:00', 'Cluj', 'past'),
    ('fb-asm-3', 'upfr', 'Adunarea încheiată trei', '2026-05-03T10:00:00+03:00', 'Cluj', 'past');
`;

let server: TestServer;
let admin: TestClient;
let member1: TestClient;
let member1Id: string;

function feedbackBody(assemblyId: string, overrides: Record<string, unknown> = {}) {
  return {
    assemblyId,
    rating: 4,
    helped: 'Rezumatul scurt',
    blocker: 'niciunul',
    blocked: '',
    comment: '',
    shareName: false,
    ...overrides,
  };
}

beforeAll(async () => {
  server = await startTestServer({fixtureSql});
  admin = server.client.fresh();
  await admin.signInAsAdmin();
  member1 = server.client.fresh();
  const joined = await member1.joinAsMember('Feedback Ana');
  member1Id = joined.member.id;
}, 60_000);

afterAll(async () => {
  await server.stop();
});

describe('member feedback submission', () => {
  test('requires a member session', async () => {
    const response = await server.client.fresh().post('/api/member/assembly-feedback', {
      json: feedbackBody('fb-asm-1'),
    });
    expect(response.status).toBe(401);
  });

  test('rejects an unknown assembly, an upcoming assembly and invalid values', async () => {
    const unknown = await member1.post('/api/member/assembly-feedback', {
      json: feedbackBody('nu-exista'),
    });
    expect(unknown.status).toBe(404);

    const upcoming = await member1.post('/api/member/assembly-feedback', {
      json: feedbackBody('upfr-aga-2026'),
    });
    expect(upcoming.status).toBe(400);
    expect(upcoming.body.message).toContain('după adunare');

    expect((await member1.post('/api/member/assembly-feedback', {
      json: feedbackBody('fb-asm-1', {rating: 0}),
    })).status).toBe(400);
    expect((await member1.post('/api/member/assembly-feedback', {
      json: feedbackBody('fb-asm-1', {rating: 6}),
    })).status).toBe(400);
    expect((await member1.post('/api/member/assembly-feedback', {
      json: feedbackBody('fb-asm-1', {blocker: 'nu-exista'}),
    })).status).toBe(400);
  });

  test('stores one response per member and assembly and allows an update', async () => {
    const first = await member1.post('/api/member/assembly-feedback', {
      json: feedbackBody('fb-asm-1', {rating: 4, blocker: 'timp', blocked: 'Nu am avut timp'}),
    });
    expect(first.status).toBe(200);
    expect(first.body.created).toBe(true);
    expect(first.body.feedback).toMatchObject({assemblyId: 'fb-asm-1', rating: 4, blocker: 'timp'});

    const second = await member1.post('/api/member/assembly-feedback', {
      json: feedbackBody('fb-asm-1', {
        rating: 5,
        helped: 'Ghidul tipărit',
        blocker: 'niciunul',
        comment: 'A doua versiune',
        shareName: true,
      }),
    });
    expect(second.status).toBe(200);
    expect(second.body.created).toBe(false);
    expect(second.body.feedback).toMatchObject({rating: 5, helped: 'Ghidul tipărit', shareName: true});

    const page = await member1.get('/api/assembly?id=fb-asm-1');
    expect(page.body.myFeedback).toMatchObject({rating: 5, comment: 'A doua versiune', shareName: true});

    const csv = await admin.get('/api/admin/feedback.csv?assemblyId=fb-asm-1');
    const lines = csv.text.trim().split('\r\n');
    expect(lines).toHaveLength(2);
    expect(csv.text).toContain('Feedback Ana');
    expect(csv.text).not.toContain(member1Id);
  });
});

describe('admin feedback report', () => {
  test('is admin-only for the JSON view and the CSV export', async () => {
    const anonymous = server.client.fresh();
    expect((await anonymous.get('/api/admin/feedback')).status).toBe(403);
    expect((await anonymous.get('/api/admin/feedback.csv')).status).toBe(403);

    const member = server.client.fresh();
    await member.joinAsMember('Feedback intrus');
    expect((await member.get('/api/admin/feedback')).status).toBe(403);
    expect((await member.get('/api/admin/feedback.csv')).status).toBe(403);
  });

  test('suppresses totals, averages, ratings and blockers below three responses', async () => {
    const ana = server.client.fresh();
    await ana.joinAsMember('Feedback Bianca');
    const carla = server.client.fresh();
    await carla.joinAsMember('Feedback Carla');

    await ana.post('/api/member/assembly-feedback', {
      json: feedbackBody('fb-asm-2', {rating: 4, blocker: 'timp', comment: 'Prea lung'}),
    });
    await carla.post('/api/member/assembly-feedback', {
      json: feedbackBody('fb-asm-2', {rating: 2, blocker: 'timp', comment: 'Nu am înțeles'}),
    });

    const response = await admin.get('/api/admin/feedback?assemblyId=fb-asm-2');
    expect(response.status).toBe(200);
    expect(response.body.totals.responses).toBeNull();
    expect(response.body.totals.averageRating).toBeNull();
    expect(response.body.totals.ratings).toEqual({
      '1': null, '2': null, '3': null, '4': null, '5': null,
    });
    expect(response.body.totals.blockers).toEqual([]);
    expect(response.body.assemblies[0]).toMatchObject({responses: null, averageRating: null, blockers: []});
    expect(response.body.comments).toHaveLength(2);
    expect(response.body.comments.every((item: {displayName: string}) => item.displayName === 'Anonim')).toBe(true);
    expect(response.text).not.toContain('Feedback Bianca');
    expect(response.text).not.toContain('Feedback Carla');
  });

  test('publishes totals at three responses, a consented name and a top blocker', async () => {
    const dan = server.client.fresh();
    const joined = await dan.joinAsMember('Feedback Dan');
    const third = await dan.post('/api/member/assembly-feedback', {
      json: feedbackBody('fb-asm-2', {
        rating: 3,
        helped: 'Explicația pe perspectivă',
        blocker: 'timp',
        comment: 'Aș vrea mai devreme',
        shareName: true,
      }),
    });
    expect(third.status).toBe(200);

    const response = await admin.get('/api/admin/feedback?assemblyId=fb-asm-2');
    expect(response.body.totals.responses).toBe(3);
    expect(response.body.totals.averageRating).toBe(3);
    expect(response.body.assemblies[0].averageRating).toBe(3);
    expect(response.body.totals.blockers).toEqual([{key: 'timp', label: 'Lipsă de timp', count: 3}]);
    expect(response.body.totals.ratings).toEqual({
      '1': null, '2': null, '3': null, '4': null, '5': null,
    });

    const names = response.body.comments.map((item: {displayName: string}) => item.displayName);
    expect(names).toContain('Feedback Dan');
    expect(names).toContain('Anonim');
    expect(response.text).not.toContain(joined.member.id);

    const csv = await admin.get('/api/admin/feedback.csv?assemblyId=fb-asm-2');
    expect(csv.status).toBe(200);
    expect(csv.headers.get('content-type')).toContain('text/csv');
    const lines = csv.text.trim().split('\r\n');
    expect(lines).toHaveLength(4);
    expect(lines[0]).toContain('adunare,societate,trimis_la,nota,blocaj');
    expect(csv.text).toContain('Feedback Dan');
    expect(csv.text).toContain('Lipsă de timp');
    expect(csv.text).not.toContain(joined.member.id);
    expect(csv.text).not.toContain('member_id');
  });

  test('shows the seeded past sample assembly with labelled demo responses', async () => {
    const response = await admin.get('/api/admin/feedback?assemblyId=upfr-aga-past-demo');
    expect(response.status).toBe(200);
    expect(response.body.assemblies).toHaveLength(1);
    expect(response.body.assemblies[0]).toMatchObject({
      id: 'upfr-aga-past-demo',
      status: 'past',
      responses: 6,
      averageRating: 3.8,
      blockers: [{key: 'timp', label: 'Lipsă de timp', count: 3}],
    });
    expect(response.body.comments).toHaveLength(6);
    expect(response.body.comments.every((item: {comment: string}) =>
      item.comment.startsWith('Eșantion demonstrativ:'))).toBe(true);
    expect(response.body.comments.filter((item: {displayName: string}) =>
      item.displayName === 'Anonim')).toHaveLength(5);
    expect(response.text).toContain('Membru demo 1');
    expect(response.text).not.toContain('demo-member-');

    const csv = await admin.get('/api/admin/feedback.csv?assemblyId=upfr-aga-past-demo');
    expect(csv.status).toBe(200);
    expect(csv.text).toContain('Eșantion demonstrativ:');
    expect(csv.text).toContain('Lipsă de timp');
    expect(csv.text).not.toContain('demo-member-');
  });

  test('cascades feedback on account deletion and forgets the comment', async () => {
    const erik = server.client.fresh();
    const joined = await erik.joinAsMember('Feedback Erik');
    const marker = 'text-care-trebuie-sters-edi65';
    await erik.post('/api/member/assembly-feedback', {
      json: feedbackBody('fb-asm-3', {rating: 1, blocker: 'agenda', comment: marker}),
    });
    expect((await admin.get('/api/admin/feedback.csv?assemblyId=fb-asm-3')).text).toContain(marker);

    const deleted = await erik.delete('/api/member/account', {json: {confirm: 'ȘTERGE'}});
    expect(deleted.status).toBe(200);
    expect(deleted.body.deleted.feedback).toBe(1);
    expect(deleted.body.deleted.events).toBe(0);

    const after = await admin.get('/api/admin/feedback.csv?assemblyId=fb-asm-3');
    expect(after.text).not.toContain(marker);
    expect(after.text).not.toContain(joined.member.id);
    expect(after.text.trim().split('\r\n')).toHaveLength(1);
  });
});
