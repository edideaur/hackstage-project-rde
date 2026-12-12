import {afterAll, beforeEach, describe, expect, test} from 'bun:test';
import {DEMO_SEED_DATASET, DEMO_SONG, classifyUpload} from '../engine/youtube-groups';
import {engineDemoApiRoutes, loadUncountedViews, resetEngineDemoState} from './engine-demo-api';

const handler = engineDemoApiRoutes['/api/uncounted-views'].GET;
const endpoint = 'http://localhost/api/uncounted-views';
const validToken = 'member-a';
const originalToken = process.env.ENGINE_DEMO_TOKEN;
const originalTokens = process.env.ENGINE_DEMO_TOKENS;
const originalHashes = process.env.ENGINE_DEMO_TOKEN_HASHES;
const originalKey = process.env.YOUTUBE_API_KEY;

process.env.ENGINE_DEMO_TOKEN = `${validToken},member-b`;
delete process.env.ENGINE_DEMO_TOKENS;
delete process.env.ENGINE_DEMO_TOKEN_HASHES;
delete process.env.YOUTUBE_API_KEY;

function call(isrc?: string, token?: string) {
  const url = new URL(endpoint);
  if (isrc !== undefined) url.searchParams.set('isrc', isrc);
  const headers: Record<string, string> = {};
  if (token !== undefined) headers.Authorization = `Bearer ${token}`;
  return handler(new Request(url, {headers}));
}

function withoutToken() {
  return call(DEMO_SONG.isrc);
}

function withToken(token = validToken, isrc = DEMO_SONG.isrc) {
  return call(isrc, token);
}

beforeEach(() => {
  resetEngineDemoState();
});

afterAll(() => {
  if (originalToken === undefined) delete process.env.ENGINE_DEMO_TOKEN;
  else process.env.ENGINE_DEMO_TOKEN = originalToken;
  if (originalTokens === undefined) delete process.env.ENGINE_DEMO_TOKENS;
  else process.env.ENGINE_DEMO_TOKENS = originalTokens;
  if (originalHashes === undefined) delete process.env.ENGINE_DEMO_TOKEN_HASHES;
  else process.env.ENGINE_DEMO_TOKEN_HASHES = originalHashes;
  if (originalKey === undefined) delete process.env.YOUTUBE_API_KEY;
  else process.env.YOUTUBE_API_KEY = originalKey;
});

describe('GET /api/uncounted-views auth', () => {
  test('exposes read-only routes only', () => {
    expect(Object.keys(engineDemoApiRoutes['/api/uncounted-views'])).toEqual(['GET']);
  });

  test('returns 401 without a bearer token', async () => {
    const response = await withoutToken();
    expect(response.status).toBe(401);
    expect(response.headers.get('www-authenticate')).toBe('Bearer');
    const body = await response.json() as {message: string};
    expect(body.message).toContain('Token');
  });

  test('returns 401 for a wrong token', async () => {
    const response = await withToken('not-a-member-token');
    expect(response.status).toBe(401);
  });

  test('accepts any token from the comma-separated allowlist', async () => {
    expect((await withToken('member-a')).status).toBe(200);
    expect((await withToken('member-b')).status).toBe(200);
  });

  test('accepts a sha256 token hash', async () => {
    const token = 'hashed-member';
    process.env.ENGINE_DEMO_TOKEN = '';
    process.env.ENGINE_DEMO_TOKEN_HASHES = await hash(token);
    try {
      expect((await withToken(token)).status).toBe(200);
      expect((await withToken('other')).status).toBe(401);
    } finally {
      process.env.ENGINE_DEMO_TOKEN = `${validToken},member-b`;
      delete process.env.ENGINE_DEMO_TOKEN_HASHES;
    }
  });
});

async function hash(value: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
  return [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

describe('GET /api/uncounted-views validation', () => {
  test('returns 400 when isrc is missing', async () => {
    const response = await call(undefined, validToken);
    expect(response.status).toBe(400);
  });

  test('returns 400 for a malformed isrc', async () => {
    const response = await withToken(validToken, '../../etc/passwd');
    expect(response.status).toBe(400);
  });

  test('returns 404 for an unknown isrc', async () => {
    const response = await withToken(validToken, 'ROAAA2600001');
    expect(response.status).toBe(404);
  });
});

describe('GET /api/uncounted-views response', () => {
  test('returns the grouped demo dataset from cache with no YouTube key', async () => {
    const response = await withToken();
    expect(response.status).toBe(200);
    const body = await response.json() as Record<string, unknown>;

    expect(body.isrc).toBe(DEMO_SONG.isrc);
    expect(body.source).toBe('cache');
    expect(body.illustrative).toBe(true);
    expect(body.asOf).toBe(DEMO_SEED_DATASET.asOf);

    const groups = body.groups as Array<{type: string; uploads: number; views: number}>;
    const uploads = body.uploads as Array<{uploadId: string; group: string; views: number}>;
    expect(groups.length).toBe(5);
    expect(groups.reduce((total, group) => total + group.uploads, 0)).toBe(uploads.length);
    expect(groups.reduce((total, group) => total + group.views, 0)).toBe(body.totalViews as number);

    const official = groups.filter(group => group.type === 'official').reduce((total, group) => total + group.views, 0);
    expect(body.estimatedUncountedViews).toBe((body.totalViews as number) - official);
    expect(body.estimatedUncountedViews).toBeGreaterThan(0);
  });

  test('returns a seed response for the demo song when the cache is unavailable', async () => {
    const previous = process.env.ENGINE_DEMO_CACHE_DIR;
    process.env.ENGINE_DEMO_CACHE_DIR = '/tmp/opencode/engine-demo-missing-cache';
    resetEngineDemoState();
    try {
      const response = await withToken();
      expect(response.status).toBe(200);
      const body = await response.json() as {illustrative: boolean; source: string};
      expect(body.illustrative).toBe(true);
      expect(body.source).toBe('cache');
      expect((await loadUncountedViews(DEMO_SONG.isrc))?.isrc).toBe(DEMO_SONG.isrc);
    } finally {
      if (previous === undefined) delete process.env.ENGINE_DEMO_CACHE_DIR;
      else process.env.ENGINE_DEMO_CACHE_DIR = previous;
      resetEngineDemoState();
    }
  });

  test('does not expose confidential fields', async () => {
    const response = await withToken();
    const body = await response.json() as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual([
      'asOf', 'estimatedUncountedViews', 'fetchedAt', 'groups', 'illustrative',
      'isrc', 'song', 'source', 'totalViews', 'uploads',
    ]);

    const forbiddenKey = /token|secret|password|authorization|email|contract/i;
    const forbiddenValue = /@|contract\s|token|bearer\s/i;
    const inspect = (value: unknown, path: string) => {
      if (Array.isArray(value)) {
        value.forEach((item, index) => inspect(item, `${path}[${index}]`));
        return;
      }
      if (!value || typeof value !== 'object') {
        if (typeof value === 'string') expect(forbiddenValue.test(value), `${path} leaks a value`).toBe(false);
        return;
      }
      for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
        expect(forbiddenKey.test(key), `${path}.${key} is a confidential key`).toBe(false);
        inspect(child, `${path}.${key}`);
      }
    };
    inspect(body, 'body');
  });
});

describe('GET /api/uncounted-views rate limit', () => {
  test('allows 30 requests per token per minute and then returns 429', async () => {
    const token = 'member-b';
    for (let index = 0; index < 30; index += 1) {
      const response = await withToken(token);
      expect(response.status).toBe(200);
      expect(response.headers.get('x-ratelimit-remaining')).toBe(String(29 - index));
    }
    const blocked = await withToken(token);
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
    // Another member still has their own bucket.
    expect((await withToken(validToken)).status).toBe(200);
  });
});

describe('deterministic grouping rules', () => {
  test('separates official channels from lyric, edit, reupload and other uploads', () => {
    expect(classifyUpload({title: 'Visele | Official Video', channel: 'Irina Rimes'}, DEMO_SONG)).toBe('official');
    expect(classifyUpload({title: 'Visele', channel: 'Irina Rimes - Topic'}, DEMO_SONG)).toBe('official');
    expect(classifyUpload({title: 'Visele (Versuri)', channel: 'Versuri RO'}, DEMO_SONG)).toBe('lyric');
    expect(classifyUpload({title: 'Visele (Sped Up)', channel: 'Speed RO'}, DEMO_SONG)).toBe('sped-up-edit');
    expect(classifyUpload({title: 'Visele', channel: 'Music Romania'}, DEMO_SONG)).toBe('reupload');
    expect(classifyUpload({title: 'Altceva', channel: 'Random Channel'}, DEMO_SONG)).toBe('other');
  });

  test('the seed totals add up per group', () => {
    const uploads = DEMO_SEED_DATASET.uploads;
    const official = uploads.filter(upload => upload.group === 'official');
    expect(DEMO_SEED_DATASET.groups.find(group => group.type === 'official')?.views)
      .toBe(official.reduce((total, upload) => total + upload.views, 0));
    expect(DEMO_SEED_DATASET.totalViews).toBe(uploads.reduce((total, upload) => total + upload.views, 0));
  });
});
