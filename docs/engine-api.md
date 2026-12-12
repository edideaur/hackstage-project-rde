# Tracking engine → members' app API

The members' app never copies earnings into its database. It calls the engine per request.

## Endpoint

`GET {ENGINE_API_URL}/api/member-earnings?memberId={memberId}`

Headers:

```
Accept: application/json
Authorization: Bearer {ENGINE_API_TOKEN}
```

Response:

```json
{
  "asOf": "2026-12-12",
  "currency": "RON",
  "total": 2510,
  "rows": [
    {"society": "UPFR", "song": "Song title", "amount": 1240, "status": "estimate"}
  ]
}
```

- `rows[].amount` is an estimate, not a confirmed payment.
- The app displays the `asOf` date and a visible estimate disclaimer.
- On error the app shows a retry message; it does not persist the response.
- Without `ENGINE_API_URL`, the app serves a clearly labelled mock so the hackathon demo works.

## Uncounted views (YouTube demo)

`GET /api/uncounted-views?isrc={isrc}`

Headers:

```
Accept: application/json
Authorization: Bearer {member-token}
```

Response:

```json
{
  "asOf": "2026-12-10",
  "fetchedAt": "2026-12-10T09:00:00.000Z",
  "isrc": "ROGRA2600901",
  "song": {
    "isrc": "ROGRA2600901",
    "title": "Visele",
    "artist": "Irina Rimes",
    "label": "Global Records"
  },
  "groups": [
    {"type": "official", "label": "Oficial", "uploads": 4, "views": 67841695},
    {"type": "reupload", "label": "Reîncărcări", "uploads": 3, "views": 7631000},
    {"type": "lyric", "label": "Versiuni lyric", "uploads": 2, "views": 3431350},
    {"type": "sped-up-edit", "label": "Editări și versiuni accelerate", "uploads": 3, "views": 7220720},
    {"type": "other", "label": "Altele", "uploads": 2, "views": 631350}
  ],
  "uploads": [
    {
      "uploadId": "demo-visele-01",
      "title": "Irina Rimes - Visele | Official Video",
      "channel": "Irina Rimes",
      "views": 48230115,
      "group": "official",
      "url": "https://www.youtube.com/watch?v=demo-visele-01"
    }
  ],
  "totalViews": 86756115,
  "estimatedUncountedViews": 18914420,
  "source": "cache",
  "illustrative": true
}
```

- `groups` always contains all five types, even when a type has `0` uploads.
- `estimatedUncountedViews` is the sum of every upload outside `official`. It is an
  estimate for the demo, not a reported figure.
- `source` is `youtube` when the cache was generated from the YouTube Data API and
  `cache` when it is the committed illustrative dataset or was served offline.
- `illustrative: true` means the numbers are seeded examples. The members' app must
  show this and must not present them as reported views or confirmed money.
- There are no write endpoints on this API.

### Auth

Set `ENGINE_DEMO_TOKEN` to a comma-separated allowlist of per-member tokens:

```
ENGINE_DEMO_TOKEN=member-token-a,member-token-b
```

`ENGINE_DEMO_TOKENS` is accepted as an alias. To store only hashes, use
`ENGINE_DEMO_TOKEN_HASHES` with comma-separated lowercase sha256 hex digests.
Missing, malformed or wrong tokens return `401` with `WWW-Authenticate: Bearer`.
When no token is configured, every request returns `401`; the endpoint is closed
by default.

```bash
printf '%s' 'member-token-a' | sha256sum
```

### Errors, limits and cache

- `400` — missing or malformed `isrc` (`RO` + registrant + 7 digits, 12 chars).
- `401` — missing or invalid bearer token.
- `404` — valid ISRC with no dataset in the cache.
- `429` — more than 30 requests per token per minute. `Retry-After` gives the
  number of seconds until the bucket resets. Buckets are per token.
- Responses are cached in memory for 30 seconds. The dataset itself is read from
  `data/engine/<isrc>.json`; set `ENGINE_DEMO_CACHE_DIR` to point elsewhere.
- `/api/earnings` adds the demo song's response as `uncounted` (or `null`) so the
  members' earnings card can render it without exposing a token to the browser.
  That server-side path uses the same cache and sanitising code but no rate limit.
  Set `ENGINE_DEMO_ISRC` to change which cached song is attached.

### Regenerating the cache

```bash
# One command: search YouTube (if a key is set), group uploads, write the cache.
YOUTUBE_API_KEY=... bun run engine:demo -- --print

# No network, committed illustrative cache.
bun run engine:demo -- --offline --print

# Another ISRC/song.
bun run engine:demo -- --isrc ROGRA... --artist "Artist" --title "Song" --print
```

The script writes `data/engine/<isrc>.json` atomically (temporary file + rename).
Groups are assigned by deterministic rules first: official channel (artist, label,
`- Topic`, `VEVO`, or a channel marked official), lyric/versuri keywords, sped-up /
nightcore / remix / edit keywords, then likely reuploads. An optional OpenAI-compatible
LLM can refine the groups when `ENGINE_LLM_URL` and `ENGINE_LLM_TOKEN` are set; a
failure or invalid answer falls back to the deterministic result.

The script refuses to write a file containing token/key/secret/email/contract fields
and checks that no configured secret value appears in the JSON. **No YouTube API key
or member token is committed to the repository.** `YOUTUBE_API_KEY` is read from the
environment only and is never included in a log line or the cache. The committed
`data/engine/ROGRA2600901.json` is an illustrative dataset, not a YouTube capture.

## Privacy

- Send only the member identifier needed to scope the catalogue.
- Never return label-level data, member vote intentions or contact data.
- The uncounted-views API whitelists its response fields: upload id, title,
  channel, views, group, URL, song metadata and totals. Emails, contracts, tokens
  and internal notes cannot pass through the cache reader.
- The app does not write the response anywhere.
