// Shared YouTube upload grouping used by the offline demo script and the
// members' API. Everything here is deterministic: the optional LLM pass lives
// in scripts/engine-demo.ts and only refines the groups these rules produce.

export type UploadGroup = 'official' | 'reupload' | 'lyric' | 'sped-up-edit' | 'other';

export type SongMeta = {
  isrc: string;
  title: string;
  artist: string;
  label: string;
  query: string;
};

export type EngineUpload = {
  uploadId: string;
  title: string;
  channel: string;
  views: number;
  group: UploadGroup;
  url: string;
  fetchedAt: string;
  source: 'youtube' | 'cache';
};

export type EngineGroup = {
  type: UploadGroup;
  label: string;
  uploads: number;
  views: number;
};

export type EngineDataset = {
  isrc: string;
  song: SongMeta;
  asOf: string;
  fetchedAt: string;
  source: 'youtube' | 'cache';
  illustrative: boolean;
  uploads: EngineUpload[];
  groups: EngineGroup[];
  totalViews: number;
  estimatedUncountedViews: number;
};

export type UncountedViewsResponse = {
  asOf: string;
  fetchedAt: string;
  isrc: string;
  song: Omit<SongMeta, 'query'>;
  groups: EngineGroup[];
  uploads: Array<Pick<EngineUpload, 'uploadId' | 'title' | 'channel' | 'views' | 'group' | 'url'>>;
  totalViews: number;
  estimatedUncountedViews: number;
  source: 'youtube' | 'cache';
  illustrative: boolean;
};

export const uploadGroupOrder: UploadGroup[] = [
  'official',
  'reupload',
  'lyric',
  'sped-up-edit',
  'other',
];

export const uploadGroupLabels: Record<UploadGroup, string> = {
  official: 'Oficial',
  reupload: 'Reîncărcări',
  lyric: 'Versiuni lyric',
  'sped-up-edit': 'Editări și versiuni accelerate',
  other: 'Altele',
};

export const DEMO_SONG: SongMeta = {
  isrc: 'ROGRA2600901',
  title: 'Visele',
  artist: 'Irina Rimes',
  label: 'Global Records',
  query: 'Irina Rimes Visele Global Records',
};

const isrcPattern = /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/;

export function normaliseIsrc(value: string) {
  return value.trim().toUpperCase();
}

export function isValidIsrc(value: string) {
  return isrcPattern.test(normaliseIsrc(value));
}

function normalise(value: string) {
  return value
    .toLocaleLowerCase('ro-RO')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function channelLooksOfficial(channel: string, song: SongMeta) {
  const name = normalise(channel);
  const artist = normalise(song.artist);
  const label = normalise(song.label);
  if (!name) return false;
  if (name === artist || name === label) return true;
  if (name === `${artist} - topic` || name === `${artist} topic`) return true;
  if (name === `${artist} vevo` || name === `${artist}vevo`) return true;
  if (name.includes('official') && (name.includes(artist) || name.includes(label))) return true;
  return false;
}

const lyricPattern = /\b(lyric|lyrics|versuri|text|paroles)\b/i;
const editPattern =
  /\b(sped[\s-]?up|speed[\s-]?up|accelerat[a]?|nightcore|remix|slowed|reverb|mashup|bootleg|edit|extended)\b/i;

// Rules are ordered on purpose: an official channel wins over any title
// keyword, then lyric videos, then edits, then likely full reuploads.
export function classifyUpload(upload: Pick<EngineUpload, 'title' | 'channel'>, song: SongMeta): UploadGroup {
  if (channelLooksOfficial(upload.channel, song)) return 'official';
  if (lyricPattern.test(upload.title)) return 'lyric';
  if (editPattern.test(upload.title)) return 'sped-up-edit';
  const title = normalise(upload.title);
  const songTitle = normalise(song.title);
  const artist = normalise(song.artist);
  if (title.includes(songTitle) || title.includes(artist)) return 'reupload';
  return 'other';
}

export function applyClassification(uploads: EngineUpload[], song: SongMeta): EngineUpload[] {
  return uploads.map(upload => ({...upload, group: classifyUpload(upload, song)}));
}

function sumViews(uploads: EngineUpload[]) {
  return uploads.reduce((total, upload) => total + upload.views, 0);
}

export function buildGroups(uploads: EngineUpload[]): EngineGroup[] {
  return uploadGroupOrder.map(type => {
    const matches = uploads.filter(upload => upload.group === type);
    return {
      type,
      label: uploadGroupLabels[type],
      uploads: matches.length,
      views: sumViews(matches),
    };
  });
}

export function estimatedUncounted(uploads: EngineUpload[]) {
  return sumViews(uploads.filter(upload => upload.group !== 'official'));
}

export function buildDataset(
  song: SongMeta,
  uploads: EngineUpload[],
  options: {source: 'youtube' | 'cache'; illustrative: boolean; fetchedAt?: string; asOf?: string},
): EngineDataset {
  const fetchedAt = options.fetchedAt ?? new Date().toISOString();
  const ordered = [...uploads].sort((a, b) => b.views - a.views);
  return {
    isrc: normaliseIsrc(song.isrc),
    song: {...song},
    asOf: options.asOf ?? fetchedAt.slice(0, 10),
    fetchedAt,
    source: options.source,
    illustrative: options.illustrative,
    uploads: ordered,
    groups: buildGroups(ordered),
    totalViews: sumViews(ordered),
    estimatedUncountedViews: estimatedUncounted(ordered),
  };
}

// Illustrative dataset committed under data/engine/<isrc>.json. It exists so
// the demo runs with no YouTube key and no network. Views and upload ids are
// made up and must never be read as reported figures.
export const DEMO_SEED_UPLOADS: EngineUpload[] = [
  {
    uploadId: 'demo-visele-01',
    title: 'Irina Rimes - Visele | Official Video',
    channel: 'Irina Rimes',
    views: 48_230_115,
    group: 'official',
    url: 'https://www.youtube.com/watch?v=demo-visele-01',
    fetchedAt: '2026-12-10T09:00:00.000Z',
    source: 'cache',
  },
  {
    uploadId: 'demo-visele-02',
    title: 'Visele',
    channel: 'Irina Rimes - Topic',
    views: 12_040_300,
    group: 'official',
    url: 'https://www.youtube.com/watch?v=demo-visele-02',
    fetchedAt: '2026-12-10T09:00:00.000Z',
    source: 'cache',
  },
  {
    uploadId: 'demo-visele-03',
    title: 'Irina Rimes - Visele (Lyric Video)',
    channel: 'Irina Rimes',
    views: 6_120_400,
    group: 'official',
    url: 'https://www.youtube.com/watch?v=demo-visele-03',
    fetchedAt: '2026-12-10T09:00:00.000Z',
    source: 'cache',
  },
  {
    uploadId: 'demo-visele-04',
    title: 'Irina Rimes - Visele (Live la Sala Palatului)',
    channel: 'Irina Rimes',
    views: 1_450_880,
    group: 'official',
    url: 'https://www.youtube.com/watch?v=demo-visele-04',
    fetchedAt: '2026-12-10T09:00:00.000Z',
    source: 'cache',
  },
  {
    uploadId: 'demo-visele-05',
    title: 'Irina Rimes - Visele (Sped Up)',
    channel: 'Speed Songs RO',
    views: 4_510_220,
    group: 'sped-up-edit',
    url: 'https://www.youtube.com/watch?v=demo-visele-05',
    fetchedAt: '2026-12-10T09:00:00.000Z',
    source: 'cache',
  },
  {
    uploadId: 'demo-visele-06',
    title: 'Irina Rimes - Visele (Official Video)',
    channel: 'Music Romania',
    views: 3_980_200,
    group: 'reupload',
    url: 'https://www.youtube.com/watch?v=demo-visele-06',
    fetchedAt: '2026-12-10T09:00:00.000Z',
    source: 'cache',
  },
  {
    uploadId: 'demo-visele-07',
    title: 'Irina Rimes - Visele',
    channel: 'Hituri Românești',
    views: 2_760_500,
    group: 'reupload',
    url: 'https://www.youtube.com/watch?v=demo-visele-07',
    fetchedAt: '2026-12-10T09:00:00.000Z',
    source: 'cache',
  },
  {
    uploadId: 'demo-visele-08',
    title: 'Irina Rimes - Visele (Versuri)',
    channel: 'Versuri Românești',
    views: 2_310_900,
    group: 'lyric',
    url: 'https://www.youtube.com/watch?v=demo-visele-08',
    fetchedAt: '2026-12-10T09:00:00.000Z',
    source: 'cache',
  },
  {
    uploadId: 'demo-visele-09',
    title: 'Irina Rimes - Visele (Nightcore)',
    channel: 'Nightcore RO',
    views: 1_950_100,
    group: 'sped-up-edit',
    url: 'https://www.youtube.com/watch?v=demo-visele-09',
    fetchedAt: '2026-12-10T09:00:00.000Z',
    source: 'cache',
  },
  {
    uploadId: 'demo-visele-10',
    title: 'Irina Rimes - Visele (Lyrics)',
    channel: 'Lyrics RO',
    views: 1_120_450,
    group: 'lyric',
    url: 'https://www.youtube.com/watch?v=demo-visele-10',
    fetchedAt: '2026-12-10T09:00:00.000Z',
    source: 'cache',
  },
  {
    uploadId: 'demo-visele-11',
    title: 'Irina Rimes - Visele [Full Song]',
    channel: 'Audio Hits',
    views: 890_300,
    group: 'reupload',
    url: 'https://www.youtube.com/watch?v=demo-visele-11',
    fetchedAt: '2026-12-10T09:00:00.000Z',
    source: 'cache',
  },
  {
    uploadId: 'demo-visele-12',
    title: 'Visele - Irina Rimes (Remix)',
    channel: 'DJ Marco',
    views: 760_400,
    group: 'sped-up-edit',
    url: 'https://www.youtube.com/watch?v=demo-visele-12',
    fetchedAt: '2026-12-10T09:00:00.000Z',
    source: 'cache',
  },
  {
    uploadId: 'demo-visele-13',
    title: 'Visele - Irina Rimes (Cover)',
    channel: 'Andrei Acustic',
    views: 410_550,
    group: 'other',
    url: 'https://www.youtube.com/watch?v=demo-visele-13',
    fetchedAt: '2026-12-10T09:00:00.000Z',
    source: 'cache',
  },
  {
    uploadId: 'demo-visele-14',
    title: 'Irina Rimes - Visele (Piano Version)',
    channel: 'Piano Covers',
    views: 220_800,
    group: 'other',
    url: 'https://www.youtube.com/watch?v=demo-visele-14',
    fetchedAt: '2026-12-10T09:00:00.000Z',
    source: 'cache',
  },
];

export const DEMO_SEED_DATASET = buildDataset(DEMO_SONG, DEMO_SEED_UPLOADS, {
  source: 'cache',
  illustrative: true,
  fetchedAt: '2026-12-10T09:00:00.000Z',
  asOf: '2026-12-10',
});

function fail(message: string): never {
  throw new Error(message);
}

function stringField(value: unknown, field: string) {
  return typeof value === 'string' && value.trim() ? value.trim() : fail(`Câmp lipsă: ${field}`);
}

function viewsField(value: unknown, field: string) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.round(value)
    : fail(`Vizualizări invalide: ${field}`);
}

function isGroup(value: unknown): value is UploadGroup {
  return typeof value === 'string' && uploadGroupOrder.includes(value as UploadGroup);
}

// Rebuilds a dataset from whitelisted fields only. Unknown keys are dropped, so
// a cache file that accidentally carries a token, email or contract cannot leak
// through the API.
export function validateDataset(value: unknown): EngineDataset {
  if (!value || typeof value !== 'object') fail('Setul de date nu este un obiect.');
  const raw = value as Record<string, unknown>;
  const rawSong = raw.song && typeof raw.song === 'object' ? raw.song as Record<string, unknown> : null;
  if (!rawSong) fail('Lipsește piesa.');

  const isrc = normaliseIsrc(stringField(raw.isrc, 'isrc'));
  if (!isValidIsrc(isrc)) fail('Cod ISRC invalid.');
  const source = raw.source === 'youtube' ? 'youtube' : raw.source === 'cache' ? 'cache' : fail('Sursă invalidă.');
  const rawUploads = Array.isArray(raw.uploads) ? raw.uploads : fail('Lipsește lista de upload-uri.');
  const fetchedAt = stringField(raw.fetchedAt, 'fetchedAt');
  const uploads: EngineUpload[] = rawUploads.map((item, index) => {
    if (!item || typeof item !== 'object') fail(`Upload invalid la poziția ${index}.`);
    const upload = item as Record<string, unknown>;
    const group = upload.group;
    if (!isGroup(group)) fail(`Grup invalid la poziția ${index}.`);
    const url = stringField(upload.url, `url-${index}`);
    if (!/^https?:\/\//i.test(url)) fail(`URL invalid la poziția ${index}.`);
    return {
      uploadId: stringField(upload.uploadId, `uploadId-${index}`),
      title: stringField(upload.title, `title-${index}`),
      channel: stringField(upload.channel, `channel-${index}`),
      views: viewsField(upload.views, `views-${index}`),
      group,
      url,
      fetchedAt: typeof upload.fetchedAt === 'string' ? upload.fetchedAt : fetchedAt,
      source: upload.source === 'youtube' ? 'youtube' : 'cache',
    };
  });

  const song: SongMeta = {
    isrc,
    title: stringField(rawSong.title, 'song.title'),
    artist: stringField(rawSong.artist, 'song.artist'),
    label: stringField(rawSong.label, 'song.label'),
    query: typeof rawSong.query === 'string' ? rawSong.query : `${stringField(rawSong.artist, 'song.artist')} ${stringField(rawSong.title, 'song.title')}`,
  };

  return buildDataset(song, uploads, {
    source,
    illustrative: raw.illustrative === true,
    fetchedAt,
    asOf: typeof raw.asOf === 'string' ? raw.asOf : fetchedAt.slice(0, 10),
  });
}

export function toUncountedResponse(dataset: EngineDataset): UncountedViewsResponse {
  return {
    asOf: dataset.asOf,
    fetchedAt: dataset.fetchedAt,
    isrc: dataset.isrc,
    song: {
      isrc: dataset.song.isrc,
      title: dataset.song.title,
      artist: dataset.song.artist,
      label: dataset.song.label,
    },
    groups: dataset.groups,
    uploads: dataset.uploads.map(({uploadId, title, channel, views, group, url}) => ({
      uploadId, title, channel, views, group, url,
    })),
    totalViews: dataset.totalViews,
    estimatedUncountedViews: dataset.estimatedUncountedViews,
    source: dataset.source,
    illustrative: dataset.illustrative,
  };
}
