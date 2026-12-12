import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {closeDatabase, ensureDatabase, type Database} from './db';

// Test harness: every suite gets its own throwaway PGLite database in a temp
// directory and (optionally) its own server process on a random port, so tests
// are offline, need no API keys and never touch data/quorum-db.

const root = join(import.meta.dir, '..', '..');

// Variables that would make the server talk to the outside world or to a
// developer's real database are always overridden, even if a .env sets them.
const isolatedEnv: Record<string, string> = {
  DATABASE_URL: '',
  LLM_API_URL: '',
  LLM_API_KEY: '',
  LLM_MODEL: '',
  ENGINE_API_URL: '',
  ENGINE_API_TOKEN: '',
  SENTRY_DSN: '',
  ESIGN_PROVIDER: '',
  ESIGN_API_URL: '',
  ESIGN_API_KEY: '',
  ESIGN_WEBHOOK_SECRET: '',
  ESIGN_MOCK: '',
  GALLERY_LOGIN_EMAIL: '',
  GALLERY_LOGIN_PASSWORD_HASH: '',
  BETTER_AUTH_SECRET: '',
  BETTER_AUTH_URL: '',
  HOST: '127.0.0.1',
  PORT: '0',
  NODE_ENV: 'development',
  // The suite makes many requests from one address; per-route limits are
  // covered by unit tests in src/server/security.test.ts instead.
  SECURITY_RATE_LIMITS: 'off',
};

export const demoAdmin = {email: 'demo@everyday.gallery', password: 'gallery-preview'};

export type TestDatabase = {
  dir: string;
  cleanup: () => void;
};

// Creates the schema and the seed content, optionally runs fixture SQL, then
// closes the database so a server process can open the same directory.
export async function createTestDatabase(options: {fixtureSql?: string} = {}): Promise<TestDatabase> {
  const dir = mkdtempSync(join(tmpdir(), 'quorum-test-db-'));
  const previous = Bun.env.PGLITE_DATA_DIR;
  const previousUrl = Bun.env.DATABASE_URL;
  Bun.env.PGLITE_DATA_DIR = dir;
  Bun.env.DATABASE_URL = '';
  try {
    const db = await ensureDatabase();
    if (options.fixtureSql) await db.exec(options.fixtureSql);
    await closeDatabase();
  } finally {
    if (previous === undefined) delete Bun.env.PGLITE_DATA_DIR;
    else Bun.env.PGLITE_DATA_DIR = previous;
    if (previousUrl === undefined) delete Bun.env.DATABASE_URL;
    else Bun.env.DATABASE_URL = previousUrl;
  }
  return {dir, cleanup: () => rmSync(dir, {recursive: true, force: true})};
}

// Opens the schema + seed in-process for pure database tests. Close it with
// the returned cleanup.
export async function openTestDatabase(): Promise<{db: Database; cleanup: () => Promise<void>}> {
  const dir = mkdtempSync(join(tmpdir(), 'quorum-test-db-'));
  const previous = Bun.env.PGLITE_DATA_DIR;
  const previousUrl = Bun.env.DATABASE_URL;
  Bun.env.PGLITE_DATA_DIR = dir;
  Bun.env.DATABASE_URL = '';
  const db = await ensureDatabase();
  return {
    db,
    async cleanup() {
      await closeDatabase();
      if (previous === undefined) delete Bun.env.PGLITE_DATA_DIR;
      else Bun.env.PGLITE_DATA_DIR = previous;
      if (previousUrl === undefined) delete Bun.env.DATABASE_URL;
      else Bun.env.DATABASE_URL = previousUrl;
      rmSync(dir, {recursive: true, force: true});
    },
  };
}

export type ApiResponse<T = any> = {
  status: number;
  headers: Headers;
  body: T;
  text: string;
};

type RequestOptions = {
  json?: unknown;
  body?: string;
  headers?: Record<string, string>;
  // Skip the shared cookie jar, to act as an anonymous caller.
  anonymous?: boolean;
};

// A tiny HTTP client with its own cookie jar, so one client is one signed-in
// person. The route guard reads the literal path of every call below.
export class TestClient {
  private cookies = new Map<string, string>();

  constructor(readonly baseUrl: string) {}

  private async send(method: string, path: string, options: RequestOptions = {}): Promise<ApiResponse> {
    const headers = new Headers(options.headers);
    if (method !== 'GET' && method !== 'HEAD' && !headers.has('Origin')) headers.set('Origin', this.baseUrl);
    if (options.json !== undefined) headers.set('Content-Type', 'application/json');
    if (!options.anonymous && this.cookies.size > 0) {
      headers.set('Cookie', this.cookieHeader());
    }
    const response = await fetch(new URL(path, this.baseUrl), {
      method,
      headers,
      body: options.json !== undefined ? JSON.stringify(options.json) : options.body,
      redirect: 'manual',
    });
    if (!options.anonymous) this.remember(response);
    const text = await response.text();
    let body: unknown = text;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      // not JSON (HTML, plain text)
    }
    return {status: response.status, headers: response.headers, body, text};
  }

  private remember(response: Response) {
    for (const header of response.headers.getSetCookie()) {
      const [pair] = header.split(';');
      const index = pair.indexOf('=');
      if (index < 0) continue;
      const key = pair.slice(0, index).trim();
      const value = pair.slice(index + 1).trim();
      const expired = /max-age=0/i.test(header) || value === '';
      if (expired) this.cookies.delete(key);
      else this.cookies.set(key, value);
    }
  }

  get(path: string, options?: RequestOptions) {
    return this.send('GET', path, options);
  }
  post(path: string, options?: RequestOptions) {
    return this.send('POST', path, options);
  }
  put(path: string, options?: RequestOptions) {
    return this.send('PUT', path, options);
  }
  delete(path: string, options?: RequestOptions) {
    return this.send('DELETE', path, options);
  }

  // The Cookie header this client would send, for replaying a token.
  cookieHeader() {
    return [...this.cookies].map(([key, value]) => `${key}=${value}`).join('; ');
  }

  // A new client with no cookies against the same server.
  fresh() {
    return new TestClient(this.baseUrl);
  }

  // Starts a member session the way the join form does.
  async joinAsMember(name = 'Ana Test', societies: string[] = ['upfr']) {
    const response = await this.post('/api/member/session', {
      json: {name, consent: true, societies},
    });
    if (response.status !== 200) throw new Error(`Could not join: ${response.text}`);
    return response.body as {member: {id: string; name: string}; memberships: unknown[]};
  }

  // Signs in as the local demo operator (development mode only).
  async signInAsAdmin() {
    const response = await this.post('/api/auth/sign-in/email', {json: demoAdmin});
    if (response.status !== 200) throw new Error(`Admin sign-in failed: ${response.text}`);
  }
}

export type TestServer = {
  url: string;
  client: TestClient;
  logs: () => string;
  stop: () => Promise<void>;
};

export async function startTestServer(options: {
  fixtureSql?: string;
  env?: Record<string, string>;
} = {}): Promise<TestServer> {
  const database = await createTestDatabase({fixtureSql: options.fixtureSql});
  const proc = Bun.spawn([process.execPath, './server.ts'], {
    cwd: root,
    env: {...process.env, ...isolatedEnv, ...options.env, PGLITE_DATA_DIR: database.dir},
    stdout: 'pipe',
    stderr: 'pipe',
  });

  let output = '';
  const decoder = new TextDecoder();
  const pump = async (stream: ReadableStream<Uint8Array>) => {
    for await (const chunk of stream) output += decoder.decode(chunk);
  };
  void pump(proc.stdout);
  void pump(proc.stderr);

  const stop = async () => {
    proc.kill();
    await proc.exited;
    database.cleanup();
  };

  const deadline = Date.now() + 30_000;
  let url: string | undefined;
  while (Date.now() < deadline) {
    url = output.match(/listening on (http:\/\/\S+?)\/?\s/)?.[1];
    if (url) break;
    if (proc.exitCode !== null) break;
    await Bun.sleep(50);
  }
  if (!url) {
    await stop();
    throw new Error(`Test server did not start:\n${output}`);
  }

  return {url, client: new TestClient(url), logs: () => output, stop};
}
