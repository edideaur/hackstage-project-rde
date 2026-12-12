# Deploy — hackathon build to an EU host

Owner: **TBD** · Target: one Bun process on an EU VM or container, Postgres 16,
TLS terminated by a reverse proxy. This runbook is for the EDI-29 production
deployment. No deployment has been performed from this repository; the commands
below still need a host and credentials.

The app is a single Bun process (`server.ts`). It serves the React bundle, the
API, the PWA files and the public documents from the repository root. The schema
and the seed are applied on every boot (idempotent). There is no separate
migration command and no worker process unless `EMAIL_WORKER=1`.

## 1. Prerequisites

- [ ] EU host (region in the EU/EEA) with at least 2 vCPU, 2 GB RAM and 10 GB
  disk. Member data is personal data; keep it in the EU.
- [ ] Ubuntu 24.04 (or any distro with a current Bun build).
- [ ] Bun 1.4+ for the deploying user: `curl -fsSL https://bun.sh/install | bash`.
- [ ] Postgres 16 reachable from the host. A managed EU Postgres is fine.
- [ ] A domain name and DNS pointing at the host.
- [ ] Ports 80/443 open; 3000 stays closed to the internet.
- [ ] A backup target outside the host (object storage or a second disk).

### Postgres and pgvector

```sql
CREATE ROLE quorum LOGIN PASSWORD '<strong-password>';
CREATE DATABASE quorum OWNER quorum;
\c quorum
CREATE EXTENSION IF NOT EXISTS vector;   -- optional today, safe to install
```

The current schema stores `chunk.embedding` as `double precision[]` and does not
run `CREATE EXTENSION vector`, so **pgvector is not required by this build**. It
is listed here because the schema comment anticipates it and a managed Postgres
with pgvector avoids a migration later. Do not block the deploy on it.

`DATABASE_URL` example:

```
postgres://quorum:<password>@db.internal:5432/quorum?sslmode=require
```

## 2. Build

On the host, as the deploy user:

```bash
sudo useradd --create-home --shell /bin/bash quorum
sudo -iu quorum
git clone <repo-url> /srv/quorum && cd /srv/quorum
bun install --frozen-lockfile
bun run typecheck
bun test
bun run build            # -> dist/gallery
```

The compiled binary **requires `DATABASE_URL`**: it cannot load PGlite's wasm
assets. Use it in production (Postgres), and run it from the repository root
because `public/`, `data/documents/` and `data/engine/` are read by relative path.

CI builds the same artefact with `bun run build`. Keep `bun.lock` in sync.

## 3. Environment

Write `/etc/quorum.env`, owned by `quorum`, mode `600`. Never commit it.

### Required for a public deployment

| Variable | Value / how to generate | Why |
| --- | --- | --- |
| `NODE_ENV` | `production` | Secure cookies, no local demo operator |
| `HOST` | `127.0.0.1` (behind a local proxy) or `0.0.0.0` (container) | Listen address |
| `PORT` | `3000` | Bun's listen port |
| `DATABASE_URL` | `postgres://…` | Postgres; required by the compiled binary |
| `BETTER_AUTH_URL` | `https://quorum.example.org` | Public origin; must be HTTPS outside localhost |
| `BETTER_AUTH_SECRET` | `openssl rand -base64 32` (32+ chars) | Session signing |
| `BETTER_AUTH_DB_PATH` | `/var/lib/quorum/quorum-auth.sqlite` | Operator accounts and sessions; persistent disk |
| `GALLERY_LOGIN_EMAIL` | operator email | The only admin account |
| `GALLERY_LOGIN_PASSWORD_HASH` | see below | Admin password hash; never the plain password |

Generate the password hash on a trusted machine:

```bash
bun -e "console.log(await Bun.password.hash(process.argv[1]))" 'your long password'
```

If `GALLERY_LOGIN_*` or `BETTER_AUTH_SECRET` is incomplete, sign-in is disabled
with a warning, `/api/admin/*` answers 503, and the public/member areas still
work. That is a misconfiguration for production, not a safe default.

### Email (member notifications)

| Variable | Value | Why |
| --- | --- | --- |
| `EMAIL_TOKEN_SECRET` | `openssl rand -base64 32` | HMAC for unsubscribe links; production refuses to run without one (falls back to `BETTER_AUTH_SECRET`) |
| `EMAIL_WORKER` | `1` to enable, unset to disable | Background sender |
| `RESEND_API_KEY` | Resend API key | Without it, messages are recorded as `skipped` and logged |
| `EMAIL_FROM` | `Quorum <notificari@mail.example.ro>` | Verified sender |
| `EMAIL_WEBHOOK_SECRET` | random string | Authenticates `POST /api/email/webhook`; unset = 503 |
| `EMAIL_TICK_MS` | `60000` | Worker interval |

### Demo and engine flags

| Variable | Value in production | Why |
| --- | --- | --- |
| `DEMO_MODE` | unset for production; `1` only for a demo instance | Serves pre-generated summaries and cached Q&A, never calls the model |
| `LLM_API_URL` / `LLM_API_KEY` / `LLM_MODEL` | optional | Admin draft generation; without them the admin UI says the model is not configured |
| `ENGINE_API_URL` / `ENGINE_API_TOKEN` | optional | Live tracking engine; without them the earnings card is a labelled mock |
| `ENGINE_DEMO_TOKEN` / `ENGINE_DEMO_TOKENS` | comma-separated per-member tokens (optional) | Auth for `/api/uncounted-views`; unset = the endpoint returns 401 |
| `ENGINE_DEMO_TOKEN_HASHES` | comma-separated sha256 hex (optional) | Hash-only token storage |
| `ENGINE_DEMO_ISRC` | `ROGRA2600901` default | Which cached engine song is attached to `/api/earnings` |
| `ENGINE_DEMO_CACHE_DIR` | `data/engine` default | Cache directory for the illustrative dataset |
| `YOUTUBE_API_KEY` | unset | Only needed to regenerate the engine cache; never commit it |

### Push and errors

| Variable | Value | Why |
| --- | --- | --- |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | generated once per environment | Web push; without all three the feature reports `enabled: false` |
| `SENTRY_DSN` | project DSN, or empty `SENTRY_DSN=` | Server error reporting; empty disables it |

## 4. Migrate, seed, ingest

Boot applies `src/server/schema.sql` and the idempotent seed. To do the document
work before the first request:

```bash
cd /srv/quorum
set -a; . /etc/quorum.env; set +a
bun run ingest:upfr          # indexes data/documents/upfr-politica-2026.pdf
# optional for a demo instance, after ingestion:
bun run demo:precache
bun run smoke                # starts dist/gallery on a free port with DATABASE_URL
```

`ingest:upfr` recomputes the PDF hash, skips if unchanged, and exits non-zero if
a seeded citation no longer appears word for word. Run it once per fresh
database; it is safe to re-run.

Order matters: `ingest:upfr` before `demo:precache`, and `bun run build` after
`demo:precache` if the instance runs `DEMO_MODE=1` (the demo JSON is imported at
build time).

## 5. systemd

`/etc/systemd/system/quorum.service`:

```ini
[Unit]
Description=Quorum
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=quorum
WorkingDirectory=/srv/quorum
EnvironmentFile=/etc/quorum.env
ExecStart=/srv/quorum/dist/gallery
Restart=on-failure
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/quorum /srv/quorum/data
StateDirectory=quorum

[Install]
WantedBy=multi-user.target
```

`ReadWritePaths` must include the database/auth directories and `data/` (engine
cache, proofs). `BETTER_AUTH_DB_PATH` should live under `/var/lib/quorum`.
If you run `bun ./server.ts` instead of the binary, set `ExecStart=/usr/bin/bun
/srv/quorum/server.ts` and keep `WorkingDirectory`.

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now quorum
sudo journalctl -u quorum -f
```

## 6. TLS and reverse proxy

Terminate TLS at the proxy and forward to `127.0.0.1:3000`. Keep
`NODE_ENV=production` so cookies are `Secure`.

### Caddy (simplest, automatic certificates)

`/etc/caddy/Caddyfile`:

```caddyfile
quorum.example.org {
    encode zstd gzip
    request_body {
        max_size 6MB
    }
    header {
        Strict-Transport-Security "max-age=31536000; includeSubDomains"
        X-Content-Type-Options "nosniff"
        Referrer-Policy "strict-origin-when-cross-origin"
        -Server
    }
    reverse_proxy 127.0.0.1:3000
}
```

### nginx alternative

```nginx
server {
    listen 443 ssl http2;
    server_name quorum.example.org;
    client_max_body_size 6m;          # membership proof upload is capped at 5 MB
    ssl_certificate     /etc/letsencrypt/live/quorum.example.org/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/quorum.example.org/privkey.pem;
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Redirect port 80 to 443. Do not cache `/api/*`; the app already sends
`Cache-Control: no-store` on session and admin responses.

Known proxy limitation: the app derives the client IP from the socket
(`server.requestIP`), not from `X-Forwarded-For`, so audit and rate-limit IPs will
be the proxy's address. Fixing that is application work, not a deploy setting.

## 7. Smoke test

`scripts/smoke.ts` starts a server on a free port, polls `/api/health`, and checks
`/`, `/members`, `/manifest.webmanifest`, `/icons/icon.svg`,
`/api/assembly?id=upfr-aga-2026`, `/api/report` and an anonymous
`/api/admin/overview` (must be 403). It always stops the child and deletes its
temporary directory.

```bash
# On the host, after deploy: compiled binary + the production DATABASE_URL.
DATABASE_URL='postgres://…' bun run smoke

# From anywhere against the running deployment (no child process).
SMOKE_BASE_URL=https://quorum.example.org bun run smoke
```

`bun run smoke` with no `DATABASE_URL` falls back to `bun ./server.ts` + a
throwaway PGlite directory, because the standalone binary cannot embed PGlite's
`pglite.data` / `pglite.wasm` / `initdb.wasm`. The route assertions are the same,
but the binary itself is only exercised in the `DATABASE_URL` path. This is a
documented limitation, not a passing production check.

Notes:

- When it starts a server, the script pins `LLM_*`, `ENGINE_*`,
  `YOUTUBE_API_KEY` and `SENTRY_DSN` to empty so a developer `.env` cannot leak
  into the test, and sets a throwaway auth database so the 403 is real (not a
  503 from disabled sign-in).
- Running it against the production database applies the idempotent schema/seed
  and writes one `admin.access_denied` audit row. `SMOKE_BASE_URL` skips the
  schema/seed (it starts no server), but the 403 check still adds one audit row.
  Use staging for routine runs.
- Exit code is non-zero if any check fails.

Verified locally on 2026-12-12: the `binary` path ran against a disposable
Postgres 16 instance (Podman container, not a deployment) and passed 8/8 checks,
including `database=postgres` and the anonymous 403. The `source` path passed
8/8 against a throwaway PGlite directory. See the EDI-29 report for the pasted
output; the real host run is still pending.

## 8. Backup and restore

Back up the database, the operator SQLite file and `/etc/quorum.env`. Source
documents are in git. Encrypt backups; they contain member names, memberships,
vote intentions and proofs.

```bash
pg_dump --format=custom --file=quorum-$(date +%F).dump "$DATABASE_URL"
sqlite3 "$BETTER_AUTH_DB_PATH" ".backup 'quorum-auth-$(date +%F).sqlite'"
```

Restore:

```bash
pg_restore --clean --if-exists --no-owner --dbname="$DATABASE_URL" quorum-YYYY-MM-DD.dump
```

The full procedure, including the PGlite variant, is in `README.md`
("Backup and restore"). Test a restore into an empty database before launch.
Deleting a member cascades to sessions, memberships, intentions, backings and
proxy forms; old backups still contain them.

## 9. Go-live checklist

- [ ] DNS resolves; certificate valid; HTTP redirects to HTTPS.
- [ ] `NODE_ENV=production`; `BETTER_AUTH_URL` is `https://…`.
- [ ] Admin sign-in works with the real operator; `/admin` loads.
- [ ] Anonymous `/api/admin/overview` returns 403, not 503.
- [ ] `bun run smoke` passes in `binary` mode with the production `DATABASE_URL`.
- [ ] `/api/health` returns `{"status":"ok","database":"postgres",...}`.
- [ ] Restart `quorum` and confirm the assembly and proposal backer counts are
  unchanged (seed is idempotent).
- [ ] `ingest:upfr` ran; the assembly citations still resolve to pages.
- [ ] `DEMO_MODE` is unset (unless this is the demo instance).
- [ ] `EMAIL_WORKER`/`RESEND_*` match the intended state; send one test email.
- [ ] Backups scheduled and one restore tested.
- [ ] `journalctl -u quorum` has no 500s; Sentry receives a test event or is
  deliberately disabled.
- [ ] `data/engine/` contains the illustrative dataset and the UI still says
  "ilustrativ"; no YouTube numbers are presented as reported.

## 10. Rollback

```bash
sudo systemctl stop quorum
cd /srv/quorum && git checkout <previous-tag-or-commit>
bun install --frozen-lockfile && bun run build
sudo systemctl start quorum
```

The schema is additive (`CREATE TABLE IF NOT EXISTS`); a code rollback does not
need a database rollback unless a migration changed an existing table. Keep the
last two database dumps.

## 11. What still needs a human

- An EU host, domain, DNS and TLS certificate.
- Postgres credentials and a decision on pgvector.
- The operator email and password hash.
- Resend/VAPID/Sentry credentials, if those features are enabled.
- Running the deploy and pasting the real `bun run smoke` output into the issue.
- A backup/restore drill on the real host.
