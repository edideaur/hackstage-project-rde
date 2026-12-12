// Pure helpers for web push: no database, no network. Kept separate so they are trivially testable.

export const pushTypes = [
  'assembly_announced',
  'deadline_reminder',
  'summary_published',
  'proposal_milestone',
] as const;

export type PushType = (typeof pushTypes)[number];

export function isPushType(value: unknown): value is PushType {
  return typeof value === 'string' && (pushTypes as readonly string[]).includes(value);
}

export type QuietHours = {
  enabled: boolean;
  /** Local wall-clock time, "HH:MM". */
  start: string;
  end: string;
  /** IANA timezone, e.g. "Europe/Bucharest". */
  timezone: string;
};

export const defaultQuietHours: QuietHours = {
  enabled: false,
  start: '22:00',
  end: '08:00',
  timezone: 'Europe/Bucharest',
};

const timePattern = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function parseTime(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const match = timePattern.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export function isValidTimezone(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-GB', {timeZone: value});
    return true;
  } catch {
    return false;
  }
}

/** Minutes since local midnight in `timezone` at `instant`. */
export function localMinutes(instant: Date, timezone: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);
  const hour = Number(parts.find(part => part.type === 'hour')?.value ?? 0) % 24;
  const minute = Number(parts.find(part => part.type === 'minute')?.value ?? 0);
  return hour * 60 + minute;
}

/**
 * True when `instant` falls inside the member's quiet hours. The window is [start, end):
 * a start later than the end wraps across midnight (22:00 -> 08:00). Equal start and end
 * is an empty window, never "all day". Invalid stored values fail open (not quiet).
 */
export function isInQuietHours(instant: Date, quiet: QuietHours): boolean {
  if (!quiet.enabled) return false;
  const start = parseTime(quiet.start);
  const end = parseTime(quiet.end);
  if (start === null || end === null || start === end || !isValidTimezone(quiet.timezone)) return false;
  const now = localMinutes(instant, quiet.timezone);
  return start < end ? now >= start && now < end : now >= start || now < end;
}

/** When the current quiet window ends, so a scheduler can retry then. Null if not quiet now. */
export function quietHoursEnd(instant: Date, quiet: QuietHours): Date | null {
  if (!isInQuietHours(instant, quiet)) return null;
  const end = parseTime(quiet.end)!;
  const now = localMinutes(instant, quiet.timezone);
  const delta = (end - now + 24 * 60) % (24 * 60);
  const seconds = instant.getUTCSeconds() * 1000 + instant.getUTCMilliseconds();
  return new Date(instant.getTime() - seconds + delta * 60_000);
}

export type PreferenceMap = Partial<Record<PushType, boolean>>;

/** Types default to enabled unless the member switched them off. */
export function isTypeEnabled(preferences: PreferenceMap, type: PushType): boolean {
  return preferences[type] !== false;
}

export type SkipReason = 'disabled' | 'quiet_hours';

export function shouldDeliver(
  type: PushType,
  preferences: PreferenceMap,
  quiet: QuietHours,
  instant: Date,
  options: {ignoreQuietHours?: boolean} = {},
): {deliver: true} | {deliver: false; reason: SkipReason} {
  if (!isTypeEnabled(preferences, type)) return {deliver: false, reason: 'disabled'};
  if (!options.ignoreQuietHours && isInQuietHours(instant, quiet)) return {deliver: false, reason: 'quiet_hours'};
  return {deliver: true};
}

// Push services we are willing to POST to. Subscription endpoints come from the client, so an
// allowlist stops the server being used to send requests to arbitrary hosts (SSRF).
const allowedHostSuffixes = [
  'fcm.googleapis.com',
  'android.googleapis.com',
  'push.services.mozilla.com',
  'push.apple.com',
  'notify.windows.com',
];

export function isAllowedPushEndpoint(value: unknown, extraHosts: string[] = []): value is string {
  if (typeof value !== 'string' || value.length > 2048) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  return [...allowedHostSuffixes, ...extraHosts].some(suffix => host === suffix || host.endsWith(`.${suffix}`));
}

export type PushPayload = {
  title: string;
  body: string;
  /** Same-origin path under /members that opens on click. */
  url?: string;
  /** Replaces an earlier notification with the same tag instead of stacking. */
  tag?: string;
};

/** Only /members paths may be opened from a notification; anything else collapses to /members. */
export function safeMembersPath(value: unknown): string {
  if (typeof value !== 'string') return '/members';
  if (!/^\/members(\/[A-Za-z0-9._~\-/%?=&#]*)?$/.test(value) || value.includes('//')) return '/members';
  return value.slice(0, 300);
}

export function buildPayload(type: PushType, payload: PushPayload): string {
  return JSON.stringify({
    type,
    title: payload.title.slice(0, 80),
    body: payload.body.slice(0, 240),
    url: safeMembersPath(payload.url),
    tag: (payload.tag ?? type).slice(0, 64),
  });
}
