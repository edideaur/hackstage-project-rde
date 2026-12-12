# Quorum

Quorum helps members of Romanian collective management societies (UPFR, UCMR-ADA, CREDIDAM) understand what is on the agenda of their general assembly, prepare how they intend to vote, back proposals and see an estimate of what they have earned. It is a Bun + React 19 app with the Astryx design system, a Postgres-compatible database (PGLite locally, Postgres in production) and Better Auth for the operator login.

Everything a member reads is Romanian. Summaries are published only after a human reviewer has approved them, and only when every citation appears word for word in the source document.

## Run it locally in 15 minutes

You need [Bun](https://bun.sh) 1.4 or newer. No Postgres, Docker or API keys are required.

```bash
git clone <repo-url> quorum && cd quorum
bun install                 # about 1 minute
bun run dev                 # http://127.0.0.1:3000
```

On first start the app creates `data/quorum-db/` (a PGLite database), applies `src/server/schema.sql` and loads the demo content from `src/server/seed.ts`: three societies, one sample UPFR assembly with three approved agenda summaries, one open proposal with sample backers and sample vote intentions. Restarting never duplicates or overwrites anything.

Open <http://127.0.0.1:3000>:

| What | Where |
| --- | --- |
| Members' app | `/members` (join with any name; no password, the session is a cookie) |
| Admin review of summaries | `/login?next=/admin` |
| Health check | `/api/health` |

Local admin sign-in: when `NODE_ENV=development`, the server listens on loopback and no `GALLERY_LOGIN_*` variables are set, the operator is `demo@everyday.gallery` with password `gallery-preview` (see `auth-server.ts`). This shortcut does not exist anywhere else.

Quick check that it works:

```bash
curl -s localhost:3000/api/health          # {"status":"ok","database":"pglite"}
bun test                                   # about 70 tests, 10-15 seconds, offline
bun run typecheck                          # tsc --noEmit
```

To start over, stop the server and delete `data/quorum-db/`.

### Ask the documents and summary drafting without a model

Both "Ask the documents" (`/api/ask`) and the admin "generate draft" action work without any API key: Ask falls back to keyword search with page citations, and draft generation reports that the model is not configured and leaves the reviewed seed summaries alone. Set the `LLM_*` variables below to use a model.

## Environment variables

Bun loads `.env` automatically. Real `.env` files are git-ignored; `.env.example` is the committed template. Never commit a filled file.

| Variable | Default | Purpose |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | Interface to listen on. Use `0.0.0.0` in a container. |
| `PORT` | `3000` | Port (read by Bun itself). `0` picks a random free port. |
| `NODE_ENV` | none | `development` enables Bun hot reload and the local demo operator. `production` (set by `bun run start`) marks cookies `Secure`. |
| `DATABASE_URL` | none | Postgres connection string. When set, PGLite is not used. |
| `PGLITE_DATA_DIR` | `data/quorum-db` | Where PGLite stores the database. Only one process may open it at a time. |
| `GALLERY_LOGIN_EMAIL` | none | Operator (admin) email. Needed outside the local demo. |
| `GALLERY_LOGIN_PASSWORD_HASH` | none | Hash of the operator password: `bun -e "console.log(await Bun.password.hash(process.argv[1]))" 'your password'`. |
| `BETTER_AUTH_SECRET` | none | At least 32 characters: `openssl rand -base64 32`. |
| `BETTER_AUTH_URL` | none | Public origin of the site, for example `https://quorum.example.org`. Must be `https` unless it is localhost. |
| `BETTER_AUTH_DB_PATH` | `quorum-auth.sqlite` | SQLite file for operator accounts and sessions. Keep it on a persistent disk. |
| `APP_ORIGIN` | none | Extra public origin(s) allowed by the CSRF guard, comma separated. Set it when a proxy rewrites `Host`. |
| `TRUSTED_PROXY_IP_HEADER` | none | Edge header with the real client IP (for example `fly-client-ip`). Only set a header the edge always overwrites. |
| `CSP_CONNECT_SRC` | none | Extra `connect-src` origins for the CSP, space separated. |
| `SECURITY_RATE_LIMITS` | on | `off` disables rate limits and lockout for local tests only; production warns if it is off. |
| `LLM_API_URL` | none | OpenAI-compatible chat completions URL. Needs `LLM_API_KEY` too. |
| `LLM_API_KEY` | none | Bearer token for the model. |
| `LLM_MODEL` | `muse-ember-1.1-free` | Model name sent to the endpoint. |
| `LLM_CHECK_MODEL` | none | Cheaper Haiku-class model for the neutrality check. |
| `AI_MONTHLY_CAP_USD` | `5` | Hard month-to-date AI cap. At the cap, answers fall back to local content. |
| `AI_CAP_SUMMARY_USD` | `3` | Per-feature caps; also `AI_CAP_CHECK_USD` (`1`) and `AI_CAP_ASK_USD` (`2`). |
| `AI_KILL_SWITCH` | off | `1` blocks every model call immediately. |
| `AI_PRICE_INPUT_PER_MTOK` / `AI_PRICE_OUTPUT_PER_MTOK` | `0` | Real provider prices, USD per 1M tokens. **To confirm from provider pricing**; see [docs/ai-models.md](docs/ai-models.md). |
| `AI_CHECK_PRICE_INPUT_PER_MTOK` / `AI_CHECK_PRICE_OUTPUT_PER_MTOK` | falls back to above | Checker prices. |
| `ENGINE_API_URL` | none | Tracking engine base URL. Without it, `/api/earnings` and `/api/member-earnings` return clearly labelled demo numbers. Contract: [docs/engine-api.md](docs/engine-api.md). |
| `ENGINE_API_TOKEN` | none | Server-to-server token used only for the per-member token exchange. |
| `ENGINE_EARNINGS_CACHE_TTL_MS` | `60000` | Server-side freshness window for earnings; never written to the database. |
| `SENTRY_DSN` | project DSN in `sentry/backend.ts` | Server error reporting. Set it to an empty value (`SENTRY_DSN=`) to switch reporting off, for example on a laptop. The browser DSN is in `sentry/frontend.ts`. |

Sign-in is switched off (with a warning in the log) when the operator variables are incomplete; the public and member areas keep working and `/api/admin/*` answers 503.

## Seed data and document ingestion

- **Seed**: automatic and idempotent on every start (`ensureDatabase()` in `src/server/db.ts`, content in `src/server/seed.ts`). It uses `ON CONFLICT DO NOTHING`, so edits made in the admin screen are never overwritten.
- **Ingest the real UPFR policy PDF** (replaces the hand-written fallback chunks with chunks that map to real PDF pages):

  ```bash
  # stop the dev server first: PGLite allows one process at a time
  bun run ingest:upfr                   # data/documents/upfr-politica-2026.pdf, already in the repo
  bun run ingest:upfr --search youtube  # sanity check
  ```

  It exits non-zero when a seeded citation no longer appears word for word in the PDF. Options, scanned PDFs and the chunking rules are in [docs/ingestion.md](docs/ingestion.md).

## Tests

```bash
bun test                      # everything
bun test src/server/tests     # API integration tests only
bunx tsc --noEmit             # types
```

- Each suite gets a throwaway PGLite database in a temp directory and, for API tests, its own server process on a random port (`src/server/test-helpers.ts`). Nothing touches `data/quorum-db`, nothing needs the network or an API key, and `DATABASE_URL`, `LLM_*`, `ENGINE_*` and `SENTRY_DSN` are overridden even if your `.env` sets them.
- `src/server/tests/*-api.test.ts` call the real HTTP routes, including the 401/403 boundaries, vote-intention small-count suppression (counts under 3 are hidden), and backing idempotency. `citation-review.test.ts` covers verbatim citation checks and the audit log.
- `src/server/tests/route-coverage.test.ts` fails if a route registered under `/api/` has no test. When you add a route, add a test that calls it through the test client (`client.get('/api/...')`).
- Run `bun test` before every push; CI runs the same.

## CI

`.github/workflows/ci.yml` runs on every push and pull request to `main`: `bun install --frozen-lockfile`, typecheck, tests, `bun audit` (report only for low and moderate advisories, blocking for high and critical), and `bun run build`. Keep `bun.lock` committed and in sync with `package.json`.

## Errors

Unexpected exceptions are caught in one place, `handleServerError` in `src/server/errors.ts`, wired as the `error` handler of `Bun.serve`. The client gets `{"message": "…", "requestId": "req_…"}` (Romanian message, status 500, no stack). The server logs one JSON line with the same `requestId` and the stack, and reports to Sentry tagged with that id. To investigate a report from a member, search the logs or Sentry for the `requestId` they send you. Expected failures (validation, 401, 403, 404) are returned by the handlers themselves as `{"message": "…"}`.

## Deploy

The app is one Bun process that serves the API, the React bundle and the PWA files, so any host that can run Bun (a VM, a container) will do. A systemd unit and a container path (Dockerfile + Compose with Postgres 16/pgvector) are in [docs/deploy.md](docs/deploy.md); the templates are `deploy/quorum.env.example` and `.env.example`.

1. Provision Postgres 16 (recommended in production) and set `DATABASE_URL`. PGLite also works for a single small instance on a persistent disk.
2. Set the operator and auth variables (`GALLERY_LOGIN_EMAIL`, `GALLERY_LOGIN_PASSWORD_HASH`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` with `https`) and `HOST=0.0.0.0`, `PORT`.
3. Put it behind a TLS-terminating proxy.
4. `bun install --frozen-lockfile && bun run start` from the repository root. The schema and seed are applied on boot. The process must run from the repository root because it reads `public/` and `data/documents/` by relative path.
5. Check `/api/health`.

`bun run build` compiles a single binary to `dist/gallery` (this is what CI builds). Note that the compiled binary cannot load PGLite, so it only works with `DATABASE_URL`; with the default local database use `bun run start` instead.

Admin access still needs two-factor authentication before real member data goes behind it; see [docs/admin.md](docs/admin.md).

## Backup and restore

What to back up: the database, `quorum-auth.sqlite` (operator accounts) and your `.env`. Source documents in `data/documents/` are in git. The database holds personal data (member names, memberships, vote intentions), so encrypt backups and keep them only as long as you need them.

**Postgres** (daily, encrypted, EU bucket — see [docs/security.md](docs/security.md) for the full procedure and patch SLA)

```bash
DATABASE_URL="$DATABASE_URL" BACKUP_AGE_RECIPIENT="$BACKUP_AGE_PUBLIC_KEY" \
  bun run backup --out /var/backups/quorum
# restore drill into a scratch database, never over production
BACKUP_FILE=/var/backups/quorum/quorum-<stamp>.dump.age \
  BACKUP_AGE_IDENTITY=/secure/age-key.txt \
  SCRATCH_DATABASE_URL=postgres://.../quorum_restore_20261212 \
  bun run backup:restore-drill
```

**PGLite** (stop the server first; the files are only consistent when no process has them open)

```bash
tar -czf quorum-db-$(date +%F).tgz -C data quorum-db
# restore
rm -rf data/quorum-db && tar -xzf quorum-db-2026-12-12.tgz -C data
```

**Operator accounts**

```bash
sqlite3 quorum-auth.sqlite ".backup 'quorum-auth-$(date +%F).sqlite'"
```

After a restore, start the app and check `/api/health` and `/api/assemblies`. Try a restore into an empty directory or database at least once before you need it. Deleting a member (`DELETE /api/member/account`) cascades to their sessions, memberships, vote intentions, backings and proxy forms; remember that old backups still contain them. Security controls, scanning and the incident runbook are in [docs/security.md](docs/security.md) and [docs/incident-response.md](docs/incident-response.md).

## Project layout

```
server.ts                  Bun.serve: routes, share metadata, error handler
auth-server.ts             Better Auth (operator login) setup
sentry/                    Sentry init for server and browser
src/server/
  schema.sql, seed.ts, db.ts     database (PGLite or Postgres), migrations by IF NOT EXISTS
  member-api.ts            sessions, memberships, vote intentions, proxy, backing, account
  public-api.ts            societies' assemblies and proposals (public reads)
  ask-api.ts, earnings-api.ts
  admin-api.ts, admin-review-api.ts, summary-generator.ts   admin review + AI drafts
  errors.ts                structured 500 responses
  test-helpers.ts, tests/  test harness and API/integration tests
src/app/members/           members' React app
src/app/admin/             admin review UI
src/app/quorum/            landing and labels workspace
scripts/ingest-upfr.ts     PDF ingestion
docs/                      admin, security, incident response, engine API, ingestion
deploy/                    systemd unit, host env template, Postgres init
Dockerfile, docker-compose.yml   container deploy path (docs/deploy.md)
scrape/                    standalone tools that turn society member lists into CSV
gallery-*.tsx, product-*   leftover image-gallery template that still serves /gallery, /app and /login
```

UI rules for contributors are in `AGENTS.md` (Astryx components, no raw `<div>`, Romanian copy).
