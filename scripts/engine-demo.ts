// One-command YouTube demo pipeline for a single Global Records song.
//
//   bun run engine:demo -- --offline --print
//   bun run engine:demo -- --print                 # YouTube when YOUTUBE_API_KEY is set
//   bun run engine:demo -- --isrc ROGRA... --query "Artist Song"
//
// The committed data/engine/<isrc>.json is illustrative and lets the demo run
// with no YouTube key and no network. The key is only read from the environment
// and is never written to the cache or printed.

import {mkdir, readFile, rename, unlink, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {
  DEMO_SEED_DATASET,
  DEMO_SONG,
  applyClassification,
  buildDataset,
  normaliseIsrc,
  type EngineDataset,
  type EngineUpload,
  type SongMeta,
  type UploadGroup,
  uploadGroupOrder,
  validateDataset,
} from '../src/engine/youtube-groups';

const root = resolve(import.meta.dir, '..');
const cacheDir = Bun.env.ENGINE_DEMO_CACHE_DIR?.trim() || resolve(root, 'data/engine');
const numberFormat = new Intl.NumberFormat('ro-RO');
const argv = process.argv.slice(2);

function hasFlag(name: string) {
  return argv.includes(name);
}

function argValue(name: string) {
  const index = argv.indexOf(name);
  if (index < 0) return undefined;
  const value = argv[index + 1];
  return value && !value.startsWith('--') ? value : undefined;
}

function fail(message: string): never {
  console.error(`Eroare: ${message}`);
  process.exit(1);
}

function usage() {
  console.log(`Folosire: bun run engine:demo -- [opțiuni]

  --offline        folosește doar cache-ul local, fără rețea
  --print          afișează tabelul grupat
  --isrc <cod>     codul ISRC (implicit ${DEMO_SONG.isrc})
  --query <text>   căutarea YouTube (implicit "${DEMO_SONG.query}")
  --title <text>   titlul piesei, pentru altă piesă decât cea demonstrativă
  --artist <text>  interpretul
  --label <text>   casa de discuri / canalul oficial
  --help           acest mesaj

Variabile de mediu:
  YOUTUBE_API_KEY        cheia YouTube Data API; fără ea se folosește cache-ul
  ENGINE_LLM_URL         opțional, endpoint OpenAI-compatible pentru rafinarea grupelor
  ENGINE_LLM_TOKEN       tokenul pentru endpointul LLM (nu se scrie pe disc)
  ENGINE_LLM_MODEL       modelul LLM (implicit gpt-4o-mini)
  ENGINE_DEMO_CACHE_DIR  alt director de cache (implicit data/engine)`);
}

function cachePath(isrc: string) {
  return resolve(cacheDir, `${normaliseIsrc(isrc)}.json`);
}

function songFromArgs(isrc: string): SongMeta {
  if (isrc === DEMO_SONG.isrc) {
    return {...DEMO_SONG, query: argValue('--query') ?? DEMO_SONG.query};
  }
  const artist = argValue('--artist') ?? 'Interpret necunoscut';
  const title = argValue('--title') ?? isrc;
  const label = argValue('--label') ?? 'Global Records';
  return {
    isrc,
    title,
    artist,
    label,
    query: argValue('--query') ?? `${artist} ${title} ${label}`,
  };
}

async function readCache(isrc: string): Promise<EngineDataset | null> {
  try {
    const raw = await readFile(cachePath(isrc), 'utf8');
    return validateDataset(JSON.parse(raw));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    console.warn(`Cache invalid pentru ${isrc}: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

function assertNoSecrets(dataset: EngineDataset) {
  const forbidden = /token|secret|password|authorization|api[_-]?key|email|contract/i;
  const walk = (value: unknown, path: string) => {
    if (Array.isArray(value)) {
      value.forEach((item, index) => walk(item, `${path}[${index}]`));
      return;
    }
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (forbidden.test(key)) throw new Error(`Câmp interzis în cache: ${path}.${key}`);
      walk(child, `${path}.${key}`);
    }
  };
  walk(dataset, 'dataset');

  const serialised = JSON.stringify(dataset);
  for (const name of ['YOUTUBE_API_KEY', 'ENGINE_LLM_TOKEN', 'ENGINE_DEMO_TOKEN']) {
    const value = Bun.env[name]?.trim();
    if (value && value.length >= 8 && serialised.includes(value)) {
      throw new Error(`Valoarea din ${name} ar fi ajuns în cache. Scrierea a fost oprită.`);
    }
  }
}

async function writeDataset(dataset: EngineDataset) {
  assertNoSecrets(dataset);
  const path = cachePath(dataset.isrc);
  await mkdir(cacheDir, {recursive: true});
  const temporary = `${path}.${process.pid}.tmp`;
  try {
    await writeFile(temporary, `${JSON.stringify(dataset, null, 2)}\n`, 'utf8');
    await rename(temporary, path);
  } catch (error) {
    await unlink(temporary).catch(() => undefined);
    throw error;
  }
  console.log(`Cache scris atomic: ${path}`);
}

type YouTubeSearchResponse = {
  items?: Array<{id?: {videoId?: string}}>;
};

type YouTubeVideosResponse = {
  items?: Array<{
    id?: string;
    snippet?: {title?: string; channelTitle?: string};
    statistics?: {viewCount?: string};
  }>;
};

async function youtubeJson<T>(url: URL): Promise<T> {
  const response = await fetch(url, {signal: AbortSignal.timeout(15_000)});
  if (!response.ok) {
    // Never include the request URL: it carries the API key.
    throw new Error(`YouTube API HTTP ${response.status}`);
  }
  return await response.json() as T;
}

async function fetchYoutubeUploads(song: SongMeta, apiKey: string): Promise<EngineUpload[]> {
  const search = new URL('https://www.googleapis.com/youtube/v3/search');
  search.searchParams.set('part', 'snippet');
  search.searchParams.set('type', 'video');
  search.searchParams.set('videoCategoryId', '10');
  search.searchParams.set('maxResults', '25');
  search.searchParams.set('q', song.query);
  search.searchParams.set('key', apiKey);
  const found = await youtubeJson<YouTubeSearchResponse>(search);
  const ids = [...new Set((found.items ?? [])
    .map(item => item.id?.videoId)
    .filter((id): id is string => typeof id === 'string' && id.length > 0))];
  if (ids.length === 0) throw new Error('YouTube nu a returnat niciun upload.');

  const videos = new URL('https://www.googleapis.com/youtube/v3/videos');
  videos.searchParams.set('part', 'snippet,statistics');
  videos.searchParams.set('id', ids.join(','));
  videos.searchParams.set('key', apiKey);
  const details = await youtubeJson<YouTubeVideosResponse>(videos);
  const fetchedAt = new Date().toISOString();
  const uploads: EngineUpload[] = [];
  for (const item of details.items ?? []) {
    const id = item.id;
    const title = item.snippet?.title?.trim();
    const channel = item.snippet?.channelTitle?.trim();
    if (!id || !title || !channel) continue;
    const views = Number(item.statistics?.viewCount ?? 0);
    uploads.push({
      uploadId: id,
      title,
      channel,
      views: Number.isFinite(views) && views >= 0 ? Math.round(views) : 0,
      group: 'other',
      url: `https://www.youtube.com/watch?v=${id}`,
      fetchedAt,
      source: 'youtube',
    });
  }

  if (uploads.length === 0) throw new Error('YouTube nu a returnat date utilizabile.');
  return applyClassification(uploads, song);
}

// Optional refinement through any OpenAI-compatible /chat/completions endpoint.
// Deterministic rules stay authoritative when this is absent or answers badly.
async function refineWithLlm(uploads: EngineUpload[], song: SongMeta): Promise<EngineUpload[]> {
  const endpoint = Bun.env.ENGINE_LLM_URL?.trim();
  const token = Bun.env.ENGINE_LLM_TOKEN?.trim();
  if (!endpoint || !token) return uploads;

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        model: Bun.env.ENGINE_LLM_MODEL?.trim() || 'gpt-4o-mini',
        temperature: 0,
        response_format: {type: 'json_object'},
        messages: [
          {
            role: 'system',
            content:
              'Clasifici upload-uri YouTube pentru o piesă. Răspunde doar cu JSON: ' +
              '{"uploads":[{"uploadId":"...","group":"official|reupload|lyric|sped-up-edit|other"}]}. ' +
              'official = canalul artistului sau al casei de discuri; reupload = copie a înregistrării originale; ' +
              'lyric = versuri sau lyric video neoficial; sped-up-edit = versiune accelerată, remix sau editare; other = restul.',
          },
          {
            role: 'user',
            content: JSON.stringify({
              song: {title: song.title, artist: song.artist, label: song.label},
              uploads: uploads.map(({uploadId, title, channel}) => ({uploadId, title, channel})),
            }),
          },
        ],
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error(`LLM HTTP ${response.status}`);
    const data = await response.json() as {choices?: Array<{message?: {content?: string}}>};
    const content = data.choices?.[0]?.message?.content;
    if (typeof content !== 'string') throw new Error('Răspuns LLM fără conținut.');
    const cleaned = content.replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(cleaned) as {uploads?: Array<{uploadId?: unknown; group?: unknown}>};
    const allowed = new Set<UploadGroup>(uploadGroupOrder);
    const refined = new Map<string, UploadGroup>();
    for (const item of parsed.uploads ?? []) {
      if (typeof item.uploadId === 'string' && typeof item.group === 'string' && allowed.has(item.group as UploadGroup)) {
        refined.set(item.uploadId, item.group as UploadGroup);
      }
    }
    if (refined.size === 0) throw new Error('LLM nu a returnat grupe valide.');
    console.log(`LLM a rafinat ${refined.size} din ${uploads.length} upload-uri.`);
    return uploads.map(upload => ({...upload, group: refined.get(upload.uploadId) ?? upload.group}));
  } catch (error) {
    console.warn(`Rafinarea LLM a fost ignorată: ${error instanceof Error ? error.message : String(error)}`);
    return uploads;
  }
}

function printDataset(dataset: EngineDataset) {
  const {song} = dataset;
  console.log(`\n${song.title} — ${song.artist} (${song.label})`);
  console.log(`ISRC ${dataset.isrc} · sursă ${dataset.source}${dataset.illustrative ? ' · ILUSTRATIV' : ''} · la ${dataset.asOf}\n`);
  console.log(`${'Vizualizări'.padStart(15)}  ${'Grup'.padEnd(14)} Canal — titlu`);
  console.log('-'.repeat(96));
  for (const group of dataset.groups) {
    if (group.uploads === 0) continue;
    console.log(`\n${group.label.toUpperCase()} · ${group.uploads} upload-uri · ${numberFormat.format(group.views)} vizualizări`);
    for (const upload of dataset.uploads.filter(item => item.group === group.type)) {
      console.log(`${numberFormat.format(upload.views).padStart(15)}  ${upload.group.padEnd(14)} ${upload.channel} — ${upload.title}`);
    }
  }
  console.log('\n' + '-'.repeat(96));
  console.log(`Total vizualizări: ${numberFormat.format(dataset.totalViews)}`);
  console.log(`Estimate ca necontorizate (copii și versiuni neoficiale): ${numberFormat.format(dataset.estimatedUncountedViews)}`);
  console.log(dataset.illustrative
    ? 'Numerele sunt exemplificative; nu sunt raportări YouTube reale.'
    : 'Numere preluate din YouTube Data API la data de mai sus.');
}

async function main() {
  if (hasFlag('--help')) {
    usage();
    return;
  }

  const isrc = normaliseIsrc(argValue('--isrc') ?? DEMO_SONG.isrc);
  const song = songFromArgs(isrc);
  const cached = await readCache(isrc);
  const shouldPrint = hasFlag('--print');

  if (hasFlag('--offline')) {
    const dataset = cached ?? (isrc === DEMO_SONG.isrc ? DEMO_SEED_DATASET : null);
    if (!dataset) fail(`Nu există cache pentru ${isrc}. Rulează fără --offline cu YOUTUBE_API_KEY.`);
    if (!cached && isrc === DEMO_SONG.isrc) {
      console.log('Cache-ul lipsește; folosesc setul demonstrativ inclus în cod (fără rețea).');
    }
    if (shouldPrint) printDataset(dataset);
    console.log(`\n${dataset.uploads.length} upload-uri · ${numberFormat.format(dataset.totalViews)} vizualizări totale · sursă ${dataset.source}${dataset.illustrative ? ' (ilustrativ)' : ''}.`);
    return;
  }

  const apiKey = Bun.env.YOUTUBE_API_KEY?.trim();
  let dataset: EngineDataset | null = null;
  let fresh = false;

  if (apiKey) {
    try {
      console.log(`Caut pe YouTube: ${song.query}`);
      const uploads = await refineWithLlm(await fetchYoutubeUploads(song, apiKey), song);
      dataset = buildDataset(song, uploads, {source: 'youtube', illustrative: false});
      fresh = true;
    } catch (error) {
      console.warn(`YouTube nu a răspuns (${error instanceof Error ? error.message : String(error)}); încerc cache-ul.`);
    }
  } else {
    console.log('YOUTUBE_API_KEY nu este setat; folosesc cache-ul local (demo offline).');
  }

  if (!dataset) dataset = cached;
  if (!dataset && isrc === DEMO_SONG.isrc) {
    dataset = DEMO_SEED_DATASET;
    fresh = true;
    console.log('Nu există cache; scriu setul demonstrativ ilustrativ.');
  }
  if (!dataset) fail(`Nu există cache pentru ${isrc}. Setează YOUTUBE_API_KEY sau rulează --offline pentru piesa demonstrativă.`);

  if (fresh) await writeDataset(dataset);
  if (shouldPrint) printDataset(dataset);
  console.log(
    `\n${dataset.uploads.length} upload-uri · ${numberFormat.format(dataset.totalViews)} vizualizări totale · ` +
    `${numberFormat.format(dataset.estimatedUncountedViews)} estimate necontorizate · sursă ${dataset.source}` +
    `${dataset.illustrative ? ' (ilustrativ)' : ''}.`,
  );
}

await main();
