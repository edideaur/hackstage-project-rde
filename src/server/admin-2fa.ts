import {authIPHeader} from '../../auth-server';
import {hashIp, logAudit, requestIp, type IpServer} from './audit';

// Admin two-factor proxy and lockout.
//
// Better Auth owns the TOTP secret, the one-time recovery codes and the
// session challenge. This module only forwards the five auth endpoints the
// admin UI needs, adds `Cache-Control: no-store`, supplies the connection
// address through the same trusted header the other auth routes use, and
// audits/locks failed challenges. It never sees or logs a TOTP or recovery
// code.

export const twoFactorPolicy = {
  maxFailedAttempts: 5,
  windowSeconds: 15 * 60,
  lockSeconds: 15 * 60,
} as const;

type SessionUser = {id: string; email: string; twoFactorEnabled?: boolean | null};
type Session = {user: SessionUser} | null;

type AuthLike = {
  handler: (request: Request) => Promise<Response>;
  api: {
    getSession: (options: {headers: Headers}) => Promise<Session>;
    verifyTOTP: (options: {body: {code: string}; headers: Headers}) => Promise<unknown>;
  };
};

type Bucket = {count: number; firstAt: number; lockedUntil: number};

const buckets = new Map<string, Bucket>();
const windowMs = twoFactorPolicy.windowSeconds * 1000;
const lockMs = twoFactorPolicy.lockSeconds * 1000;
const noStore = {'Cache-Control': 'no-store'};

function json(data: unknown, status = 200) {
  return Response.json(data, {status, headers: noStore});
}

function limiterKey(request: Request, server?: IpServer | null) {
  return requestIp(request, server) ?? 'unknown';
}

export function twoFactorLimiterStatus(key: string, now = Date.now()) {
  const bucket = buckets.get(key);
  if (!bucket) return {locked: false, attempts: 0, retryAfterSeconds: 0};
  if (bucket.lockedUntil > now) {
    return {
      locked: true,
      attempts: bucket.count,
      retryAfterSeconds: Math.ceil((bucket.lockedUntil - now) / 1000),
    };
  }
  if (bucket.lockedUntil !== 0 || now - bucket.firstAt >= windowMs) {
    buckets.delete(key);
    return {locked: false, attempts: 0, retryAfterSeconds: 0};
  }
  return {locked: false, attempts: bucket.count, retryAfterSeconds: 0};
}

export function recordTwoFactorFailure(key: string, now = Date.now()) {
  let bucket = buckets.get(key);
  if (!bucket || (bucket.lockedUntil === 0 && now - bucket.firstAt >= windowMs)) {
    bucket = {count: 0, firstAt: now, lockedUntil: 0};
  }
  if (bucket.lockedUntil > now) {
    buckets.set(key, bucket);
    return {locked: false, alreadyLocked: true, attempts: bucket.count, until: bucket.lockedUntil};
  }
  bucket.count += 1;
  bucket.lockedUntil = 0;
  let locked = false;
  if (bucket.count >= twoFactorPolicy.maxFailedAttempts) {
    bucket.lockedUntil = now + lockMs;
    locked = true;
  }
  buckets.set(key, bucket);
  return {locked, alreadyLocked: false, attempts: bucket.count, until: bucket.lockedUntil};
}

export function clearTwoFactorFailures(key: string) {
  buckets.delete(key);
}

export function resetTwoFactorLimiter() {
  buckets.clear();
}

function lockedResponse(retryAfterSeconds: number) {
  return json({
    message: 'Prea multe încercări greșite. Contul este blocat temporar. Încearcă din nou mai târziu.',
    retryAfterSeconds,
  }, 429);
}

async function audit(event: Parameters<typeof logAudit>[0]) {
  try {
    await logAudit(event);
  } catch (error) {
    console.warn('audit_log write failed for a 2FA event', error);
  }
}

async function actorFor(auth: AuthLike, request: Request) {
  try {
    const session = await auth.api.getSession({headers: request.headers});
    return session?.user.email ?? null;
  } catch {
    return null;
  }
}

async function forward(auth: AuthLike, request: Request, server?: IpServer | null) {
  const headers = new Headers(request.headers);
  headers.set(authIPHeader, server?.requestIP(request)?.address ?? '');
  const response = await auth.handler(new Request(request, {headers}));
  response.headers.set('Cache-Control', 'no-store');
  return response;
}

async function responseCode(response: Response) {
  try {
    const payload = await response.clone().json() as {code?: unknown};
    return typeof payload?.code === 'string' ? payload.code : null;
  } catch {
    return null;
  }
}

async function verifyRequest(
  auth: AuthLike,
  request: Request,
  server: IpServer | null | undefined,
  factor: 'totp' | 'backup_code',
) {
  const ip = requestIp(request, server);
  const key = limiterKey(request, server);
  const status = twoFactorLimiterStatus(key);
  if (status.locked) return lockedResponse(status.retryAfterSeconds);

  const sessionActor = await actorFor(auth, request);
  const actor = sessionActor ?? 'operator';
  const response = await forward(auth, request, server);
  if (response.ok) {
    clearTwoFactorFailures(key);
    if (factor === 'totp' && sessionActor) {
      // A TOTP verified while an admin session already existed is the last
      // step of enrollment (`enable` only stores an unverified secret).
      await audit({
        actor,
        action: 'admin.2fa.enabled',
        objectType: 'admin_2fa',
        objectId: actor,
        ipHash: hashIp(ip),
        detail: {factor: 'totp'},
      });
    }
    return response;
  }

  const failure = recordTwoFactorFailure(key);
  const code = await responseCode(response);
  await audit({
    actor,
    action: 'admin.2fa.verify_failed',
    objectType: 'admin_2fa',
    objectId: actor,
    ipHash: hashIp(ip),
    detail: {factor, status: response.status, code, attempts: failure.attempts},
  });
  if (failure.locked) {
    await audit({
      actor,
      action: 'admin.2fa.lockout',
      objectType: 'admin_2fa',
      objectId: actor,
      ipHash: hashIp(ip),
      detail: {
        factor,
        failedAttempts: twoFactorPolicy.maxFailedAttempts,
        lockedUntil: new Date(failure.until).toISOString(),
      },
    });
  }
  return response;
}

async function disableRequest(auth: AuthLike, request: Request, server?: IpServer | null) {
  let body: {code?: unknown} = {};
  try {
    body = await request.clone().json() as {code?: unknown};
  } catch {
    // Missing body is rejected below.
  }
  const code = typeof body.code === 'string' ? body.code.trim() : '';
  if (!/^\d{6}$/.test(code)) {
    return json({message: 'Introdu codul curent din aplicația de autentificare.'}, 400);
  }

  const ip = requestIp(request, server);
  const key = limiterKey(request, server);
  const status = twoFactorLimiterStatus(key);
  if (status.locked) return lockedResponse(status.retryAfterSeconds);

  const actor = (await actorFor(auth, request)) ?? 'operator';
  try {
    await auth.api.verifyTOTP({body: {code}, headers: request.headers});
  } catch (error) {
    const failure = recordTwoFactorFailure(key);
    const statusCode = (error as {statusCode?: unknown})?.statusCode;
    await audit({
      actor,
      action: 'admin.2fa.verify_failed',
      objectType: 'admin_2fa',
      objectId: actor,
      ipHash: hashIp(ip),
      detail: {
        factor: 'totp',
        status: typeof statusCode === 'number' ? statusCode : 401,
        context: 'disable',
        attempts: failure.attempts,
      },
    });
    if (failure.locked) {
      await audit({
        actor,
        action: 'admin.2fa.lockout',
        objectType: 'admin_2fa',
        objectId: actor,
        ipHash: hashIp(ip),
        detail: {
          factor: 'totp',
          failedAttempts: twoFactorPolicy.maxFailedAttempts,
          lockedUntil: new Date(failure.until).toISOString(),
        },
      });
    }
    return json({message: 'Codul nu este corect. 2FA nu a fost dezactivat.'}, 401);
  }

  clearTwoFactorFailures(key);
  const response = await forward(auth, request, server);
  if (response.ok) {
    await audit({
      actor,
      action: 'admin.2fa.disabled',
      objectType: 'admin_2fa',
      objectId: actor,
      ipHash: hashIp(ip),
    });
  }
  return response;
}

export function createAuthTwoFactorRoutes(auth: AuthLike | null) {
  if (!auth) {
    const unavailable = () => json({message: 'Autentificarea de administrare nu este configurată.'}, 503);
    return {
      '/api/auth/two-factor/enable': {POST: unavailable},
      '/api/auth/two-factor/verify-totp': {POST: unavailable},
      '/api/auth/two-factor/verify-backup-code': {POST: unavailable},
      '/api/auth/two-factor/generate-backup-codes': {POST: unavailable},
      '/api/auth/two-factor/disable': {POST: unavailable},
    };
  }
  return {
    '/api/auth/two-factor/enable': {
      POST: (request: Request, server?: IpServer | null) => forward(auth, request, server),
    },
    '/api/auth/two-factor/verify-totp': {
      POST: (request: Request, server?: IpServer | null) => verifyRequest(auth, request, server, 'totp'),
    },
    '/api/auth/two-factor/verify-backup-code': {
      POST: (request: Request, server?: IpServer | null) => verifyRequest(auth, request, server, 'backup_code'),
    },
    '/api/auth/two-factor/generate-backup-codes': {
      POST: (request: Request, server?: IpServer | null) => forward(auth, request, server),
    },
    '/api/auth/two-factor/disable': {
      POST: (request: Request, server?: IpServer | null) => disableRequest(auth, request, server),
    },
  };
}
