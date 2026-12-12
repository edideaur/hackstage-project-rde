# Security posture (beta)

This is the beta's security baseline before real member data arrives (EDI-60). It says what the code enforces, what the operator must configure, and what to do when something goes wrong. Admin 2FA is a separate piece of work (EDI-62, see `docs/admin.md`); everything below assumes it is enabled before the beta.

## What the server enforces

All of it lives in `src/server/security.ts` and is wired into `server.ts` through `security.serveOptions(...)`, so every route, static file and the HTML shell passes through it.

| Control | Behaviour |
| --- | --- |
| Security headers | `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin` on every response. `Strict-Transport-Security` (1 year, includeSubDomains) when `NODE_ENV` is not `development`. A handler that sets one of these itself wins. |
| CSP | Production: `default-src 'self'`; scripts from `'self'` only; `style-src 'self' 'unsafe-inline'` (Astryx/StyleX inject style rules at runtime); `connect-src 'self'` plus the Sentry host; `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`. Development additionally allows inline scripts and websockets for hot reload. Add origins with `CSP_CONNECT_SRC` (space separated). |
| CSRF | Every `POST`, `PUT`, `PATCH`, `DELETE` is rejected with 403 when `Origin` is present and is neither the request's own host nor in the allow list, or when `Sec-Fetch-Site` is `cross-site`/`same-site` without an allowed `Origin`. Requests with neither header (curl, server-to-server) pass: they are not browser requests, so cookies cannot be ridden. Allow list: origin of `BETTER_AUTH_URL` plus `APP_ORIGIN` (comma separated). Behind a proxy that rewrites `Host`, set one of them to the public origin. |
| Cookies | Member session `quorum_member`: `HttpOnly; SameSite=Lax; Path=/`, plus `Secure` whenever `NODE_ENV=production` or `BETTER_AUTH_URL` is https. Admin session `quorum.session_token` (Better Auth): `HttpOnly; SameSite=Lax`, `Secure` when `BETTER_AUTH_URL` is https (required outside localhost). Session tokens are stored hashed (member) in Postgres. |
| Rate limits | In-memory sliding window per process, see the table below. Responses are 429 with `Retry-After` and a Romanian message. |
| Sign-in lockout | 5 failed sign-ins (any 4xx on `/api/auth/sign-in/*` or `/api/auth/two-factor/*`) from one IP in 15 minutes lock that IP for 15 minutes. 10 failures against one email (from any IPs) lock that account's sign-in for 15 minutes. A success resets the counters. Locked attempts return 429 even with the right password. Trade-off: an attacker who knows the admin email can keep the admin out of sign-in; use the break-glass step in the incident section. Better Auth's own limiter (10 sign-ins per minute) stays on underneath. |

### Rate-limit table

Keep this table in sync with `rateRules` in `src/server/security.ts`. "session" means the `quorum_member` cookie (hashed in memory); requests without it fall back to the IP.

| Route | Methods | Key | Limit |
| --- | --- | --- | --- |
| `/api/member/session` (create member) | POST | IP | 30 / 10 min |
| `/api/ask` | POST | session | 40 / 10 min |
| `/api/ask` | POST | IP | 300 / 10 min |
| `/api/member/backing` | PUT, DELETE | session | 60 / min |
| `/api/member/backing` | PUT, DELETE | IP | 300 / min |
| `/api/member/intention` | PUT, DELETE | session | 60 / min |
| `/api/member/intention` | PUT, DELETE | IP | 300 / min |
| `/api/auth/sign-in/*` (admin) | POST | IP | 20 / 15 min, plus lockout above |
| `/api/auth/two-factor/*` (admin) | POST | IP | 20 / 15 min, plus lockout above |
| any `/api/*` write | POST, PUT, PATCH, DELETE | IP | 600 / min |
| any `/api/*` | all | IP | 1200 / min |

`/api/ask` additionally keeps its own 20 questions per member per hour (`ask-api.ts`). The IP limits are deliberately high because a whole assembly room may share one NAT address.

Limits are per process. If the app is ever scaled to more than one instance, move the counters to Postgres or a shared cache; until then run a single instance.

Behind a reverse proxy every request arrives from the proxy's address. Set `TRUSTED_PROXY_IP_HEADER` to a header your edge always overwrites (for example `fly-client-ip` or `cf-connecting-ip`); never to a header a client can set. Without it the limiter uses the socket address. Better Auth's own limiter is fed by `auth-server.ts`, which also uses the socket address.

## Secrets

- Production secrets live in the host's secret store (Fly secrets, Render/Railway env groups, Vault, ...), never in the repo, `.env` files committed to git, or the image. `.gitignore` already excludes `.env*`.
- Secrets in use: `BETTER_AUTH_SECRET` (>= 32 random chars), `GALLERY_LOGIN_PASSWORD_HASH`, `DATABASE_URL`, `LLM_API_KEY`, `ENGINE_API_TOKEN`, `SENTRY_DSN`, plus any VAPID/email keys added by the notification work.
- The image must not contain `.env`, `data/quorum-db`, `quorum-auth.sqlite*` or the demo credentials. Build with a `.dockerignore` that excludes them and scan the image (below).
- Logs: the code does not log request bodies, cookies, headers, tokens or env values (audited for EDI-60: the only `console` output in the server is startup/config warnings that name variables, never print them). Sentry is initialised with `userInfo`, `cookies`, `httpHeaders`, `httpBodies`, query params and stack variables all disabled (`sentry/data-collection.ts`); keep it that way. Do not enable request logging in the host's proxy for `Authorization`/`Cookie` headers or bodies.

### Rotating `BETTER_AUTH_SECRET`

Rotating invalidates every admin session (members are unaffected, their sessions are random tokens in Postgres). Rotate: before launch, every 6 months, when anyone with access leaves, and immediately on suspected exposure.

1. Generate: `openssl rand -base64 48`.
2. Store it in the host vault as the new `BETTER_AUTH_SECRET` (do not paste it in chat, tickets or shell history).
3. Redeploy/restart. Admins sign in again (password + 2FA).
4. Revoke the old value in the vault history and confirm the old value appears nowhere else (`git log -S`, CI variables, local `.env`).

To rotate admin credentials too: generate a new hash with `bun -e "console.log(await Bun.password.hash(process.argv[1]))" '<new password>'`, set `GALLERY_LOGIN_PASSWORD_HASH`, restart (startup replaces the operator's password and deletes its sessions). Rotate `LLM_API_KEY`, `ENGINE_API_TOKEN` and `DATABASE_URL` credentials at their providers, then update the vault.

## Dependency and container scanning

CI (owned elsewhere) should run these on every pull request and nightly on `main`; any failure blocks merge:

```sh
bun install --frozen-lockfile
bun audit --audit-level=high              # fails on high/critical advisories
bun audit --production --audit-level=moderate   # runtime dependencies only, stricter
# Container image (once a Dockerfile exists)
docker build -t quorum:ci .
trivy image --exit-code 1 --severity HIGH,CRITICAL --ignore-unfixed quorum:ci
trivy fs --scanners secret,vuln --exit-code 1 --severity HIGH,CRITICAL .
```

Alternatives that give the same coverage: `grype quorum:ci --fail-on high`, `gitleaks detect` for committed secrets. Enable Dependabot or Renovate security updates for npm and the base image.

### Patch SLA

| Severity (CVSS / vendor rating) | Fix or mitigate within |
| --- | --- |
| Critical, or actively exploited | 48 hours |
| High | 7 days |
| Moderate | 30 days |
| Low | Next regular dependency update |

Accepted risks (no fix available) need an entry with owner, reason and review date in the PR that adds `--ignore=<GHSA-id>` to the audit command. Re-run `bun audit` before every release. Pin the base image by digest and rebuild weekly to pick up OS patches.

## Backups and restore drill

Requirements: daily, encrypted, in the EU, with a tested restore.

- Database: managed Postgres in an EU region (for example Frankfurt `eu-central-1`, Paris, Amsterdam) with point-in-time recovery on, 14 days retention. The app runs against it through `DATABASE_URL`. PGlite (`data/quorum-db`) is for development only and must not hold member data in production.
- Daily logical backup in addition to the provider's snapshots (protects against provider-account loss), encrypted client-side and stored in an EU bucket in a different account than the database:

```sh
pg_dump --format=custom --no-owner "$DATABASE_URL" \
  | age -r "$BACKUP_AGE_PUBLIC_KEY" \
  > "quorum-$(date -u +%Y%m%dT%H%M%SZ).dump.age"
# upload to the EU bucket with server-side encryption and a 30-day lifecycle rule
```

  The `age` private key is kept offline by two named people and in the vault; it is never on the app host. The auth store (`BETTER_AUTH_DB_PATH`, SQLite) holds only the operator account and sessions and can be recreated from `GALLERY_LOGIN_*`; still include it in the daily job if it holds more than the operator.
- Monitoring: the job alerts when no new backup appeared in 26 hours or the file is suspiciously small.

### Restore drill (quarterly, and before launch)

1. Create a scratch Postgres in the same EU region. Never restore over production for a drill.
2. Fetch the latest backup and decrypt: `age -d -i key.txt quorum-<stamp>.dump.age > restore.dump`.
3. Restore: `pg_restore --no-owner --dbname "$SCRATCH_DATABASE_URL" restore.dump`.
4. Start the app against it: `DATABASE_URL="$SCRATCH_DATABASE_URL" PORT=3999 NODE_ENV=development bun ./server.ts`, then check `GET /api/health`, `GET /api/societies`, and sign in as a test member.
5. Compare row counts of `member`, `proposal`, `backing`, `assembly` with production.
6. Record the date, backup age (RPO), time taken (RTO), who ran it and any problem in the drill log. Targets: RPO 24 h (1 h with PITR), RTO 4 h. Destroy the scratch database and decrypted dump afterwards.

## Incident response note

Template: copy it into the incident ticket and fill it in as you go.

**Who is called (in order)**

1. On-call engineer: `<name, phone>`; backup: `<name, phone>`.
2. Product owner / data controller contact: `<name, phone>`. Decides on member communication.
3. Legal / DPO: `<name, email>`. Required for any personal-data exposure.

**First hour**

- Contain: rotate the affected secret (see above), sign out all admins (rotate `BETTER_AUTH_SECRET`), delete member sessions if member tokens may be exposed (`DELETE FROM member_session;`), block the abusive IP at the edge, or take the site to maintenance.
- Break-glass for a locked admin account: restart the process (the lockout is in memory and clears on restart) after confirming the attempts were not an attack in progress.
- Preserve evidence: copy host logs and the database backup before changing anything.
- Write the timeline: when it started, when detected, who knew what.

**Personal data**

If member personal data (names, society memberships, uploaded membership proof, intentions) may have been exposed, the controller must notify the Romanian data protection authority (ANSPDCP) within 72 hours of becoming aware (GDPR Art. 33), and affected members without undue delay when the risk is high (Art. 34). Voting intentions are private by design; state clearly whether they were reachable.

**How members are told**

- Channels, in order: in-app banner on `/members`, then email and push notification to affected members (EDI-49 / EDI-50), then a note on the public page.
- Message in Romanian, plain language, no blame: what happened, what data was involved, what we did, what members should do (usually nothing; for session exposure, that they were signed out), a contact address, and when the next update comes.
- Template: "Pe `<data>` am descoperit că `<ce s-a întâmplat>`. Au fost afectate: `<date>`. Am făcut deja: `<măsuri>`. Ce ai de făcut: `<pași sau „nimic”>`. Întrebări: `<email>`. Revenim cu o actualizare până pe `<data>`."

**After**

Blameless review within 5 working days, with owners and dates for follow-ups; update this document if the process failed anywhere.

## Checklist before real member data

- [ ] `NODE_ENV=production`, `BETTER_AUTH_URL` is https, `APP_ORIGIN` set if behind a proxy that rewrites `Host`.
- [ ] `TRUSTED_PROXY_IP_HEADER` set to the edge's client-IP header (or the app is directly exposed).
- [ ] Secrets only in the host vault; `BETTER_AUTH_SECRET` freshly rotated.
- [ ] Admin 2FA enforced (EDI-62); local demo credential path unreachable in production.
- [ ] CI runs the scan commands above and blocks on failure.
- [ ] Daily encrypted EU backup running; one restore drill completed and logged.
- [ ] Incident contacts filled in above.
- [ ] `curl -sI https://<host>/` shows CSP, HSTS, nosniff, frame protections.
