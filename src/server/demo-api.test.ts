import {describe, expect, test} from 'bun:test';
import {createDemoRoutes} from './demo-api';
import {seedDatabase} from './seed';
import {createTestDatabase} from './test-db';
import type {DemoLaunch} from '../shared/demo-personas';

describe('demo account shortcuts', () => {
  test('exposes the local demo accounts when enabled', async () => {
    const response = await createDemoRoutes(true)['/api/demo/accounts'].GET();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const body = await response.json() as {
      enabled: boolean;
      admin: {email: string; password: string};
      member: {name: string; societies: string[]};
    };
    expect(body.enabled).toBe(true);
    expect(body.admin.email).toContain('@');
    expect(body.admin.password.length).toBeGreaterThan(8);
    expect(body.member.societies).toEqual(['upfr', 'ucmr-ada', 'credidam']);
  });

  test('is hidden when neither demo mode is enabled', async () => {
    const response = await createDemoRoutes(false)['/api/demo/accounts'].GET();
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({enabled: false});
  });

  test('hosted demo exposes only member onboarding', async () => {
    const response = await createDemoRoutes(false, true)['/api/demo/accounts'].GET();
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.enabled).toBe(true);
    expect(body.member.name).toBe('Membru demo');
    expect(body).not.toHaveProperty('admin');
  });

  test('guest data is public only in demo mode and demo launches have separate populated roles', async () => {
    const db = await createTestDatabase();
    try {
      await seedDatabase(db);
      const routes = createDemoRoutes(false, true, db);
      const sample = await routes['/api/demo/sample'].GET();
      expect(sample.status).toBe(200);
      const sampleData = await sample.json();
      expect(sampleData.comparisons.find((row: {workId: string}) => row.workId === 'W02').receivedBani).toBe(0);
      expect(sampleData.works).toHaveLength(17);
      expect(new Set(sampleData.comparisons.map((row: {country: string}) => row.country)).size).toBe(15);
      expect(createDemoRoutes(false)['/api/demo/sample'].GET().status).toBe(404);

      const launch = async (persona: string, previousCookie?: string) => {
        const response = await routes['/api/demo/start'].POST(new Request('http://localhost/api/demo/start', {
          method: 'POST',
          headers: {'Content-Type': 'application/json', ...(previousCookie ? {Cookie: previousCookie} : {})},
          body: JSON.stringify({persona}),
        }));
        expect(response.status).toBe(200);
        return {...await response.json() as DemoLaunch, cookie: response.headers.get('Set-Cookie')!.split(';')[0]};
      };
      const artist = await launch('artist');
      const label = await launch('label');
      expect(await db.query('SELECT name, kind FROM workspace WHERE id = $1', [label.workspaceId])).toEqual([
        {name: 'Lumen Records', kind: 'label'},
      ]);
      const analyst = await launch('analyst', artist.cookie);
      expect(analyst.memberId).not.toBe(artist.memberId);
      expect(await db.query('SELECT role FROM workspace_member WHERE workspace_id = $1 AND member_id = $2',
        [analyst.workspaceId, analyst.memberId])).toEqual([{role: 'analyst'}]);
      expect(await db.query('SELECT status FROM royalty.import_file WHERE workspace_id = $1 ORDER BY status',
        [analyst.workspaceId])).toEqual([{status: 'confirmed'}, {status: 'confirmed'}, {status: 'review'}]);
      const proposer = await launch('proposer');
      expect(proposer.path).toBe('/members/proposals/new');
      expect(await db.query('SELECT society_id FROM membership WHERE member_id = $1 AND status = $2',
        [proposer.memberId, 'verified'])).toEqual([{society_id: 'rosong'}]);

      const operator = await launch('operator');
      const otherOperator = await launch('operator', operator.cookie);
      expect(operator.path).toBe('/members/demo/operator');
      const review = routes['/api/demo/operator/review'];
      const reviewUrl = 'http://localhost/api/demo/operator/review';
      const queue = async (cookie: string) => review.GET(new Request(reviewUrl, {headers: {Cookie: cookie}}));
      expect((await queue(artist.cookie)).status).toBe(403);
      const first = (await (await queue(operator.cookie)).json()).items[0];
      const update = (cookie: string) => review.PATCH(new Request(reviewUrl, {
        method: 'PATCH',
        headers: {'Content-Type': 'application/json', Cookie: cookie},
        body: JSON.stringify({id: first.id, revision: first.revision, action: 'approve', summary: 'Rezumat verificat pentru demonstrație.'}),
      }));
      expect((await update(artist.cookie)).status).toBe(403);
      expect((await update(operator.cookie)).status).toBe(200);
      expect((await update(operator.cookie)).status).toBe(409);
      expect((await (await queue(operator.cookie)).json()).items[0].status).toBe('approved');
      expect((await (await queue(otherOperator.cookie)).json()).items[0]).toEqual(first);
    } finally {
      await db.close();
    }
  });
});
