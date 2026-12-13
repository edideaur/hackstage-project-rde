export const radioPath = '/radio';
export const radioApiPath = '/api/radio/now-playing';
export const radioCheckIntervalMs = 10_000;
export const radioStreamUrl = 'https://as-hls-ww-live.akamaized.net/pool_74208725/live/ww/bbc_radio_two/'
  + 'bbc_radio_two.isml/bbc_radio_two-audio%3d96000.norewind.m3u8';

export type RadioResult =
  | {status: 'matched'; track: {title: string; artist: string | null}}
  | {status: 'no_match' | 'unavailable' | 'rate_limited' | 'proxy_unconfigured'; track: null};

export type RadioSnapshot = (RadioResult | {status: 'waiting'; track: null}) & {checkedAt: string | null};
