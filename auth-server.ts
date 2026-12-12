import {captureException} from '@sentry/bun';
import {betterAuth} from 'better-auth';
import {APIError} from 'better-auth/api';
import {getMigrations} from 'better-auth/db/migration';
import {Database} from 'bun:sqlite';
import {randomBytes} from 'node:crypto';
import {closeSync, openSync} from 'node:fs';

export const authIPHeader = 'x-quorum-auth-ip';
const operatorId = 'quorum-operator';
const loopback = ['localhost', '127.0.0.1', '[::1]'];
const localBaseURL = {
  allowedHosts: loopback.flatMap(host => [host, `${host}:*`]),
  protocol: 'http' as const,
};

function seedOperator(database: Database, email: string, passwordHash: string) {
  const operator = database.query<{email: string; password: string | null}, [string]>(`
    SELECT "user"."email", "account"."password"
    FROM "user"
    LEFT JOIN "account" ON "account"."id" = "user"."id"
    WHERE "user"."id" = ?
  `).get(operatorId);

  if (operator?.email === email && operator.password === passwordHash) return;

  const now = new Date().toISOString();
  database.run(`
    INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt")
    VALUES (?, 'Quorum', ?, 0, ?, ?)
    ON CONFLICT ("id") DO UPDATE SET "email" = excluded."email", "updatedAt" = excluded."updatedAt"
  `, [operatorId, email, now, now]);
  // Better Auth identifies a password credential by providerId and accountId.
  database.run(`
    INSERT INTO "account" ("id", "userId", "accountId", "providerId", "password", "createdAt", "updatedAt")
    VALUES (?, ?, ?, 'credential', ?, ?, ?)
    ON CONFLICT ("id") DO UPDATE SET "password" = excluded."password", "updatedAt" = excluded."updatedAt"
  `, [operatorId, operatorId, operatorId, passwordHash, now, now]);
  database.run('DELETE FROM "session" WHERE "userId" = ?', [operatorId]);
}

export async function createAuth(hostname: string, development: boolean) {
  const isLoopback = loopback.includes(hostname) || hostname === '::1';
  const configuredEmail = Bun.env.GALLERY_LOGIN_EMAIL?.trim().toLowerCase();
  const configuredHash = Bun.env.GALLERY_LOGIN_PASSWORD_HASH?.trim();
  const localDemo = development && isLoopback && !configuredEmail && !configuredHash;
  const email = localDemo ? 'demo@everyday.gallery' : configuredEmail;
  const passwordHash = localDemo ? await Bun.password.hash('gallery-preview') : configuredHash;

  if (!email || !passwordHash) {
    if (configuredEmail || configuredHash) {
      console.warn('Set both GALLERY_LOGIN_EMAIL and GALLERY_LOGIN_PASSWORD_HASH to enable sign-in.');
    }
    return null;
  }

  const secret = localDemo ? randomBytes(32).toString('base64') : Bun.env.BETTER_AUTH_SECRET?.trim();
  const configuredURL = localDemo ? undefined : Bun.env.BETTER_AUTH_URL?.trim();
  if (!secret || secret.length < 32 || (!isLoopback && !configuredURL)) {
    console.warn('Set BETTER_AUTH_SECRET (at least 32 characters) and BETTER_AUTH_URL to enable sign-in.');
    return null;
  }

  const publicURL = configuredURL ? new URL(configuredURL) : undefined;
  if (publicURL && publicURL.protocol !== 'https:' && (
    publicURL.protocol !== 'http:' || !loopback.includes(publicURL.hostname)
  )) {
    throw new Error('BETTER_AUTH_URL must use HTTPS outside localhost.');
  }
  const baseURL = publicURL?.origin ?? localBaseURL;
  const databasePath = localDemo ? ':memory:' : Bun.env.BETTER_AUTH_DB_PATH ?? 'quorum-auth.sqlite';
  if (databasePath !== ':memory:') closeSync(openSync(databasePath, 'a', 0o600));
  const database = new Database(databasePath);
  database.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  const auth = betterAuth({
    appName: 'Quorum',
    baseURL,
    secret,
    database,
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      maxPasswordLength: 1024,
      password: {
        hash: password => Bun.password.hash(password),
        verify: ({password, hash}) => Bun.password.verify(password, hash).catch(() => false),
      },
    },
    session: {expiresIn: 8 * 60 * 60, disableSessionRefresh: true},
    advanced: {
      cookiePrefix: 'quorum',
      useSecureCookies: publicURL?.protocol === 'https:',
      ipAddress: {ipAddressHeaders: [authIPHeader]},
    },
    rateLimit: {
      enabled: true,
      customRules: {'/sign-in/email': {window: 60, max: 10}, '/get-session': false},
    },
    onAPIError: {
      onError(error) {
        if (!(error instanceof APIError) || error.statusCode >= 500) captureException(error);
      },
    },
  });

  // Serialize startup migration and credential updates when processes share a database.
  database.exec('BEGIN IMMEDIATE');
  try {
    const {runMigrations} = await getMigrations(auth.options);
    await runMigrations();
    seedOperator(database, email, passwordHash);
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    database.close();
    throw error;
  }

  return auth;
}
