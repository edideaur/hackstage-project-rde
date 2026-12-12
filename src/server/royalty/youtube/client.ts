// The v2 integration is mock-only, including when environment variables are set.
export function mockRoot(env: Record<string, string | undefined> = Bun.env) {
  if (env.YT_BACKEND && env.YT_BACKEND !== 'mock') throw new Error('Unsupported YouTube backend');
  const url = new URL(env.YT_ROOT_URL ?? 'http://localhost:4010');
  if (url.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]', 'youtube-mock'].includes(url.hostname)
    || url.port !== '4010' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('YT_ROOT_URL must point to the local YouTube mock on port 4010');
  }
  return url;
}

export async function mockHealthy() {
  try {
    const response = await fetch(new URL('/_mock/health', mockRoot()), {
      redirect: 'error',
      signal: AbortSignal.timeout(1500),
    });
    return response.ok;
  } catch {
    return false;
  }
}
