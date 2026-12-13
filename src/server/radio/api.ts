import {clearInterval, setInterval} from 'node:timers';
import {radioCheckIntervalMs, radioStreamUrl, type RadioResult, type RadioSnapshot} from '../../shared/radio';
import recognizeSource from './recognize.py' with {type: 'text'};

const idleAfterMs = 90_000;
const waiting: RadioSnapshot = {status: 'waiting', track: null, checkedAt: null};
const unavailable: RadioResult = {status: 'unavailable', track: null};
const proxyUrl = Bun.env.RADIO_PROXY?.trim();
const transport = proxyUrl ? 'http-proxy' : Bun.env.NODE_ENV === 'production' ? 'unconfigured' : 'direct';

function trackText(value: unknown) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, 250) : '';
}

async function recognize(): Promise<RadioResult> {
  if (transport === 'unconfigured') return {status: 'proxy_unconfigured', track: null};
  const process = Bun.spawn([Bun.env.RADIO_PYTHON || 'python3', '-c', recognizeSource], {
    env: {
      PATH: Bun.env.PATH,
      HOME: Bun.env.HOME,
      PYTHONPATH: Bun.env.PYTHONPATH,
      SSL_CERT_FILE: Bun.env.SSL_CERT_FILE,
      RADIO_PROXY: proxyUrl,
      RADIO_STREAM_URL: radioStreamUrl,
    },
    stdout: 'pipe',
    stderr: 'ignore',
    timeout: radioCheckIntervalMs - 250,
  });
  const [code, output] = await Promise.all([process.exited, new Response(process.stdout).text()]);
  if (code !== 0) return unavailable;
  const result = JSON.parse(output);
  if (result?.status === 'no_match' || result?.status === 'rate_limited') {
    return {status: result.status, track: null};
  }
  const title = trackText(result?.track?.title);
  return result?.status === 'matched' && title
    ? {status: 'matched', track: {title, artist: trackText(result.track.artist) || null}}
    : unavailable;
}

export function createRadioApiRoutes(sample: () => Promise<RadioResult> = recognize) {
  let latest: RadioSnapshot = waiting;
  let lastRead = 0;
  let running = false;
  let interval: ReturnType<typeof setInterval> | undefined;

  async function check() {
    if (Date.now() - lastRead >= idleAfterMs) {
      if (interval) clearInterval(interval);
      interval = undefined;
      latest = waiting;
      return;
    }
    if (running) return;
    running = true;
    let result: RadioResult;
    try {
      result = await sample();
    } catch {
      result = unavailable;
    } finally {
      running = false;
    }
    latest = {...result, checkedAt: new Date().toISOString()};
  }

  return {
    '/api/radio/now-playing': {
      GET: () => {
        lastRead = Date.now();
        if (!interval) {
          interval = setInterval(() => void check(), radioCheckIntervalMs);
          interval.unref();
          void check();
        }
        return Response.json(latest, {headers: {'Cache-Control': 'no-store', 'X-Radio-Transport': transport}});
      },
    },
  };
}
