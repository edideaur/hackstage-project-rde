import {afterAll, beforeAll, beforeEach, describe, expect, test} from 'bun:test';
import {createHmac} from 'node:crypto';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const authDir = mkdtempSync(join(tmpdir(), 'quorum-2fa-auth-'));
const auditDir = mkdtempSync(join(tmpdir(), 'quorum-2fa-audit-'));
Bun.env.PGLITE_DATA_DIR = auditDir;
Bun.env.DATABASE_URL = '';

import {createAuth} from '../../auth-server';
import {createAdminRoutes} from './admin-api';
import {createAuthTwoFactorRoutes, resetTwoFactorLimiter} from './admin-2fa';
import {closeDatabase, ensureDatabase} from './db';

// Offline end-to-end tests for the operator 2FA gate. Better Auth uses a
// throwaway SQLite file per auth instance; audit rows go to an in-memory PGlite
// database. No server process and no network socket is opened.

const operator = {email: 'operator@quorum.test', password: 'parola-de-test'};
let passwordHash = '';
let authSequence = 0;

type Jar = Map<string, string>;

function cookieHeader(jar: Jar) {
  return [...jar].map(([name, value]) => `${name}=${value}`).join('; ');
}

function remember(jar: Jar, response: Response) {
  for (const header of response.headers.getSetCookie()) {
    const [pair] = header.split(';');
    const index = pair.indexOf('=');
    if (index < 0) continue;
    const name = pair.slice(0, index).trim();
    const value = pair.slice(index + 1).trim();
    if (/max-age=0/i.test(header) || value === '') jar.delete(name);
    else jar.set(name, value);
  }
}

async function readBody(response: Response) {
  return await response.clone().json().catch(() => null) as Record<string, unknown> | null;
}

async function authCall(
  auth: Awaited<ReturnType<typeof createAuth>>,
  path: string,
  options: {jar?: Jar; json?: Record<string, unknown>; method?: string} = {},
) {
  if (!auth) throw new Error('auth is not configured');
  const headers = new Headers({Origin: 'http://localhost', host: 'localhost'});
  if (options.json !== undefined) headers.set('Content-Type', 'application/json');
  if (options.jar?.size) headers.set('Cookie', cookieHeader(options.jar));
  const response = await auth.handler(new Request(`http://localhost/api/auth${path}`, {
    method: options.method ?? 'POST',
    headers,
    body: options.json === undefined ? undefined : JSON.stringify(options.json),
  }));
  if (options.jar) remember(options.jar, response);
  return {response, body: await readBody(response)};
}

type AuthRoutes = ReturnType<typeof createAuthTwoFactorRoutes>;

async function routeCall(
  routes: AuthRoutes,
  path: keyof AuthRoutes,
  options: {jar?: Jar; json?: Record<string, unknown>; ip?: string} = {},
) {
  const headers = new Headers({
    Origin: 'http://localhost',
    host: 'localhost',
    'Content-Type': 'application/json',
    'x-quorum-auth-ip': options.ip ?? '127.0.0.1',
  });
  if (options.jar?.size) headers.set('Cookie', cookieHeader(options.jar));
  const response = await routes[path].POST(new Request(`http://localhost${path}`, {
    method: 'POST',
    headers,
    body: options.json === undefined ? undefined : JSON.stringify(options.json),
  }));
  if (options.jar) remember(options.jar, response);
  return {response, body: await readBody(response)};
}

function base32Decode(input: string) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const character of input.replace(/=+$/, '').toUpperCase()) {
    const index = alphabet.indexOf(character);
    if (index < 0) continue;
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function totp(secretBase32: string, at = Date.now()) {
  const counter = Math.floor(at / 30_000);
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac('sha1', base32Decode(secretBase32)).update(buffer).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary = ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, '0');
}

function secretFromUri(uri: string) {
  return new URL(uri).searchParams.get('secret') ?? '';
}

async function newProductionAuth() {
  authSequence += 1;
  Bun.env.BETTER_AUTH_DB_PATH = join(authDir, `operator-${authSequence}.sqlite`);
  const auth = await createAuth('127.0.0.1', false);
  if (!auth) throw new Error('production auth did not start');
  return auth;
}

async function passwordSignIn(auth: Awaited<ReturnType<typeof createAuth>>, jar: Jar) {
  const result = await authCall(auth, '/sign-in/email', {jar, json: operator});
  expect(result.response.status).toBe(200);
  return result;
}

async function enroll(auth: Awaited<ReturnType<typeof createAuth>>, routes: AuthRoutes, jar: Jar) {
  await passwordSignIn(auth, jar);
  const enable = await routeCall(routes, '/api/auth/two-factor/enable', {
    jar,
    json: {password: operator.password, method: 'totp'},
  });
  expect(enable.response.status).toBe(200);
  const uri = enable.body?.totpURI as string;
  const backupCodes = enable.body?.backupCodes as string[];
  expect(typeof uri).toBe('string');
  expect(backupCodes.length).toBe(10);
  const secret = secretFromUri(uri);
  expect(secret.length).toBeGreaterThan(0);

  const verify = await routeCall(routes, '/api/auth/two-factor/verify-totp', {
    jar,
    json: {code: totp(secret)},
  });
  expect(verify.response.status).toBe(200);
  return {secret, backupCodes};
}

function adminRequest(path: string, jar: Jar, method = 'GET') {
  return new Request(`http://localhost${path}`, {
    method,
    headers: {cookie: cookieHeader(jar), 'x-quorum-auth-ip': '127.0.0.1', host: 'localhost'},
  });
}

async function auditRows() {
  const db = await ensureDatabase();
  return db.query<{action: string; actor: string; ip_hash: string | null; detail: unknown}>(
    'SELECT action, actor, ip_hash, detail FROM audit_log ORDER BY at, id',
  );
}

beforeAll(async () => {
  passwordHash = await Bun.password.hash(operator.password);
  Bun.env.GALLERY_LOGIN_EMAIL = operator.email;
  Bun.env.GALLERY_LOGIN_PASSWORD_HASH = passwordHash;
  Bun.env.BETTER_AUTH_SECRET = 'test-secret-'.padEnd(48, 'x');
  await ensureDatabase();
}, 30_000);

beforeEach(async () => {
  const db = await ensureDatabase();
  await db.query('DELETE FROM audit_log');
  resetTwoFactorLimiter();
});

afterAll(async () => {
  await closeDatabase();
  rmSync(authDir, {recursive: true, force: true});
  rmSync(auditDir, {recursive: true, force: true});
});

describe('production operator 2FA', () => {
  test('refuses admin access until a first factor and TOTP enrollment are complete', async () => {
    const auth = await newProductionAuth();
    const routes = createAuthTwoFactorRoutes(auth);
    const adminRoutes = createAdminRoutes(auth, {enforceTwoFactor: true});
    const jar: Jar = new Map();

    await passwordSignIn(auth, jar);
    expect((await adminRoutes['/api/admin/overview'].GET(adminRequest('/api/admin/overview', jar))).status).toBe(403);
    const session = await (await adminRoutes['/api/admin/session'].GET(adminRequest('/api/admin/session', jar))).json();
    expect(session).toEqual({isAdmin: false, enrollmentRequired: true, twoFactorEnabled: false});
    const rows = await auditRows();
    expect(rows.some(row => row.action === 'admin.access_denied')).toBe(true);
  }, 30_000);

  test('a verified TOTP grants an admin session and a password-only sign-in returns a challenge', async () => {
    const auth = await newProductionAuth();
    const routes = createAuthTwoFactorRoutes(auth);
    const adminRoutes = createAdminRoutes(auth, {enforceTwoFactor: true});
    const jar: Jar = new Map();
    const {secret} = await enroll(auth, routes, jar);

    expect((await adminRoutes['/api/admin/overview'].GET(adminRequest('/api/admin/overview', jar))).status).toBe(200);

    await authCall(auth, '/sign-out', {jar});
    const signIn = await passwordSignIn(auth, jar);
    expect(signIn.body?.twoFactorRedirect).toBe(true);
    expect([...jar.keys()].some(name => name.endsWith('quorum.two_factor'))).toBe(true);
    expect([...jar.keys()].some(name => name.endsWith('quorum.session_token'))).toBe(false);

    const pending = await (await adminRoutes['/api/admin/session'].GET(adminRequest('/api/admin/session', jar))).json();
    expect(pending).toEqual({isAdmin: false, twoFactorPending: true});
    expect((await adminRoutes['/api/admin/overview'].GET(adminRequest('/api/admin/overview', jar))).status).toBe(403);

    const verify = await routeCall(routes, '/api/auth/two-factor/verify-totp', {jar, json: {code: totp(secret)}});
    expect(verify.response.status).toBe(200);
    expect((await adminRoutes['/api/admin/overview'].GET(adminRequest('/api/admin/overview', jar))).status).toBe(200);

    const rows = await auditRows();
    expect(rows.filter(row => row.action === 'admin.2fa.enabled')).toHaveLength(1);
  }, 30_000);

  test('recovery codes grant access once and the same code is rejected afterwards', async () => {
    const auth = await newProductionAuth();
    const routes = createAuthTwoFactorRoutes(auth);
    const adminRoutes = createAdminRoutes(auth, {enforceTwoFactor: true});
    const jar: Jar = new Map();
    const {backupCodes} = await enroll(auth, routes, jar);

    await authCall(auth, '/sign-out', {jar});
    await passwordSignIn(auth, jar);
    const first = await routeCall(routes, '/api/auth/two-factor/verify-backup-code', {
      jar,
      json: {code: backupCodes[0]},
      ip: '198.51.100.20',
    });
    expect(first.response.status).toBe(200);
    expect((await adminRoutes['/api/admin/overview'].GET(adminRequest('/api/admin/overview', jar))).status).toBe(200);

    await authCall(auth, '/sign-out', {jar});
    await passwordSignIn(auth, jar);
    const reused = await routeCall(routes, '/api/auth/two-factor/verify-backup-code', {
      jar,
      json: {code: backupCodes[0]},
      ip: '198.51.100.21',
    });
    expect(reused.response.status).toBe(401);
    expect((await adminRoutes['/api/admin/overview'].GET(adminRequest('/api/admin/overview', jar))).status).toBe(403);

    const rows = await auditRows();
    const failures = rows.filter(row => row.action === 'admin.2fa.verify_failed');
    expect(failures).toHaveLength(1);
    expect(failures[0]?.ip_hash).not.toBeNull();
    expect(JSON.stringify(failures[0]?.detail)).not.toContain(backupCodes[0]);
  }, 30_000);

  test('failed TOTP attempts are audited, throttled and locked out', async () => {
    const auth = await newProductionAuth();
    const routes = createAuthTwoFactorRoutes(auth);
    const adminRoutes = createAdminRoutes(auth, {enforceTwoFactor: true});
    const jar: Jar = new Map();
    const {secret} = await enroll(auth, routes, jar);

    await authCall(auth, '/sign-out', {jar});
    await passwordSignIn(auth, jar);

    const statuses: number[] = [];
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const result = await routeCall(routes, '/api/auth/two-factor/verify-totp', {
        jar,
        json: {code: '000000'},
        ip: '203.0.113.9',
      });
      statuses.push(result.response.status);
    }
    expect(statuses.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
    expect(statuses[5]).toBe(429);

    const stillBlocked = await routeCall(routes, '/api/auth/two-factor/verify-totp', {
      jar,
      json: {code: totp(secret)},
      ip: '203.0.113.9',
    });
    expect(stillBlocked.response.status).toBe(429);

    const rows = await auditRows();
    expect(rows.filter(row => row.action === 'admin.2fa.verify_failed')).toHaveLength(5);
    const lockouts = rows.filter(row => row.action === 'admin.2fa.lockout');
    expect(lockouts).toHaveLength(1);
    expect(lockouts[0]?.ip_hash).not.toBeNull();
    expect((await adminRoutes['/api/admin/overview'].GET(adminRequest('/api/admin/overview', jar))).status).toBe(403);
  }, 30_000);

  test('regenerates recovery codes and requires a current code before disabling', async () => {
    const auth = await newProductionAuth();
    const routes = createAuthTwoFactorRoutes(auth);
    const adminRoutes = createAdminRoutes(auth, {enforceTwoFactor: true});
    const jar: Jar = new Map();
    const {secret} = await enroll(auth, routes, jar);

    const generated = await routeCall(routes, '/api/auth/two-factor/generate-backup-codes', {
      jar,
      json: {password: operator.password},
    });
    expect(generated.response.status).toBe(200);
    expect((generated.body?.backupCodes as string[]).length).toBe(10);

    const wrong = await routeCall(routes, '/api/auth/two-factor/disable', {
      jar,
      json: {password: operator.password, code: '000000'},
    });
    expect(wrong.response.status).toBe(401);
    expect((await adminRoutes['/api/admin/overview'].GET(adminRequest('/api/admin/overview', jar))).status).toBe(200);

    const disabled = await routeCall(routes, '/api/auth/two-factor/disable', {
      jar,
      json: {password: operator.password, code: totp(secret)},
    });
    expect(disabled.response.status).toBe(200);
    expect((await adminRoutes['/api/admin/overview'].GET(adminRequest('/api/admin/overview', jar))).status).toBe(403);
    const rows = await auditRows();
    expect(rows.some(row => row.action === 'admin.2fa.disabled')).toBe(true);
  }, 30_000);

  test('registers every proxied two-factor endpoint', () => {
    const routes = createAuthTwoFactorRoutes(null);
    expect(routes['/api/auth/two-factor/enable']).toBeDefined();
    expect(routes['/api/auth/two-factor/verify-totp']).toBeDefined();
    expect(routes['/api/auth/two-factor/verify-backup-code']).toBeDefined();
    expect(routes['/api/auth/two-factor/generate-backup-codes']).toBeDefined();
    expect(routes['/api/auth/two-factor/disable']).toBeDefined();
  });

  test('the local development demo still signs in without 2FA', async () => {
    Bun.env.GALLERY_LOGIN_EMAIL = '';
    Bun.env.GALLERY_LOGIN_PASSWORD_HASH = '';
    const auth = await createAuth('127.0.0.1', true);
    if (!auth) throw new Error('development auth did not start');
    const jar: Jar = new Map();
    const signIn = await authCall(auth, '/sign-in/email', {
      jar,
      json: {email: 'demo@everyday.gallery', password: 'gallery-preview'},
    });
    expect(signIn.response.status).toBe(200);
    expect(signIn.body?.twoFactorRedirect).toBeUndefined();
    const adminRoutes = createAdminRoutes(auth, {enforceTwoFactor: false});
    expect((await adminRoutes['/api/admin/overview'].GET(adminRequest('/api/admin/overview', jar))).status).toBe(200);
    const session = await (await adminRoutes['/api/admin/session'].GET(adminRequest('/api/admin/session', jar))).json() as {
      isAdmin: boolean;
    };
    expect(session.isAdmin).toBe(true);
  }, 30_000);
});
