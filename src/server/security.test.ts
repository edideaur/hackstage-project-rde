import {afterAll, beforeAll, describe, expect, test} from 'bun:test';
import {sessionCookieHeader} from './member-api';
import {
  buildSecurityHeaders,
  checkCsrf,
  createSecurity,
  FailureLockout,
  securityWarnings,
  SlidingWindowLimiter,
} from './security';
import {startTestServer, type TestServer} from './test-helpers';

function clock(start = 1_000_000) {
  let time = start;
  return {now: () => time, advance: (ms: number) => void (time += ms)};
}

function post(path: string, init: {origin?: string; site?: string; body?: unknown; cookie?: string; method?: string} = {}) {
  const headers: Record<string, string> = {'Content-Type': 'application/json', Host: 'quorum.test'};
  if (init.origin) headers.Origin = init.origin;
  if (init.site) headers['Sec-Fetch-Site'] = init.site;
  if (init.cookie) headers.Cookie = init.cookie;
  return new Request(`https://quorum.test${path}`, {
    method: init.method ?? 'POST',
    headers,
    body: JSON.stringify(init.body ?? {}),
  });
}

describe('SlidingWindowLimiter', () => {
  test('allows up to the limit, then blocks with a retry delay', () => {
    const time = clock();
    const limiter = new SlidingWindowLimiter(time.now);
    for (let i = 0; i < 3; i++) expect(limiter.check('a', 3, 1000).allowed).toBe(true);
    const blocked = limiter.check('a', 3, 1000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterMs).toBe(1000);
  });

  test('the window slides rather than resetting in blocks', () => {
    const time = clock();
    const limiter = new SlidingWindowLimiter(time.now);
    limiter.check('a', 2, 1000);
    time.advance(600);
    limiter.check('a', 2, 1000);
    expect(limiter.check('a', 2, 1000).allowed).toBe(false);
    time.advance(450); // first hit is now 1050 ms old, the second 450 ms
    expect(limiter.check('a', 2, 1000).allowed).toBe(true);
    expect(limiter.check('a', 2, 1000).allowed).toBe(false);
  });

  test('blocked attempts do not extend the window', () => {
    const time = clock();
    const limiter = new SlidingWindowLimiter(time.now);
    limiter.check('a', 1, 1000);
    for (let i = 0; i < 50; i++) {
      time.advance(10);
      limiter.check('a', 1, 1000);
    }
    time.advance(600);
    expect(limiter.check('a', 1, 1000).allowed).toBe(true);
  });

  test('keys are independent and memory stays bounded', () => {
    const time = clock();
    const limiter = new SlidingWindowLimiter(time.now, 100);
    expect(limiter.check('a', 1, 1000).allowed).toBe(true);
    expect(limiter.check('b', 1, 1000).allowed).toBe(true);
    for (let i = 0; i < 1000; i++) limiter.check(`flood-${i}`, 1, 1000);
    expect(limiter.size).toBeLessThanOrEqual(101);
  });
});

describe('FailureLockout', () => {
  const policy = {maxFailures: 3, windowMs: 1000, lockMs: 5000};

  test('locks after the configured number of failures and unlocks later', () => {
    const time = clock();
    const lockout = new FailureLockout(policy, time.now);
    lockout.fail('ip');
    lockout.fail('ip');
    expect(lockout.lockedFor('ip')).toBe(0);
    lockout.fail('ip');
    expect(lockout.lockedFor('ip')).toBe(5000);
    time.advance(5001);
    expect(lockout.lockedFor('ip')).toBe(0);
  });

  test('old failures expire and a success resets the count', () => {
    const time = clock();
    const lockout = new FailureLockout(policy, time.now);
    lockout.fail('ip');
    lockout.fail('ip');
    time.advance(1500);
    lockout.fail('ip');
    expect(lockout.lockedFor('ip')).toBe(0);
    lockout.reset('ip');
    lockout.fail('ip');
    lockout.fail('ip');
    expect(lockout.lockedFor('ip')).toBe(0);
  });
});

describe('checkCsrf', () => {
  const allowed = new Set(['https://app.quorum.example']);

  test('safe methods always pass', () => {
    expect(checkCsrf(post('/api/x', {method: 'GET', origin: 'https://evil.example'}).clone(), allowed).ok).toBe(true);
  });

  test('same-origin and configured origins pass', () => {
    expect(checkCsrf(post('/api/x', {origin: 'https://quorum.test'}), allowed).ok).toBe(true);
    expect(checkCsrf(post('/api/x', {origin: 'https://app.quorum.example'}), allowed).ok).toBe(true);
    expect(checkCsrf(post('/api/x', {site: 'same-origin'}), allowed).ok).toBe(true);
    expect(checkCsrf(post('/api/x', {site: 'none'}), allowed).ok).toBe(true);
  });

  test('cross-origin and opaque origins are rejected for every unsafe method', () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      expect(checkCsrf(post('/api/x', {method, origin: 'https://evil.example'}), allowed).ok).toBe(false);
    }
    expect(checkCsrf(post('/api/x', {origin: 'null'}), allowed).ok).toBe(false);
    expect(checkCsrf(post('/api/x', {origin: 'not a url'}), allowed).ok).toBe(false);
    expect(checkCsrf(post('/api/x', {origin: 'https://quorum.test.evil.example'}), allowed).ok).toBe(false);
  });

  test('Sec-Fetch-Site cross-site or same-site is rejected without an allowed origin', () => {
    expect(checkCsrf(post('/api/x', {site: 'cross-site'}), allowed).ok).toBe(false);
    expect(checkCsrf(post('/api/x', {site: 'same-site'}), allowed).ok).toBe(false);
  });

  test('non-browser clients with neither header pass', () => {
    expect(checkCsrf(post('/api/x'), allowed).ok).toBe(true);
  });
});

describe('buildSecurityHeaders', () => {
  test('production is strict and sends HSTS', () => {
    const headers = buildSecurityHeaders({production: true});
    expect(headers['Strict-Transport-Security']).toContain('max-age=31536000');
    const csp = headers['Content-Security-Policy']!;
    expect(csp).toContain("script-src 'self';");
    expect(csp).not.toContain('ws:');
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
    expect(headers['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['Permissions-Policy']).toContain('geolocation=()');
  });

  test('development relaxes scripts for hot reload and skips HSTS', () => {
    const headers = buildSecurityHeaders({production: false});
    expect(headers['Strict-Transport-Security']).toBeUndefined();
    expect(headers['Content-Security-Policy']).toContain("'unsafe-inline'");
    expect(headers['Content-Security-Policy']).toContain('ws:');
  });

  test('extra connect origins are appended', () => {
    const csp = buildSecurityHeaders({production: true, connectSrc: ['https://errors.example']})['Content-Security-Policy']!;
    expect(csp).toContain('https://errors.example');
  });
});

describe('createSecurity.handle', () => {
  const ok = () => Response.json({ok: true});

  function setup() {
    const time = clock();
    return {time, security: createSecurity({production: true, allowedOrigins: ['https://app.quorum.example'], now: time.now})};
  }

  test('adds security headers without overriding the handler', async () => {
    const {security} = setup();
    const response = await security.handle(post('/api/x', {origin: 'https://quorum.test'}), '1.1.1.1', () =>
      new Response('x', {headers: {'Content-Security-Policy': 'default-src none'}}));
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(response.headers.get('Content-Security-Policy')).toBe('default-src none');
  });

  test('adds headers to immutable responses', async () => {
    const {security} = setup();
    const response = await security.handle(post('/x', {method: 'GET'}).clone(), '1.1.1.1', () =>
      Response.redirect('https://quorum.test/y', 302));
    expect(response.status).toBe(302);
    expect(response.headers.get('X-Frame-Options')).toBe('DENY');
  });

  test('rejects cross-origin writes before the handler runs', async () => {
    const {security} = setup();
    let called = false;
    const response = await security.handle(post('/api/member/backing', {method: 'PUT', origin: 'https://evil.example'}), '1.1.1.1', () => {
      called = true;
      return ok();
    });
    expect(response.status).toBe(403);
    expect(called).toBe(false);
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
  });

  test('exempts the signed email webhook from the Origin rule but keeps headers', async () => {
    const {security} = setup();
    let called = false;
    const response = await security.handle(post('/api/email/webhook', {origin: 'https://provider.example'}), '1.1.1.1', () => {
      called = true;
      return ok();
    });
    expect(called).toBe(true);
    expect(response.status).toBe(200);
    expect(response.headers.get('X-Frame-Options')).toBe('DENY');
  });

  test('rate limits proof uploads and unsubscribe attempts', async () => {
    const {security} = setup();
    const proof = () => security.handle(post('/api/member/membership-proof', {cookie: 'quorum_member=p'}), '1.1.1.1', ok);
    for (let i = 0; i < 10; i++) expect((await proof()).status).toBe(200);
    expect((await proof()).status).toBe(429);

    const unsubscribe = () => security.handle(
      new Request('https://quorum.test/api/email/unsubscribe?token=x', {headers: {Host: 'quorum.test'}}),
      '6.6.6.6',
      () => new Response('invalid', {status: 400}),
    );
    for (let i = 0; i < 60; i++) expect((await unsubscribe()).status).toBe(400);
    const blocked = await unsubscribe();
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('Retry-After'))).toBeGreaterThan(0);
  });

  test('can be switched off for local development without losing headers or CSRF', async () => {
    const security = createSecurity({production: false, rateLimits: false});
    for (let i = 0; i < 40; i++) {
      expect((await security.handle(post('/api/ask', {cookie: 'quorum_member=x'}), '1.1.1.1', ok)).status).toBe(200);
    }
    const blocked = await security.handle(post('/api/member/backing', {method: 'PUT', origin: 'https://evil.example'}), '1.1.1.1', ok);
    expect(blocked.status).toBe(403);
    expect(blocked.headers.get('X-Content-Type-Options')).toBe('nosniff');
  });

  test('rate limits /api/ask per member session and recovers', async () => {
    const {security, time} = setup();
    const ask = (cookie: string) => security.handle(post('/api/ask', {cookie}), '1.1.1.1', ok);
    for (let i = 0; i < 40; i++) expect((await ask('quorum_member=one')).status).toBe(200);
    const blocked = await ask('quorum_member=one');
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect((await ask('quorum_member=two')).status).toBe(200);
    time.advance(10 * 60_000 + 1);
    expect((await ask('quorum_member=one')).status).toBe(200);
  });

  test('rate limits backing and member session creation', async () => {
    const {security} = setup();
    const backing = () => security.handle(post('/api/member/backing', {method: 'PUT', cookie: 'quorum_member=a'}), '1.1.1.1', ok);
    for (let i = 0; i < 60; i++) expect((await backing()).status).toBe(200);
    expect((await backing()).status).toBe(429);

    const create = () => security.handle(post('/api/member/session'), '2.2.2.2', ok);
    for (let i = 0; i < 30; i++) expect((await create()).status).toBe(200);
    expect((await create()).status).toBe(429);
  });

  test('locks the IP after five failed admin sign-ins, even for the right password', async () => {
    const {security, time} = setup();
    const body = {email: 'admin@quorum.test', password: 'x'};
    const fail = () => security.handle(post('/api/auth/sign-in/email', {body}), '3.3.3.3', () => Response.json({}, {status: 401}));
    for (let i = 0; i < 5; i++) expect((await fail()).status).toBe(401);
    const locked = await security.handle(post('/api/auth/sign-in/email', {body}), '3.3.3.3', ok);
    expect(locked.status).toBe(429);
    expect(Number(locked.headers.get('Retry-After'))).toBe(900);
    // A different IP and account is unaffected.
    const other = await security.handle(post('/api/auth/sign-in/email', {body: {email: 'b@quorum.test', password: 'x'}}), '4.4.4.4', ok);
    expect(other.status).toBe(200);
    time.advance(15 * 60_000 + 1);
    expect((await security.handle(post('/api/auth/sign-in/email', {body}), '3.3.3.3', ok)).status).toBe(200);
  });

  test('locks an account that is attacked from many IPs', async () => {
    const {security} = setup();
    const body = {email: 'Admin@Quorum.test', password: 'x'};
    for (let i = 0; i < 10; i++) {
      const response = await security.handle(post('/api/auth/sign-in/email', {body}), `10.0.0.${i}`, () => Response.json({}, {status: 401}));
      expect(response.status).toBe(401);
    }
    const locked = await security.handle(post('/api/auth/sign-in/email', {body: {...body, email: 'admin@quorum.test'}}), '10.0.1.1', ok);
    expect(locked.status).toBe(429);
  });

  test('a successful sign-in resets the failure count', async () => {
    const {security} = setup();
    const body = {email: 'admin@quorum.test', password: 'x'};
    const attempt = (status: number) => security.handle(post('/api/auth/sign-in/email', {body}), '5.5.5.5', () => Response.json({}, {status}));
    for (let i = 0; i < 4; i++) await attempt(401);
    await attempt(200);
    for (let i = 0; i < 4; i++) expect((await attempt(401)).status).toBe(401);
  });

  test('only trusts the proxy IP header when configured', async () => {
    const time = clock();
    const trusting = createSecurity({production: true, proxyIpHeader: 'x-real-ip', now: time.now});
    const plain = createSecurity({production: true, now: time.now});
    const request = () => {
      const r = post('/api/member/session');
      r.headers.set('x-real-ip', '9.9.9.9');
      return r;
    };
    for (let i = 0; i < 30; i++) {
      await trusting.handle(request(), '1.1.1.1', ok);
      await plain.handle(request(), '1.1.1.1', ok);
    }
    // Same connection IP, but the trusting instance keys on the header: both are blocked at 30.
    expect((await trusting.handle(request(), '8.8.8.8', ok)).status).toBe(429);
    expect((await plain.handle(request(), '8.8.8.8', ok)).status).toBe(200);
  });
});

describe('securityWarnings', () => {
  test('is quiet outside production and never echoes values', () => {
    expect(securityWarnings({NODE_ENV: 'development'})).toEqual([]);
    const warnings = securityWarnings({NODE_ENV: 'production', BETTER_AUTH_SECRET: 'super-secret-value-super-secret-value'});
    expect(warnings.length).toBeGreaterThan(0);
    expect(warnings.join(' ')).not.toContain('super-secret');
  });

  test('warns when production rate limits are switched off', () => {
    const warnings = securityWarnings({NODE_ENV: 'production', BETTER_AUTH_URL: 'https://quorum.example', SECURITY_RATE_LIMITS: 'off'});
    expect(warnings.join(' ')).toContain('SECURITY_RATE_LIMITS');
  });
});

describe('member session cookie flags', () => {
  test('is HttpOnly and SameSite=Lax, without Secure on plain HTTP localhost', () => {
    const previous = Bun.env.BETTER_AUTH_URL;
    delete Bun.env.BETTER_AUTH_URL;
    try {
      const cookie = sessionCookieHeader('token');
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('SameSite=Lax');
      expect(cookie).toContain('Path=/');
      expect(cookie).not.toContain('Secure');
    } finally {
      if (previous === undefined) delete Bun.env.BETTER_AUTH_URL;
      else Bun.env.BETTER_AUTH_URL = previous;
    }
  });

  test('adds Secure when the public URL is https', () => {
    const previous = Bun.env.BETTER_AUTH_URL;
    Bun.env.BETTER_AUTH_URL = 'https://quorum.example';
    try {
      const cookie = sessionCookieHeader('token');
      expect(cookie).toContain('Secure');
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('SameSite=Lax');
    } finally {
      if (previous === undefined) delete Bun.env.BETTER_AUTH_URL;
      else Bun.env.BETTER_AUTH_URL = previous;
    }
  });
});

describe('real server through security.serveOptions', () => {
  let server: TestServer;
  const client = () => server.client.fresh();

  beforeAll(async () => {
    // Keep rate limits on for the 429 check below.
    server = await startTestServer({env: {SECURITY_RATE_LIMITS: ''}});
  }, 60_000);
  afterAll(async () => {
    await server.stop();
  });

  test('headers are present on the shell, deep member links, API, 404, static and auth responses', async () => {
    const paths = ['/', '/members', '/members/assemblies/upfr-aga-2026', '/api/health', '/missing-page', '/manifest.webmanifest', '/api/auth/get-session'];
    for (const path of paths) {
      const response = await client().get(path);
      expect(response.headers.get('content-security-policy')).toContain("default-src 'self'");
      expect(response.headers.get('x-content-type-options')).toBe('nosniff');
      expect(response.headers.get('x-frame-options')).toBe('DENY');
      expect(response.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
      expect(response.headers.get('cross-origin-opener-policy')).toBe('same-origin');
      // Development never sends HSTS, so localhost keeps working.
      expect(response.headers.get('strict-transport-security')).toBeNull();
    }
    expect((await client().get('/missing-page')).status).toBe(404);
  });

  test('blocks a cross-origin write and allows the same-origin one', async () => {
    const endpoint = '/api/member/session';
    const payload = {name: 'Origin Test', consent: true};
    const blocked = await client().post(endpoint, {json: payload, headers: {Origin: 'https://evil.example'}});
    expect(blocked.status).toBe(403);

    const allowed = await client().post(endpoint, {json: payload});
    expect(allowed.status).toBe(200);
    const cookie = allowed.headers.getSetCookie().join(';');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).not.toContain('Secure'); // development over http
  });

  test('returns 429 with Retry-After when a limit is exceeded', async () => {
    const hit = () => client().get('/api/email/unsubscribe?token=invalid');
    for (let i = 0; i < 60; i++) expect((await hit()).status).toBe(400);
    const blocked = await hit();
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
  });
});
