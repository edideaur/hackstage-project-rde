import {getDatabase, type Database} from './db';
import {
  buildPayload,
  defaultQuietHours,
  isPushType,
  quietHoursEnd,
  shouldDeliver,
  type PreferenceMap,
  type PushPayload,
  type PushType,
  type QuietHours,
  type SkipReason,
} from './push-logic';

export type StoredSubscription = {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
};

/** Sends one encrypted payload. Must throw an error carrying `statusCode` on HTTP failures. */
export type PushSender = (
  subscription: {endpoint: string; keys: {p256dh: string; auth: string}},
  payload: string,
  options: {ttl: number; urgency: 'normal' | 'high'},
) => Promise<unknown>;

export type VapidConfig = {publicKey: string; privateKey: string; subject: string};

export function vapidConfig(env: Record<string, string | undefined> = Bun.env): VapidConfig | null {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  const subject = env.VAPID_SUBJECT?.trim();
  if (!publicKey || !privateKey || !subject) return null;
  return {publicKey, privateKey, subject};
}

export function extraPushHosts(env: Record<string, string | undefined> = Bun.env): string[] {
  return (env.PUSH_EXTRA_ENDPOINT_HOSTS ?? '')
    .split(',')
    .map(host => host.trim().toLowerCase())
    .filter(Boolean);
}

let defaultSender: PushSender | undefined;

async function webPushSender(): Promise<PushSender> {
  if (defaultSender) return defaultSender;
  const config = vapidConfig();
  if (!config) throw new Error('Web push is not configured (VAPID_* env vars missing).');
  const webpush = (await import('web-push')).default;
  webpush.setVapidDetails(config.subject, config.publicKey, config.privateKey);
  defaultSender = (subscription, payload, options) =>
    webpush.sendNotification(subscription, payload, {
      TTL: options.ttl,
      urgency: options.urgency,
      timeout: 10_000,
    });
  return defaultSender;
}

export type DeviceOutcome = 'sent' | 'removed' | 'failed';

export type SendResult = {
  /** Subscriptions that accepted the message. */
  sent: number;
  /** Expired subscriptions (404/410) deleted during this call. */
  removed: number;
  /** Transient or configuration failures; the subscription is kept. */
  failed: number;
  /** Why nothing was attempted, when that is the case. */
  skipped?: SkipReason | 'no_subscription' | 'not_configured';
  /** For quiet hours: when the window ends, so the caller can retry then. */
  retryAfter?: Date;
};

export type SendOptions = {
  db?: Database;
  sender?: PushSender;
  now?: Date;
  /** Deliver even inside quiet hours (never overrides a switched-off type). */
  ignoreQuietHours?: boolean;
  /** Seconds the push service may hold the message while the device is offline. */
  ttl?: number;
};

export async function loadPreferences(db: Database, memberId: string): Promise<PreferenceMap> {
  const rows = await db.query<{type: string; enabled: boolean}>(
    'SELECT type, enabled FROM push_preference WHERE member_id = $1',
    [memberId],
  );
  const preferences: PreferenceMap = {};
  for (const row of rows) if (isPushType(row.type)) preferences[row.type] = row.enabled;
  return preferences;
}

export async function loadQuietHours(db: Database, memberId: string): Promise<QuietHours> {
  const rows = await db.query<{enabled: boolean; quiet_hours_start: string; quiet_hours_end: string; timezone: string}>(
    'SELECT enabled, quiet_hours_start, quiet_hours_end, timezone FROM push_quiet_hours WHERE member_id = $1',
    [memberId],
  );
  const row = rows[0];
  if (!row) return defaultQuietHours;
  return {
    enabled: row.enabled,
    start: row.quiet_hours_start,
    end: row.quiet_hours_end,
    timezone: row.timezone,
  };
}

function statusOf(error: unknown): number | undefined {
  const status = (error as {statusCode?: unknown} | null)?.statusCode;
  return typeof status === 'number' ? status : undefined;
}

/**
 * Notify one member on every device they enabled, honouring their per-type switch and quiet
 * hours. This is the single entry point future triggers (assembly announced, deadline reminder,
 * summary published, proposal milestone) should call. Never throws for delivery problems.
 */
export async function sendToMember(
  memberId: string,
  type: PushType,
  payload: PushPayload,
  options: SendOptions = {},
): Promise<SendResult> {
  const db = options.db ?? await getDatabase();
  const now = options.now ?? new Date();
  const result: SendResult = {sent: 0, removed: 0, failed: 0};

  let sender = options.sender;
  if (!sender) {
    if (!vapidConfig()) return {...result, skipped: 'not_configured'};
    sender = await webPushSender();
  }

  const [preferences, quiet] = await Promise.all([loadPreferences(db, memberId), loadQuietHours(db, memberId)]);
  const decision = shouldDeliver(type, preferences, quiet, now, {ignoreQuietHours: options.ignoreQuietHours});
  if (!decision.deliver) {
    const retryAfter = decision.reason === 'quiet_hours' ? quietHoursEnd(now, quiet) : null;
    return {...result, skipped: decision.reason, ...(retryAfter ? {retryAfter} : {})};
  }

  const subscriptions = await db.query<StoredSubscription>(
    'SELECT id, endpoint, p256dh, auth FROM push_subscription WHERE member_id = $1',
    [memberId],
  );
  if (subscriptions.length === 0) return {...result, skipped: 'no_subscription'};

  const body = buildPayload(type, payload);
  const sendOptions = {ttl: options.ttl ?? 24 * 60 * 60, urgency: 'normal' as const};

  const outcomes = await Promise.all(subscriptions.map(async (subscription): Promise<DeviceOutcome> => {
    try {
      await sender(
        {endpoint: subscription.endpoint, keys: {p256dh: subscription.p256dh, auth: subscription.auth}},
        body,
        sendOptions,
      );
      return 'sent';
    } catch (error) {
      const status = statusOf(error);
      if (status === 404 || status === 410) {
        await db.query('DELETE FROM push_subscription WHERE id = $1', [subscription.id]);
        return 'removed';
      }
      console.warn(`push: delivery failed for member ${memberId} (status ${status ?? 'unknown'})`);
      return 'failed';
    }
  }));

  for (const outcome of outcomes) result[outcome === 'sent' ? 'sent' : outcome === 'removed' ? 'removed' : 'failed']++;
  return result;
}
