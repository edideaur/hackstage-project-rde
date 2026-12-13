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
      expect((await sample.json()).comparisons.find((row: {workId: string}) => row.workId === 'W02').receivedBani).toBe(0);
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
    } finally {
      await db.close();
    }
  });
});
