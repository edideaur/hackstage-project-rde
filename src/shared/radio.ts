export const radioPath = '/radio';
export const radioApiPath = '/api/radio/now-playing';
export const radioCheckIntervalMs = 30_000;

export type RadioResult =
  | {status: 'matched'; track: {title: string; artist: string | null}}
  | {status: 'no_match' | 'unavailable' | 'rate_limited' | 'proxy_unconfigured'; track: null};

export type RadioSnapshot = (RadioResult | {status: 'waiting'; track: null}) & {checkedAt: string | null};
