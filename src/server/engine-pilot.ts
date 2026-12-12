import {createHash, randomUUID} from 'node:crypto';
import {getDatabase, type Database} from './db';

// EDI-67: the members' app talks to the tracking engine's pilot catalogue.
//
// The app never stores earnings. It keeps a consent link (engine_link), exchanges
// the server-to-server engine credential for a short-lived token scoped to one
// member, calls GET /api/member-earnings and keeps the response only in a small
// in-memory cache (60 s fresh, 24 h for a clearly labelled stale fallback).

export type EarningRow = {
  society: string;
  song: string;
  amount: number;
  status?: string;
};

export type EarningsSnapshot = {
  connected: boolean;
  isMock: boolean;
  degraded: boolean;
  stale: boolean;
  cached: boolean;
  needsReconnect: boolean;
  engineConfigured: boolean;
  source: 'engine' | 'cache' | 'mock' | 'none';
  asOf: string;
  currency: string;
  total: number;
  rows: EarningRow[];
  missingSocieties: string[];
  note: string;
  formulaUrl: string;
};

export type ConnectResult =
  | {ok: true; connected: true; mode: 'engine' | 'mock'; scopes: string[]; expiresAt: string}
  | {ok: false; status: number; message: string};

class EngineUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EngineUnavailableError';
  }
}

class EngineAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EngineAuthError';
  }
}

const mockEarnings: EarningsSnapshot = {
  connected: false,
  isMock: true,
  degraded: false,
  stale: false,
  cached: false,
  needsReconnect: false,
  engineConfigured: false,
  source: 'mock',
  asOf: new Date().toISOString().slice(0, 10),
  currency: 'RON',
  total: 2510,
  rows: [
    {society: 'UPFR', song: 'Piesa demonstrativă', amount: 1240, status: 'estimate'},
    {society: 'UCMR-ADA', song: 'Piesa demonstrativă', amount: 860, status: 'estimate'},
    {society: 'CREDIDAM', song: 'Piesa demonstrativă', amount: 410, status: 'estimate'},
  ],
  missingSocieties: [],
  note: 'Date demonstrative până la conectarea motorului de urmărire. Nu sunt sume confirmate de societate.',
  formulaUrl: '/members/earnings#formula',
};

type CacheEntry = {expiresAt: number; staleUntil: number; value: EarningsSnapshot};
type TokenEntry = {token: string; expiresAt: number};

const earningsCache = new Map<string, CacheEntry>();
const tokenCache = new Map<string, TokenEntry>();

// Test hook: clears every in-memory cache. The app DB is never touched.
export function resetEnginePilotState() {
  earningsCache.clear();
  tokenCache.clear();
}

export function engineConfigured(): boolean {
  return Boolean(Bun.env.ENGINE_API_URL?.trim());
}

function baseUrl() {
  return Bun.env.ENGINE_API_URL?.trim() || '';
}

function masterToken() {
  return Bun.env.ENGINE_API_TOKEN?.trim() || '';
}

export function earningsCacheTtlMs() {
  const raw = Number(Bun.env.ENGINE_EARNINGS_CACHE_TTL_MS ?? 60_000);
  return Number.isFinite(raw) && raw >= 0 ? raw : 60_000;
}

function staleTtlMs() {
  const raw = Number(Bun.env.ENGINE_EARNINGS_STALE_TTL_MS ?? 24 * 60 * 60 * 1000);
  return Number.isFinite(raw) && raw >= 0 ? raw : 24 * 60 * 60 * 1000;
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

function disconnectedSnapshot(): EarningsSnapshot {
  return {
    ...mockEarnings,
    connected: false,
    isMock: false,
    engineConfigured: engineConfigured(),
    source: 'none',
    total: 0,
    rows: [],
    note: 'Conectează motorul de urmărire ca să vezi estimarea pentru piesele tale. Fără conexiune nu afișăm sume.',
  };
}

function mockSnapshot(connected: boolean, note = mockEarnings.note): EarningsSnapshot {
  return {
    ...mockEarnings,
    connected,
    degraded: false,
    engineConfigured: engineConfigured(),
    note,
  };
}

function normaliseEarnings(raw: unknown): EarningsSnapshot {
  const data = (raw && typeof raw === 'object' ? raw : {}) as {
    asOf?: unknown;
    currency?: unknown;
    total?: unknown;
    rows?: unknown;
    missingSocieties?: unknown;
  };
  const rows: EarningRow[] = [];
  if (Array.isArray(data.rows)) {
    for (const entry of data.rows) {
      if (!entry || typeof entry !== 'object') continue;
      const row = entry as Record<string, unknown>;
      if (typeof row.society !== 'string' || typeof row.song !== 'string') continue;
      const amount = Number(row.amount);
      if (!Number.isFinite(amount)) continue;
      rows.push({
        society: row.society.slice(0, 80),
        song: row.song.slice(0, 160),
        amount,
        ...(typeof row.status === 'string' ? {status: row.status.slice(0, 40)} : {}),
      });
    }
  }
  const missing = Array.isArray(data.missingSocieties)
    ? [...new Set(data.missingSocieties.filter((value): value is string => typeof value === 'string'))].slice(0, 20)
    : [];
  const total = typeof data.total === 'number' && Number.isFinite(data.total)
    ? data.total
    : rows.reduce((sum, row) => sum + row.amount, 0);

  return {
    connected: true,
    isMock: false,
    degraded: false,
    stale: false,
    cached: false,
    needsReconnect: false,
    engineConfigured: true,
    source: 'engine',
    asOf: typeof data.asOf === 'string' && data.asOf.trim() ? data.asOf.slice(0, 40) : today(),
    currency: typeof data.currency === 'string' && data.currency.trim() ? data.currency.slice(0, 8) : 'RON',
    total,
    rows,
    missingSocieties: missing,
    note: 'Estimare din datele de monitorizare. Nu este o sumă confirmată de societate.',
    formulaUrl: '/members/earnings#formula',
  };
}

async function exchangeScopedToken(memberId: string): Promise<{token: string; expiresAt: string; scopes: string[]}> {
  if (!engineConfigured()) throw new EngineUnavailableError('engine_not_configured');
  const cached = tokenCache.get(memberId);
  if (cached && cached.expiresAt > Date.now() + 5_000) {
    return {token: cached.token, expiresAt: new Date(cached.expiresAt).toISOString(), scopes: ['earnings:read']};
  }

  let response: Response;
  try {
    response = await fetch(new URL('/api/engine/session', baseUrl()), {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(masterToken() ? {Authorization: `Bearer ${masterToken()}`} : {}),
      },
      body: JSON.stringify({memberId, scopes: ['earnings:read']}),
      signal: AbortSignal.timeout(8_000),
    });
  } catch (error) {
    throw new EngineUnavailableError(error instanceof Error ? error.message : 'engine_unreachable');
  }
  if (!response.ok) throw new EngineUnavailableError(`token_http_${response.status}`);

  const data = await response.json() as {token?: unknown; expiresAt?: unknown; scopes?: unknown};
  if (typeof data.token !== 'string' || data.token.trim() === '') {
    throw new EngineUnavailableError('token_missing');
  }
  const parsed = typeof data.expiresAt === 'string' ? Date.parse(data.expiresAt) : Number.NaN;
  const expiresAt = Number.isFinite(parsed) ? parsed : Date.now() + 5 * 60 * 1000;
  tokenCache.set(memberId, {token: data.token, expiresAt});
  const scopes = Array.isArray(data.scopes)
    ? data.scopes.filter((scope): scope is string => typeof scope === 'string')
    : ['earnings:read'];
  return {token: data.token, expiresAt: new Date(expiresAt).toISOString(), scopes};
}

async function fetchEngineEarnings(memberId: string): Promise<EarningsSnapshot> {
  if (!engineConfigured()) throw new EngineUnavailableError('engine_not_configured');
  const {token} = await exchangeScopedToken(memberId);
  let response: Response;
  try {
    response = await fetch(new URL('/api/member-earnings', baseUrl()), {
      headers: {Accept: 'application/json', Authorization: `Bearer ${token}`},
      signal: AbortSignal.timeout(8_000),
    });
  } catch (error) {
    throw new EngineUnavailableError(error instanceof Error ? error.message : 'engine_unreachable');
  }
  if (response.status === 401 || response.status === 403) {
    throw new EngineAuthError(`engine_http_${response.status}`);
  }
  if (!response.ok) throw new EngineUnavailableError(`engine_http_${response.status}`);
  return normaliseEarnings(await response.json());
}

export async function activeEngineLink(memberId: string, db?: Database) {
  const client = db ?? await getDatabase();
  const rows = await client.query<{member_id: string; connected_at: string; token_expires_at: string | null}>(
    'SELECT member_id, connected_at, token_expires_at FROM engine_link WHERE member_id = $1 AND revoked_at IS NULL LIMIT 1',
    [memberId],
  );
  return rows[0] ?? null;
}

export async function connectEngineLink(memberId: string, db?: Database): Promise<ConnectResult> {
  const client = db ?? await getDatabase();
  let token: string;
  let expiresAt: string;
  let scopes: string[];
  let mode: 'engine' | 'mock';
  if (engineConfigured()) {
    try {
      const exchanged = await exchangeScopedToken(memberId);
      token = exchanged.token;
      expiresAt = exchanged.expiresAt;
      scopes = exchanged.scopes;
      mode = 'engine';
    } catch (error) {
      console.warn('engine token exchange failed', error instanceof Error ? error.message : error);
      return {
        ok: false,
        status: 502,
        message: 'Motorul de urmărire nu poate fi conectat acum. Încearcă din nou mai târziu.',
      };
    }
  } else {
    // Offline demo: a synthetic link lets the UI show connect/disconnect, but
    // the data stays clearly labelled mock and no token leaves the process.
    token = `demo-${randomUUID()}`;
    expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    scopes = ['earnings:read'];
    mode = 'mock';
  }

  await client.query(`
    INSERT INTO engine_link (member_id, token_hash, connected_at, token_expires_at, revoked_at)
    VALUES ($1, $2, now(), $3, NULL)
    ON CONFLICT (member_id) DO UPDATE SET
      token_hash = EXCLUDED.token_hash,
      connected_at = now(),
      token_expires_at = EXCLUDED.token_expires_at,
      revoked_at = NULL
  `, [memberId, hashToken(token), expiresAt]);
  earningsCache.delete(memberId);
  tokenCache.set(memberId, {token, expiresAt: Date.parse(expiresAt)});

  return {ok: true, connected: true, mode, scopes, expiresAt};
}

export async function disconnectEngineLink(memberId: string, db?: Database): Promise<boolean> {
  const client = db ?? await getDatabase();
  const rows = await client.query<{member_id: string}>(`
    UPDATE engine_link SET revoked_at = now()
    WHERE member_id = $1 AND revoked_at IS NULL
    RETURNING member_id
  `, [memberId]);
  earningsCache.delete(memberId);
  tokenCache.delete(memberId);
  return rows.length > 0;
}

// Fresh cache is returned without a network call; an expired entry stays around
// only for the stale fallback when the engine is down. Nothing here is persisted.
export async function memberEarnings(memberId: string, db?: Database): Promise<EarningsSnapshot> {
  const client = db ?? await getDatabase();
  const link = await activeEngineLink(memberId, client);
  if (!link) return disconnectedSnapshot();

  if (!engineConfigured()) {
    return mockSnapshot(true, 'Motorul de urmărire nu este configurat în această instalare. Datele afișate sunt demonstrative, nu sume confirmate.');
  }

  const now = Date.now();
  const cached = earningsCache.get(memberId);
  if (cached && cached.expiresAt > now) {
    return {...cached.value, connected: true, cached: true, stale: false, source: 'cache'};
  }

  try {
    const snapshot = await fetchEngineEarnings(memberId);
    earningsCache.set(memberId, {
      expiresAt: now + earningsCacheTtlMs(),
      staleUntil: now + staleTtlMs(),
      value: snapshot,
    });
    return snapshot;
  } catch (error) {
    if (error instanceof EngineAuthError) {
      // The scoped token expired or was revoked. Drop the link and ask the
      // member to reconnect instead of silently showing old numbers.
      await client.query('UPDATE engine_link SET revoked_at = now() WHERE member_id = $1 AND revoked_at IS NULL', [memberId]);
      earningsCache.delete(memberId);
      tokenCache.delete(memberId);
      return {
        ...disconnectedSnapshot(),
        needsReconnect: true,
        note: 'Conexiunea cu motorul de urmărire a expirat. Reconectează motorul ca să vezi estimarea actuală.',
      };
    }

    const stale = earningsCache.get(memberId);
    if (stale && stale.staleUntil > now) {
      return {
        ...stale.value,
        connected: true,
        cached: true,
        stale: true,
        degraded: true,
        source: 'cache',
        note: `Motorul de urmărire este temporar indisponibil. Afișăm ultima estimare primită (${stale.value.asOf}), nu o sumă confirmată.`,
      };
    }

    return {
      ...mockSnapshot(true, 'Motorul de urmărire este temporar indisponibil. Afișăm date demonstrative, nu estimarea ta reală. Încearcă din nou mai târziu.'),
      degraded: true,
      needsReconnect: false,
    };
  }
}
