import {createHash, randomBytes} from 'node:crypto';

// Security layer for the Bun server (EDI-60): response headers, in-memory
// rate limits with sign-in lockout, and a CSRF guard for state-changing
// requests. Nothing here logs request data, cookies, tokens or env values.

const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);
const minute = 60_000;

// ---------------------------------------------------------------------------
// Security headers
// ---------------------------------------------------------------------------

export type HeaderOptions = {
  production: boolean;
  /** Extra origins the browser may call (error reporting, etc.), e.g. https://sentry.example. */
  connectSrc?: string[];
  /** Extra sources permitted for audio and video playback. */
  mediaSrc?: string[];
};

// Frontend error reporting (sentry/frontend.ts) posts to this origin.
const defaultConnectSrc = ['https://rustrak.edideaur.works'];

export function buildSecurityHeaders({production, connectSrc = [], mediaSrc}: HeaderOptions): Record<string, string> {
  const connect = ["'self'", ...defaultConnectSrc, ...connectSrc];
  // Astryx/StyleX inject style rules at runtime, so inline styles must stay
  // allowed. Scripts are bundled files only in production; the dev server
  // needs inline scripts and a websocket for hot reload.
  const directives = [
    "default-src 'self'",
    production ? "script-src 'self'" : "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${(production ? connect : [...connect, 'ws:', 'wss:']).join(' ')}`,
    ...(mediaSrc?.length ? [`media-src 'self' ${mediaSrc.join(' ')}`] : []),
    "manifest-src 'self'",
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  const headers: Record<string, string> = {
    'Content-Security-Policy': directives.join('; '),
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(self), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
  };
  if (production) headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
  return headers;
}

function withHeaders(response: Response, extra: Record<string, string>) {
  const missing = Object.entries(extra).filter(([name]) => !response.headers.has(name));
  if (missing.length === 0) return response;
  try {
    for (const [name, value] of missing) response.headers.set(name, value);
    return response;
  } catch {
    // Headers of fetched, redirect and static responses are immutable.
    const headers = new Headers(response.headers);
    for (const [name, value] of missing) headers.set(name, value);
    return new Response(response.body, {status: response.status, statusText: response.statusText, headers});
  }
}

// ---------------------------------------------------------------------------
// Sliding-window rate limiter and failure lockout (in memory, per process)
// ---------------------------------------------------------------------------

export type RateDecision = {allowed: boolean; remaining: number; retryAfterMs: number};

export class SlidingWindowLimiter {
  private hits = new Map<string, number[]>();

  constructor(private now: () => number = Date.now, private maxKeys = 20_000) {}

  check(key: string, limit: number, windowMs: number): RateDecision {
    const now = this.now();
    const recent = (this.hits.get(key) ?? []).filter(time => time > now - windowMs);
    if (recent.length >= limit) {
      this.hits.set(key, recent);
      return {allowed: false, remaining: 0, retryAfterMs: Math.max(recent[0]! + windowMs - now, 1)};
    }
    recent.push(now);
    this.hits.set(key, recent);
    if (this.hits.size > this.maxKeys) this.sweep(now, windowMs);
    return {allowed: true, remaining: limit - recent.length, retryAfterMs: 0};
  }

  private sweep(now: number, windowMs: number) {
    for (const [key, times] of this.hits) {
      if (times.length === 0 || times[times.length - 1]! <= now - windowMs) this.hits.delete(key);
    }
    // Still over budget (a flood of distinct keys): drop the oldest half.
    if (this.hits.size > this.maxKeys) {
      let drop = Math.ceil(this.hits.size / 2);
      for (const key of this.hits.keys()) {
        if (drop-- <= 0) break;
        this.hits.delete(key);
      }
    }
  }

  get size() {
    return this.hits.size;
  }
}

export class FailureLockout {
  private failures = new Map<string, number[]>();
  private lockedUntil = new Map<string, number>();

  constructor(
    private options: {maxFailures: number; windowMs: number; lockMs: number},
    private now: () => number = Date.now,
  ) {}

  /** Milliseconds until the key may try again; 0 when it is not locked. */
  lockedFor(key: string) {
    const until = this.lockedUntil.get(key);
    if (until === undefined) return 0;
    const left = until - this.now();
    if (left <= 0) {
      this.lockedUntil.delete(key);
      return 0;
    }
    return left;
  }

  fail(key: string) {
    const now = this.now();
    const recent = (this.failures.get(key) ?? []).filter(time => time > now - this.options.windowMs);
    recent.push(now);
    if (recent.length >= this.options.maxFailures) {
      this.lockedUntil.set(key, now + this.options.lockMs);
      this.failures.delete(key);
    } else {
      this.failures.set(key, recent);
    }
    if (this.failures.size + this.lockedUntil.size > 20_000) this.sweep(now);
  }

  reset(key: string) {
    this.failures.delete(key);
  }

  private sweep(now: number) {
    for (const [key, times] of this.failures) {
      if (times[times.length - 1]! <= now - this.options.windowMs) this.failures.delete(key);
    }
    for (const [key, until] of this.lockedUntil) if (until <= now) this.lockedUntil.delete(key);
  }
}

// ---------------------------------------------------------------------------
// CSRF guard
// ---------------------------------------------------------------------------

export type CsrfResult = {ok: true} | {ok: false; reason: string};

/**
 * Rejects cross-site state-changing requests. Browsers always send `Origin`
 * on cross-origin POST/PUT/PATCH/DELETE and `Sec-Fetch-Site` on modern
 * engines; requests with neither header come from non-browser clients (curl,
 * the engine API), which cannot ride a victim's cookies, so they pass.
 */
export function checkCsrf(request: Request, allowedOrigins: ReadonlySet<string>): CsrfResult {
  if (safeMethods.has(request.method)) return {ok: true};

  const origin = request.headers.get('origin');
  const fetchSite = request.headers.get('sec-fetch-site');
  const ownHost = request.headers.get('host') ?? new URL(request.url).host;

  let originAllowed = false;
  if (origin !== null) {
    try {
      const parsed = new URL(origin);
      originAllowed = allowedOrigins.has(parsed.origin) || parsed.host === ownHost;
    } catch {
      originAllowed = false; // "null" and malformed origins
    }
    if (!originAllowed) return {ok: false, reason: 'origin'};
  }
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none' && !originAllowed) {
    return {ok: false, reason: 'fetch-site'};
  }
  return {ok: true};
}

// ---------------------------------------------------------------------------
// Per-route rate limits
// ---------------------------------------------------------------------------

export type RateRule = {
  name: string;
  methods: readonly string[];
  /** Exact pathname, or a prefix when it ends with `/`. */
  path: string;
  scope: 'ip' | 'session';
  limit: number;
  windowMs: number;
};

const writes = ['POST', 'PUT', 'PATCH', 'DELETE'] as const;

/**
 * Paths that authenticate the caller by a shared secret or signature instead of
 * a cookie (so a browser cannot ride a member session across origins). They skip
 * the Origin/Sec-Fetch-Site check but keep rate limits and response headers.
 */
export const csrfExemptPaths = ['/api/email/webhook'] as const;

// Keep this table in sync with docs/security.md.
export const rateRules: readonly RateRule[] = [
  {name: 'member-session', methods: ['POST'], path: '/api/member/session', scope: 'ip', limit: 30, windowMs: 10 * minute},
  {name: 'demo-session', methods: ['POST'], path: '/api/demo/start', scope: 'ip', limit: 30, windowMs: 10 * minute},
  {name: 'ask-session', methods: ['POST'], path: '/api/ask', scope: 'session', limit: 40, windowMs: 10 * minute},
  {name: 'ask-ip', methods: ['POST'], path: '/api/ask', scope: 'ip', limit: 300, windowMs: 10 * minute},
  {name: 'backing-session', methods: ['PUT', 'DELETE'], path: '/api/member/backing', scope: 'session', limit: 60, windowMs: minute},
  {name: 'backing-ip', methods: ['PUT', 'DELETE'], path: '/api/member/backing', scope: 'ip', limit: 300, windowMs: minute},
  {name: 'intention-session', methods: ['PUT', 'DELETE'], path: '/api/member/intention', scope: 'session', limit: 60, windowMs: minute},
  {name: 'intention-ip', methods: ['PUT', 'DELETE'], path: '/api/member/intention', scope: 'ip', limit: 300, windowMs: minute},
  {name: 'proof-session', methods: ['POST'], path: '/api/member/membership-proof', scope: 'session', limit: 10, windowMs: 10 * minute},
  {name: 'proof-ip', methods: ['POST'], path: '/api/member/membership-proof', scope: 'ip', limit: 40, windowMs: 10 * minute},
  {name: 'email-unsubscribe', methods: ['GET', 'POST'], path: '/api/email/unsubscribe', scope: 'ip', limit: 60, windowMs: 10 * minute},
  {name: 'admin-sign-in', methods: ['POST'], path: '/api/auth/sign-in/', scope: 'ip', limit: 20, windowMs: 15 * minute},
  {name: 'admin-two-factor', methods: ['POST'], path: '/api/auth/two-factor/', scope: 'ip', limit: 20, windowMs: 15 * minute},
  {name: 'api-writes', methods: writes, path: '/api/', scope: 'ip', limit: 600, windowMs: minute},
  {name: 'api-all', methods: ['GET', 'HEAD', ...writes], path: '/api/', scope: 'ip', limit: 1200, windowMs: minute},
];

/** Sign-in style routes whose 4xx answers count as failed attempts. */
const lockoutPaths = ['/api/auth/sign-in/', '/api/auth/two-factor/'];
const signInEmailPath = '/api/auth/sign-in/';

export const lockoutPolicy = {
  /** Failures from one IP before that IP is locked out. */
  perIp: {maxFailures: 5, windowMs: 15 * minute, lockMs: 15 * minute},
  /** Failures against one account (any IP) before the account is locked. */
  perAccount: {maxFailures: 10, windowMs: 15 * minute, lockMs: 15 * minute},
};

function matches(rule: {path: string}, pathname: string) {
  return rule.path.endsWith('/') ? pathname.startsWith(rule.path) : pathname === rule.path;
}

function hash(value: string) {
  return createHash('sha256').update(value).digest('hex').slice(0, 24);
}

function readCookie(request: Request, name: string) {
  const header = request.headers.get('cookie');
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Request guard
// ---------------------------------------------------------------------------

export type SecurityOptions = HeaderOptions & {
  /** Origins (https://app.example) that may send state-changing requests, besides the request's own host. */
  allowedOrigins?: string[];
  /** Paths exempt from the CSRF check, in addition to `csrfExemptPaths`. */
  csrfExempt?: readonly string[];
  /** Header set by a trusted reverse proxy that carries the real client IP. Leave unset when not behind one. */
  proxyIpHeader?: string;
  /** Set false for local development and the test harness; CSRF and headers stay on. */
  rateLimits?: boolean;
  now?: () => number;
};

function tooMany(message: string, retryAfterMs: number, headers: Record<string, string>) {
  const seconds = Math.max(Math.ceil(retryAfterMs / 1000), 1);
  return Response.json({message: message.replace('{s}', String(seconds))}, {
    status: 429,
    headers: {...headers, 'Cache-Control': 'no-store', 'Retry-After': String(seconds)},
  });
}

export function createSecurity(options: SecurityOptions) {
  const now = options.now ?? Date.now;
  const headers = buildSecurityHeaders(options);
  const allowedOrigins = new Set(
    (options.allowedOrigins ?? []).flatMap(value => {
      try {
        return [new URL(value).origin];
      } catch {
        return [];
      }
    }),
  );
  const limiter = new SlidingWindowLimiter(now);
  const ipLockout = new FailureLockout(lockoutPolicy.perIp, now);
  const accountLockout = new FailureLockout(lockoutPolicy.perAccount, now);
  const rateLimits = options.rateLimits !== false;
  const csrfExempt = new Set<string>([...csrfExemptPaths, ...(options.csrfExempt ?? [])]);

  function clientIp(request: Request, connectionIp: string | undefined) {
    const forwarded = options.proxyIpHeader ? request.headers.get(options.proxyIpHeader) : null;
    return forwarded?.split(',')[0]?.trim() || connectionIp || 'unknown';
  }

  async function accountKey(request: Request) {
    const body = await request.clone().json().catch(() => null) as {email?: unknown} | null;
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase().slice(0, 254) : '';
    return email ? `account:${hash(email)}` : null;
  }

  /**
   * Runs the guard around one request: CSRF, rate limits, lockout, then the
   * handler, then headers. `connectionIp` is the socket address.
   */
  async function handle(request: Request, connectionIp: string | undefined, next: () => Response | Promise<Response>) {
    const {pathname} = new URL(request.url);
    const ip = clientIp(request, connectionIp);
    // Only the hash is kept in memory; raw addresses are never stored or logged.
    const ipKey = `ip:${hash(ip)}`;

    if (!csrfExempt.has(pathname)) {
      const csrf = checkCsrf(request, allowedOrigins);
      if (!csrf.ok) {
        return withHeaders(
          Response.json({message: 'Cererea a fost respinsă: provine dintr-o altă origine.'}, {
            status: 403,
            headers: {'Cache-Control': 'no-store'},
          }),
          headers,
        );
      }
    }

    if (rateLimits && pathname.startsWith('/api/')) {
      const session = readCookie(request, 'quorum_member');
      for (const rule of rateRules) {
        if (!rule.methods.includes(request.method) || !matches(rule, pathname)) continue;
        const subject = rule.scope === 'session' && session ? `session:${hash(session)}` : ipKey;
        const decision = limiter.check(`${rule.name}:${subject}`, rule.limit, rule.windowMs);
        if (!decision.allowed) {
          return withHeaders(
            tooMany('Prea multe cereri. Încearcă din nou peste {s} secunde.', decision.retryAfterMs, {}),
            headers,
          );
        }
      }
    }

    const isLockoutRoute = rateLimits && request.method === 'POST' &&
      lockoutPaths.some(path => pathname.startsWith(path));
    let account: string | null = null;
    if (isLockoutRoute) {
      account = pathname.startsWith(signInEmailPath) ? await accountKey(request) : null;
      const locked = Math.max(ipLockout.lockedFor(ipKey), account ? accountLockout.lockedFor(account) : 0);
      if (locked > 0) {
        return withHeaders(
          tooMany('Prea multe încercări de autentificare eșuate. Încearcă din nou peste {s} secunde.', locked, {}),
          headers,
        );
      }
    }

    const response = await next();

    if (isLockoutRoute) {
      if (response.status >= 400 && response.status < 500 && response.status !== 429) {
        ipLockout.fail(ipKey);
        if (account) accountLockout.fail(account);
      } else if (response.ok) {
        ipLockout.reset(ipKey);
        if (account) accountLockout.reset(account);
      }
    }
    return withHeaders(response, headers);
  }

  type Handler = (request: any, server: any) => Response | Promise<Response>;

  function wrapHandler(handler: Handler): Handler {
    return (request, server) => handle(request, server?.requestIP?.(request)?.address, () => handler(request, server));
  }

  /** Random per-boot path under which the raw HTML bundle is served to our own proxy only. */
  const shellPath = `/__shell-${randomBytes(12).toString('hex')}`;

  function wrapRoute(value: unknown, htmlBundles: readonly unknown[]): unknown {
    if (typeof value === 'function') return wrapHandler(value as Handler);
    if (value instanceof Response) return wrapHandler(() => value.clone());
    if (htmlBundles.includes(value)) {
      // HTML bundles cannot carry headers themselves: serve them from a private
      // path and answer the public path through a handler that adds them.
      return wrapHandler(async (request, server) => {
        const entry = await fetch(new URL(shellPath, server.url), {method: request.method === 'HEAD' ? 'HEAD' : 'GET'});
        return new Response(request.method === 'HEAD' ? null : entry.body, {
          status: entry.status,
          headers: {
            'Content-Type': entry.headers.get('content-type') ?? 'text/html; charset=utf-8',
            'Cache-Control': 'no-cache',
          },
        });
      });
    }
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([method, route]) => [method, wrapRoute(route, htmlBundles)]));
    }
    return value;
  }

  /** Wraps a full Bun.serve options object: every route and the fallback fetch. */
  function serveOptions<WebSocketData = undefined, R extends string = never>(
    serve: Bun.Serve.Options<WebSocketData, R>,
    htmlBundles: readonly unknown[],
  ): Bun.Serve.Options<WebSocketData, R> {
    const source = serve as {routes?: Record<string, unknown>; fetch?: Handler};
    const routes: Record<string, unknown> = {};
    for (const [path, route] of Object.entries(source.routes ?? {})) routes[path] = wrapRoute(route, htmlBundles);
    for (const bundle of htmlBundles) routes[shellPath] = bundle;
    return {
      ...serve,
      routes,
      ...(source.fetch ? {fetch: wrapHandler(source.fetch)} : {}),
    } as Bun.Serve.Options<WebSocketData, R>;
  }

  return {handle, serveOptions, shellPath, headers, limiter, ipLockout, accountLockout};
}

/** Configuration problems worth a startup warning. Never prints secret values. */
export function securityWarnings(env: Record<string, string | undefined>) {
  const warnings: string[] = [];
  if (env.NODE_ENV === 'production') {
    if (!env.BETTER_AUTH_URL?.startsWith('https://')) {
      warnings.push('Production without an https BETTER_AUTH_URL: cookies stay Secure, but admin sign-in is disabled.');
    }
    if (!env.APP_ORIGIN && !env.BETTER_AUTH_URL) {
      warnings.push('Set APP_ORIGIN (or BETTER_AUTH_URL) so the CSRF guard knows the public origin behind a proxy.');
    }
    if (env.SECURITY_RATE_LIMITS === 'off') {
      warnings.push('SECURITY_RATE_LIMITS=off disables rate limits and sign-in lockout in production.');
    }
  }
  return warnings;
}
