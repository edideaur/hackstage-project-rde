const cookieName = 'gallery_session';
const sessionSeconds = 8 * 60 * 60;
const attemptWindow = 60_000;
const noCache = {'Cache-Control': 'no-store'};

function isLoopback(host: string) {
  return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(host);
}

function isSameOrigin(request: Request) {
  const site = request.headers.get('Sec-Fetch-Site');
  return site === null || site === 'same-origin';
}

export function createGalleryAuth(hostname: string, development: boolean) {
  const configuredEmail = Bun.env.GALLERY_LOGIN_EMAIL?.trim().toLowerCase();
  const configuredHash = Bun.env.GALLERY_LOGIN_PASSWORD_HASH?.trim();
  const localDemo =
    development && isLoopback(hostname) && !configuredEmail && !configuredHash;
  const email = localDemo ? 'demo@everyday.gallery' : configuredEmail;
  const passwordHash = localDemo ? Bun.password.hash('gallery-preview') : configuredHash;
  const sessions = new Map<string, number>();
  const attempts = new Map<string, {count: number; expiresAt: number}>();

  function hasSession(request: Bun.BunRequest) {
    const token = request.cookies.get(cookieName);
    if (!token) return false;

    const expiresAt = sessions.get(token);
    if (expiresAt && expiresAt > Date.now()) return true;

    sessions.delete(token);
    return false;
  }

  function fail(message: string, status: number) {
    return Response.json({message}, {status, headers: noCache});
  }

  async function signIn(request: Bun.BunRequest, address: string) {
    if (!isSameOrigin(request)) return fail('This sign-in request was blocked.', 403);
    if (!email || !passwordHash) return fail('Sign-in isn’t configured for this gallery.', 503);
    if (!request.headers.get('Content-Type')?.startsWith('application/json')) {
      return fail('Use the gallery sign-in form.', 415);
    }

    const credentials = await request.json().catch(() => null);
    if (
      typeof credentials?.email !== 'string' ||
      typeof credentials.password !== 'string' ||
      !credentials.email.trim() ||
      !credentials.password ||
      credentials.email.length > 254 ||
      credentials.password.length > 1024
    ) {
      return fail('Enter a valid email address and password.', 400);
    }

    const now = Date.now();
    for (const [ip, attempt] of attempts) {
      if (attempt.expiresAt <= now) attempts.delete(ip);
    }
    const attempt = attempts.get(address) ?? {count: 0, expiresAt: now + attemptWindow};
    if (attempt.count >= 10) return fail('Too many sign-in attempts. Try again in a minute.', 429);
    attempt.count += 1;
    attempts.set(address, attempt);

    const matchesPassword = await Bun.password.verify(credentials.password, await passwordHash)
      .catch(() => false);
    if (!matchesPassword || credentials.email.trim().toLowerCase() !== email) {
      return fail('Check your email and password, then try again.', 401);
    }

    attempts.delete(address);
    for (const [token, expiresAt] of sessions) {
      if (expiresAt <= now) sessions.delete(token);
    }
    const previousToken = request.cookies.get(cookieName);
    if (previousToken) sessions.delete(previousToken);

    const token = crypto.randomUUID();
    sessions.set(token, Date.now() + sessionSeconds * 1000);
    const url = new URL(request.url);
    request.cookies.set(cookieName, token, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: url.protocol === 'https:' || !isLoopback(url.hostname),
      maxAge: sessionSeconds,
    });

    return new Response(null, {status: 204, headers: noCache});
  }

  function signOut(request: Bun.BunRequest) {
    if (!isSameOrigin(request)) return fail('This sign-out request was blocked.', 403);
    const token = request.cookies.get(cookieName);
    if (token) sessions.delete(token);
    request.cookies.delete(cookieName, {path: '/'});
    return new Response(null, {status: 204, headers: noCache});
  }

  return {hasSession, signIn, signOut};
}
