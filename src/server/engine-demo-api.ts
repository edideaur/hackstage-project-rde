import {createHash, timingSafeEqual} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {
  DEMO_SEED_DATASET,
  DEMO_SONG,
  isValidIsrc,
  normaliseIsrc,
  toUncountedResponse,
  validateDataset,
  type EngineDataset,
  type UncountedViewsResponse,
} from '../engine/youtube-groups';

const noStore = {'Cache-Control': 'no-store'};
const cacheTtlMs = 30_000;
const rateLimit = 30;
const rateWindowMs = 60_000;

function cacheDir() {
  return Bun.env.ENGINE_DEMO_CACHE_DIR?.trim() || resolve(process.cwd(), 'data/engine');
}

function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(data, {status, headers: {...noStore, ...headers}});
}

function sha256(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

function sameHash(left: string, right: string) {
  if (!/^[0-9a-f]{64}$/i.test(left) || !/^[0-9a-f]{64}$/i.test(right)) return false;
  const a = Buffer.from(left, 'hex');
  const b = Buffer.from(right, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

type TokenConfig = {plain: string[]; hashes: string[]};

function tokenConfig(): TokenConfig {
  const plain = [Bun.env.ENGINE_DEMO_TOKEN, Bun.env.ENGINE_DEMO_TOKENS]
    .filter((value): value is string => typeof value === 'string')
    .flatMap(value => value.split(','))
    .map(value => value.trim())
    .filter(Boolean);
  const hashes = (Bun.env.ENGINE_DEMO_TOKEN_HASHES ?? '')
    .split(',')
    .map(value => value.trim().toLowerCase())
    .filter(value => /^[0-9a-f]{64}$/.test(value));
  return {plain, hashes};
}

type AuthResult =
  | {ok: true; tokenId: string}
  | {ok: false; configured: boolean};

function authenticate(request: Request): AuthResult {
  const config = tokenConfig();
  const configured = config.plain.length > 0 || config.hashes.length > 0;
  const match = /^Bearer\s+(.+)$/i.exec(request.headers.get('authorization')?.trim() ?? '');
  if (!match) return {ok: false, configured};
  const token = match[1].trim();
  if (!token) return {ok: false, configured};

  const presented = sha256(token);
  const allowed = [
    ...config.plain.map(value => sha256(value)),
    ...config.hashes,
  ];
  const accepted = allowed.some(hash => sameHash(presented, hash));
  return accepted ? {ok: true, tokenId: presented} : {ok: false, configured};
}

type RateBucket = {count: number; resetAt: number};
const rateBuckets = new Map<string, RateBucket>();

function checkRate(tokenId: string) {
  const now = Date.now();
  const bucket = rateBuckets.get(tokenId);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(tokenId, {count: 1, resetAt: now + rateWindowMs});
    return {ok: true as const, remaining: rateLimit - 1};
  }
  if (bucket.count >= rateLimit) {
    return {ok: false as const, retryAfter: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))};
  }
  bucket.count += 1;
  return {ok: true as const, remaining: rateLimit - bucket.count};
}

const responseCache = new Map<string, {expiresAt: number; value: UncountedViewsResponse}>();

// Test hook: clears the TTL cache and the per-token rate buckets.
export function resetEngineDemoState() {
  responseCache.clear();
  rateBuckets.clear();
}

async function readDataset(isrc: string): Promise<EngineDataset | null> {
  const path = resolve(cacheDir(), `${isrc}.json`);
  try {
    const raw = await readFile(path, 'utf8');
    return validateDataset(JSON.parse(raw));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.warn(`Setul de date ${isrc} nu a putut fi citit: ${error instanceof Error ? error.message : String(error)}`);
    }
    // The demo song always has an in-code seed, so the members' card keeps
    // working when YouTube is unavailable and the disk cache is missing.
    return isrc === DEMO_SONG.isrc ? DEMO_SEED_DATASET : null;
  }
}

// Used by /api/earnings. It reads the same cache without the API token or rate
// limit because the members' session has already been checked there.
export async function loadUncountedViews(isrc: string): Promise<UncountedViewsResponse | null> {
  const normalised = normaliseIsrc(isrc);
  if (!isValidIsrc(normalised)) return null;
  const cached = responseCache.get(normalised);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const dataset = await readDataset(normalised);
  if (!dataset) return null;
  const value = toUncountedResponse(dataset);
  responseCache.set(normalised, {expiresAt: Date.now() + cacheTtlMs, value});
  return value;
}

async function uncountedViews(request: Request) {
  const auth = authenticate(request);
  if (!auth.ok) {
    return json(
      {message: auth.configured ? 'Token lipsă sau invalid.' : 'API-ul nu are niciun token configurat.'},
      401,
      {'WWW-Authenticate': 'Bearer'},
    );
  }

  const rate = checkRate(auth.tokenId);
  if (!rate.ok) {
    return json(
      {message: 'Prea multe cereri. Încearcă din nou peste puțin timp.'},
      429,
      {'Retry-After': String(rate.retryAfter)},
    );
  }

  const value = new URL(request.url).searchParams.get('isrc');
  if (!value?.trim()) return json({message: 'Lipsește parametrul isrc.'}, 400);
  const isrc = normaliseIsrc(value);
  if (!isValidIsrc(isrc)) return json({message: 'Codul ISRC nu are formatul corect.'}, 400);

  const response = await loadUncountedViews(isrc);
  if (!response) return json({message: 'Nu există date pentru acest ISRC.'}, 404);

  return json(response, 200, {
    'X-RateLimit-Limit': String(rateLimit),
    'X-RateLimit-Remaining': String(rate.remaining),
  });
}

export const engineDemoApiRoutes = {
  '/api/uncounted-views': {GET: uncountedViews},
};
