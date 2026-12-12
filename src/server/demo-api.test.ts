import {describe, expect, test} from 'bun:test';
import {createDemoRoutes} from './demo-api';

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

  test('is hidden outside the local demo', async () => {
    const response = await createDemoRoutes(false)['/api/demo/accounts'].GET();
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({enabled: false});
  });
});
