import {randomUUID} from 'node:crypto';
import {getDatabase, type Database} from './db';
import {getRequestMember} from './member-api';
import {extraPushHosts, loadPreferences, loadQuietHours, vapidConfig} from './push';
import {
  isAllowedPushEndpoint,
  isPushType,
  isValidTimezone,
  parseTime,
  pushTypes,
  type QuietHours,
} from './push-logic';

const noStore = {'Cache-Control': 'no-store'};
const maxDevicesPerMember = 10;
const base64Url = /^[A-Za-z0-9_-]{16,128}={0,2}$/;

function json(data: unknown, status = 200) {
  return Response.json(data, {status, headers: noStore});
}

function fail(message: string, status = 400) {
  return json({message}, status);
}

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await request.json();
    return body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

export type PushApiDeps = {
  getDb: () => Promise<Database>;
  getMember: (request: Request) => Promise<{id: string} | null>;
  isConfigured: () => boolean;
  publicKey: () => string | null;
  extraHosts: () => string[];
};

const defaultDeps: PushApiDeps = {
  getDb: getDatabase,
  getMember: getRequestMember,
  isConfigured: () => vapidConfig() !== null,
  publicKey: () => vapidConfig()?.publicKey ?? null,
  extraHosts: () => extraPushHosts(),
};

const unauthorized = () => fail('Trebuie să intri în cont.', 401);

export function createPushRoutes(deps: PushApiDeps = defaultDeps) {
  async function publicKey() {
    const enabled = deps.isConfigured();
    return json({enabled, publicKey: enabled ? deps.publicKey() : null});
  }

  async function saveSubscription(request: Request) {
    const member = await deps.getMember(request);
    if (!member) return unauthorized();
    if (!deps.isConfigured()) return fail('Notificările push nu sunt activate pe acest server.', 503);

    const body = await readJson(request);
    if (!body) return fail('Cererea nu este validă.');
    const keys = body.keys && typeof body.keys === 'object' ? body.keys as Record<string, unknown> : {};
    const endpoint = body.endpoint;
    const p256dh = keys.p256dh;
    const auth = keys.auth;
    if (!isAllowedPushEndpoint(endpoint, deps.extraHosts())) return fail('Adresa de abonare nu este acceptată.');
    if (typeof p256dh !== 'string' || !base64Url.test(p256dh) || typeof auth !== 'string' || !base64Url.test(auth)) {
      return fail('Cheile de abonare nu sunt valide.');
    }

    const userAgent = (request.headers.get('user-agent') ?? '').slice(0, 300) || null;
    const db = await deps.getDb();
    // Endpoint is globally unique: if this browser was last used by another account, it moves here.
    const rows = await db.query<{id: string}>(`
      INSERT INTO push_subscription (id, member_id, endpoint, p256dh, auth, user_agent)
      VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (endpoint) DO UPDATE
        SET member_id = EXCLUDED.member_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth,
            user_agent = EXCLUDED.user_agent, last_seen_at = now()
      RETURNING id
    `, [`push_${randomUUID()}`, member.id, endpoint, p256dh, auth, userAgent]);

    // Keep only the most recently seen devices.
    await db.query(`
      DELETE FROM push_subscription WHERE member_id = $1 AND id NOT IN (
        SELECT id FROM push_subscription WHERE member_id = $1 ORDER BY last_seen_at DESC, created_at DESC LIMIT $2
      )
    `, [member.id, maxDevicesPerMember]);

    return json({ok: true, id: rows[0]?.id});
  }

  async function deleteSubscription(request: Request) {
    const member = await deps.getMember(request);
    if (!member) return unauthorized();

    let endpoint = new URL(request.url).searchParams.get('endpoint');
    if (!endpoint) {
      const body = await readJson(request);
      endpoint = typeof body?.endpoint === 'string' ? body.endpoint : null;
    }
    if (!endpoint) return fail('Lipsește adresa de abonare.');

    const db = await deps.getDb();
    // Scoped to the caller so one member can never remove another's device.
    await db.query('DELETE FROM push_subscription WHERE endpoint = $1 AND member_id = $2', [endpoint, member.id]);
    return json({ok: true});
  }

  async function preferencesPayload(db: Database, memberId: string) {
    const [preferences, quietHours, devices] = await Promise.all([
      loadPreferences(db, memberId),
      loadQuietHours(db, memberId),
      db.query<{total: number}>('SELECT count(*)::int AS total FROM push_subscription WHERE member_id = $1', [memberId]),
    ]);
    return {
      enabled: deps.isConfigured(),
      devices: devices[0]?.total ?? 0,
      types: pushTypes.map(type => ({type, enabled: preferences[type] !== false})),
      quietHours,
    };
  }

  async function getPreferences(request: Request) {
    const member = await deps.getMember(request);
    if (!member) return unauthorized();
    return json(await preferencesPayload(await deps.getDb(), member.id));
  }

  async function putPreferences(request: Request) {
    const member = await deps.getMember(request);
    if (!member) return unauthorized();
    const body = await readJson(request);
    if (!body) return fail('Cererea nu este validă.');

    const toggles: Array<[string, boolean]> = [];
    if (body.types !== undefined) {
      if (!body.types || typeof body.types !== 'object' || Array.isArray(body.types)) {
        return fail('Preferințele nu sunt valide.');
      }
      for (const [type, enabled] of Object.entries(body.types as Record<string, unknown>)) {
        if (!isPushType(type) || typeof enabled !== 'boolean') return fail('Tip de notificare necunoscut.');
        toggles.push([type, enabled]);
      }
    }

    let quiet: QuietHours | null = null;
    if (body.quietHours !== undefined) {
      const raw = body.quietHours as Record<string, unknown> | null;
      if (!raw || typeof raw !== 'object') return fail('Orele liniștite nu sunt valide.');
      const current = await loadQuietHours(await deps.getDb(), member.id);
      quiet = {
        enabled: typeof raw.enabled === 'boolean' ? raw.enabled : current.enabled,
        start: raw.start === undefined ? current.start : raw.start as string,
        end: raw.end === undefined ? current.end : raw.end as string,
        timezone: raw.timezone === undefined ? current.timezone : raw.timezone as string,
      };
      const start = parseTime(quiet.start);
      const end = parseTime(quiet.end);
      if (start === null || end === null) return fail('Folosește ore în formatul HH:MM.');
      if (!isValidTimezone(quiet.timezone)) return fail('Fusul orar nu este valid.');
      if (quiet.enabled && start === end) return fail('Ora de început trebuie să difere de ora de sfârșit.');
    }

    const db = await deps.getDb();
    for (const [type, enabled] of toggles) {
      await db.query(`
        INSERT INTO push_preference (member_id, type, enabled) VALUES ($1, $2, $3)
        ON CONFLICT (member_id, type) DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = now()
      `, [member.id, type, enabled]);
    }
    if (quiet) {
      await db.query(`
        INSERT INTO push_quiet_hours (member_id, enabled, quiet_hours_start, quiet_hours_end, timezone)
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (member_id) DO UPDATE
          SET enabled = EXCLUDED.enabled, quiet_hours_start = EXCLUDED.quiet_hours_start,
              quiet_hours_end = EXCLUDED.quiet_hours_end, timezone = EXCLUDED.timezone, updated_at = now()
      `, [member.id, quiet.enabled, quiet.start, quiet.end, quiet.timezone]);
    }
    return json(await preferencesPayload(db, member.id));
  }

  return {
    '/api/push/public-key': {GET: publicKey},
    '/api/member/push/subscription': {POST: saveSubscription, DELETE: deleteSubscription},
    '/api/member/push/preferences': {GET: getPreferences, PUT: putPreferences},
  };
}

export const pushApiRoutes = createPushRoutes();
