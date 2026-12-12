# Security posture (beta)

This is the beta's security baseline before real member data arrives (EDI-60). It says what the code enforces, what the operator must configure, and what to do when something goes wrong. Admin 2FA is a separate piece of work (EDI-62, see `docs/admin.md`); everything below assumes it is enabled before the beta.

## What the server enforces

All of it lives in `src/server/security.ts` and is wired into `server.ts` through `security.serveOptions(...)`, so every route, static file and the HTML shell passes through it.

| Control | Behaviour |
| --- | --- |
| Security headers | `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin` on every response. `Strict-Transport-Security` (1 year, includeSubDomains) when `NODE_ENV` is not `development`. A handler that sets one of these itself wins. |
| CSP | Production: `default-src 'self'`; scripts from `'self'` only; `style-src 'self' 'unsafe-inline'` (Astryx/StyleX inject style rules at runtime); `connect-src 'self'` plus the Sentry host; `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`. Development additionally allows inline scripts and websockets for hot reload. Add origins with `CSP_CONNECT_SRC` (space separated). |
| CSRF | Every `POST`, `PUT`, `PATCH`, `DELETE` is rejected with 403 when `Origin` is present and is neither the request's own host nor in the allow list, or when `Sec-Fetch-Site` is `cross-site`/`same-site` without an allowed `Origin`. Requests with neither header (curl, server-to-server) pass: they are not browser requests, so cookies cannot be ridden. Allow list: origin of `BETTER_AUTH_URL` plus `APP_ORIGIN` (comma separated). Behind a proxy that rewrites `Host`, set one of them to the public origin. **Exemption:** `/api/email/webhook` skips the Origin check because the provider cannot send one; it authenticates with the `EMAIL_WEBHOOK_SECRET` shared secret (`x-webhook-secret`, Bearer token or `?secret=`) in `src/server/email-api.ts`. No route is exempt from rate limits or response headers. |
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
| `/api/member/membership-proof` (upload) | POST | session | 10 / 10 min |
| `/api/member/membership-proof` (upload) | POST | IP | 40 / 10 min |
| `/api/email/unsubscribe` (link abuse) | GET, POST | IP | 60 / 10 min |
| `/api/auth/sign-in/*` (admin) | POST | IP | 20 / 15 min, plus lockout above |
| `/api/auth/two-factor/*` (admin) | POST | IP | 20 / 15 min, plus lockout above |
| any `/api/*` write | POST, PUT, PATCH, DELETE | IP | 600 / min |
| any `/api/*` | all | IP | 1200 / min |

Counters are keyed by the hashed `quorum_member` token (when present) or the hashed client IP; raw addresses and tokens are never kept. Local development and the test harness set `SECURITY_RATE_LIMITS=off` (`src/server/test-helpers.ts`) so a test run does not trip a limit; the unit and integration tests then enable it explicitly. Never leave it off in production — the server warns at startup if you do.

`/api/ask` additionally keeps its own 20 questions per member per hour (`ask-api.ts`). The IP limits are deliberately high because a whole assembly room may share one NAT address.

Limits are per process. If the app is ever scaled to more than one instance, move the counters to Postgres or a shared cache; until then run a single instance.

Behind a reverse proxy every request arrives from the proxy's address. Set `TRUSTED_PROXY_IP_HEADER` to a header your edge always overwrites (for example `fly-client-ip` or `cf-connecting-ip`); never to a header a client can set. Without it the limiter uses the socket address. Better Auth's own limiter is fed by `auth-server.ts`, which also uses the socket address.

### Admin 2FA (EDI-62)

This issue does not implement two-factor authentication; EDI-62 adds it. The routes it exposes (`/api/auth/two-factor/*`) already pass through this wrapper: same-origin POSTs pass CSRF, the routes are rate-limited (20 / 15 min per IP) and every 4xx counts toward the sign-in lockout. Enabling 2FA therefore needs no change in `security.ts`; after that merge, verify a sign-in reaches the TOTP challenge and a wrong code returns 4xx rather than 403/429.

## Secrets

- Production secrets live in the host's secret store (Fly secrets, Render/Railway env groups, Vault, ...), never in the repo, `.env` files committed to git, or the image. `.gitignore` already excludes `.env*`.
- Secrets in use: `BETTER_AUTH_SECRET` (>= 32 random chars), `GALLERY_LOGIN_PASSWORD_HASH`, `DATABASE_URL`, `LLM_API_KEY`, `ENGINE_API_TOKEN`, `SENTRY_DSN`, plus any VAPID/email keys added by the notification work.
- The image must not contain `.env`, `data/quorum-db`, `quorum-auth.sqlite*` or the demo credentials. Build with a `.dockerignore` that excludes them and scan the image (below).
- Logs: the server does not log request bodies, cookies, headers, tokens, passwords or environment values. Audited for EDI-60: sign-in auditing stores the attempted email and a hashed IP in the database (not in logs); `handleServerError` logs one JSON line with a `requestId` and stack; the email worker logs counts, never addresses; push logs a member id and status, never the subscription. Sentry is initialised with `userInfo`, `cookies`, `httpHeaders`, `httpBodies`, query params and stack variables all disabled (`sentry/data-collection.ts`); keep it that way. Do not enable request logging in the host's proxy for `Authorization`/`Cookie` headers or bodies.

### Rotating `BETTER_AUTH_SECRET`

Rotating invalidates every admin session (members are unaffected, their sessions are random tokens in Postgres). Rotate: before launch, every 6 months, when anyone with access leaves, and immediately on suspected exposure.

1. Generate: `openssl rand -base64 48`.
2. Store it in the host vault as the new `BETTER_AUTH_SECRET` (do not paste it in chat, tickets or shell history).
3. Redeploy/restart. Admins sign in again (password + 2FA).
4. Revoke the old value in the vault history and confirm the old value appears nowhere else (`git log -S`, CI variables, local `.env`).

To rotate admin credentials too: generate a new hash with `bun -e "console.log(await Bun.password.hash(process.argv[1]))" '<new password>'`, set `GALLERY_LOGIN_PASSWORD_HASH`, restart (startup replaces the operator's password and deletes its sessions). Rotate `LLM_API_KEY`, `ENGINE_API_TOKEN` and `DATABASE_URL` credentials at their providers, then update the vault.

## Dependency and container scanning

`.github/workflows/ci.yml` runs two jobs on every pull request and push to `main`:

- `check`: install, typecheck, `bun test`, build, plus `bun audit` (report) and `bun audit --audit-level=high` (blocking).
- `security`: `bun audit --audit-level=high`, then Trivy (`aquasecurity/trivy-action`) scanning the repository for committed secrets and misconfiguration at `HIGH,CRITICAL`; the workflow fails on a finding. There is no `Dockerfile` yet, so the image build and `trivy image` steps are conditional on `hashFiles('Dockerfile')` and start running as soon as one is added — CI does not reference a file that does not exist.

Run the same checks locally before a release:

```sh
bun install --frozen-lockfile
bun audit --audit-level=high                    # fail on high/critical advisories
bun audit --production --audit-level=moderate   # runtime dependencies only, stricter
trivy fs --scanners secret,misconfig --severity HIGH,CRITICAL --exit-code 1 .
# once a Dockerfile exists
docker build -t quorum:ci . && trivy image --exit-code 1 --severity HIGH,CRITICAL --ignore-unfixed quorum:ci
```

Alternatives that give the same coverage: `grype quorum:ci --fail-on high`, `gitleaks detect` for committed secrets. Enable Dependabot or Renovate security updates for npm and the base image. Nightly runs on `main` are the operator's job until a scheduled workflow is added.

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
- Daily logical backup in addition to the provider's snapshots (protects against provider-account loss), encrypted client-side and stored in an EU bucket in a different account than the database. `scripts/backup.ts` does this without ever writing plaintext to disk:

```sh
DATABASE_URL="$DATABASE_URL" \
BACKUP_AGE_RECIPIENT="$BACKUP_AGE_PUBLIC_KEY" \
bun run backup --out /var/backups/quorum --retain-days 30
# -> /var/backups/quorum/quorum-20261212T020000Z.dump.age (mode 0600)

# GPG instead of age
DATABASE_URL="$DATABASE_URL" BACKUP_GPG_RECIPIENT=ops@example.org bun run backup

# upload to the EU bucket with server-side encryption and a 30-day lifecycle rule
aws s3 cp --sse AES256 /var/backups/quorum/quorum-*.dump.age s3://quorum-backups-eu/
```

  The script streams `pg_dump --format=custom` into `age`/`gpg`, refuses a non-Postgres or empty `DATABASE_URL`, deletes a partial file on failure and prunes old backups. It never prints the connection string (redacted from errors) or the key. Schedule it with cron/systemd at 02:00 UTC and alert if no file appeared in 26 hours or the newest file is under 1 KB. The `age` private key is kept offline by two named people and in the vault; it is never on the app host. The auth store (`BETTER_AUTH_DB_PATH`, SQLite) holds only the operator account and sessions and can be recreated from `GALLERY_LOGIN_*`; still include it in the daily job if it holds more than the operator.
- Monitoring: the job alerts when no new backup appeared in 26 hours or the file is suspiciously small.

### Restore drill (quarterly, and before launch)

1. Create a scratch Postgres in the same EU region. Never restore over production for a drill.
2. Run the drill script, which decrypts, restores, prints row counts and measures elapsed time:

```sh
BACKUP_FILE=/var/backups/quorum/quorum-<stamp>.dump.age \
BACKUP_AGE_IDENTITY=/secure/age-key.txt \
SCRATCH_DATABASE_URL=postgres://.../quorum_restore_20261212 \
bun run backup:restore-drill
```

   The script refuses a scratch URL equal to `DATABASE_URL`, refuses a database name that does not contain `scratch`, `restore`, `drill` or `test` (override with `--force` only for a disposable database), and removes the decrypted temp file in `finally`. A plain `.dump` or `.gpg` file works too.
3. Start the app against it: `DATABASE_URL="$SCRATCH_DATABASE_URL" PORT=3999 NODE_ENV=development bun ./server.ts`, then check `GET /api/health`, `GET /api/societies`, and sign in as a test member.
4. Compare the printed counts of `member`, `proposal`, `backing`, `assembly` with production.
5. Record the date, backup age (RPO), time taken (RTO), who ran it and any problem in the drill log. Targets: RPO 24 h (1 h with PITR), RTO 4 h. Destroy the scratch database and decrypted dump afterwards.

## Incident response

The one-page runbook is [`docs/incident-response.md`](./incident-response.md): who is called, severity levels, containment, evidence preservation, the 72-hour GDPR/ANSPDCP note and the member notification template. Keep the contact table filled in before real member data arrives.

## Verifying the headers and limits

After every deploy, spot-check the public paths (all should carry CSP, `nosniff`, `DENY`, referrer policy and, outside development, HSTS):

```sh
for path in / /members /members/assemblies/upfr-aga-2026 /api/health /manifest.webmanifest /api/auth/get-session /no-such-page; do
  curl -sI "https://<host>$path" | grep -Ei '^(HTTP/|content-security-policy|x-content-type-options|x-frame-options|referrer-policy|strict-transport-security)'
done
# a blocked cross-origin write
curl -s -o /dev/null -w '%{http_code}\n' -X POST 'https://<host>/api/member/session' \
  -H 'Origin: https://evil.example' -H 'Content-Type: application/json' -d '{"name":"Test","consent":true}'
# a rate-limited API after the limit (429 + Retry-After)
curl -s -D - -o /dev/null 'https://<host>/api/email/unsubscribe?token=invalid' | head -20
```

## Checklist before real member data

- [ ] `NODE_ENV=production`, `BETTER_AUTH_URL` is https, `APP_ORIGIN` set if behind a proxy that rewrites `Host`.
- [ ] `TRUSTED_PROXY_IP_HEADER` set to the edge's client-IP header (or the app is directly exposed).
- [ ] Secrets only in the host vault; `BETTER_AUTH_SECRET` freshly rotated.
- [ ] Admin 2FA enforced (EDI-62); local demo credential path unreachable in production.
- [ ] CI runs the scan commands above and blocks on failure.
- [ ] Daily encrypted EU backup running; one restore drill completed and logged.
- [ ] Incident contacts filled in above.
- [ ] `curl -sI https://<host>/` shows CSP, HSTS, nosniff, frame protections.

---

## Admin two-factor operations (EDI-62)

This page covers the admin two-factor gate, its audit trail and its lockout. The enrollment and recovery runbook lives in `docs/admin.md`.

## Threat model

The public and member areas are separate from `/admin`. The only admin account is the operator created by `createAuth()` in `auth-server.ts`. Production admin access requires all three:

1. the operator email + password,
2. a valid TOTP code from the enrolled authenticator, or one unused recovery code,
3. a Better Auth session whose user has `twoFactorEnabled` set.

`requireAdmin()` in `src/server/admin-api.ts` enforces step 3 on every admin API call. The UI is not the boundary: a session without a completed second factor gets 403 even if it has a valid password session (for example during first-time enrollment).

## Better Auth two-factor setup

`auth-server.ts` enables `twoFactor()` with:

- `issuer: 'Quorum'`, 6 digits, 30-second period;
- ten recovery codes of 10 characters, stored encrypted (`storeBackupCodes: 'encrypted'`);
- account lockout at 5 consecutive failed verifications for 15 minutes.

The plugin migration runs through the same `getMigrations(auth.options)` path as the rest of the auth schema. It adds `user.twoFactorEnabled`, the `twoFactor` table (`secret`, encrypted `backupCodes`, `verified`, `failedVerificationCount`, `lockedUntil`) and the verification rows used for the short-lived sign-in challenge.

## Proxy and headers

Only these auth endpoints are exposed to the app layer (`createAuthTwoFactorRoutes` in `src/server/admin-2fa.ts`):

- `POST /api/auth/two-factor/enable`
- `POST /api/auth/two-factor/verify-totp`
- `POST /api/auth/two-factor/verify-backup-code`
- `POST /api/auth/two-factor/generate-backup-codes`
- `POST /api/auth/two-factor/disable`

The proxy always answers with `Cache-Control: no-store` and injects the connection address into the `x-quorum-auth-ip` header used by Better Auth, instead of trusting a client-supplied forwarding header. `disable` additionally verifies a current TOTP code before forwarding, so password alone cannot turn 2FA off.

## Lockout policy

Two independent counters protect the challenge:

| Layer | Where | Threshold | Window | Lock |
| --- | --- | --- | --- | --- |
| Admin 2FA limiter | `src/server/admin-2fa.ts` (per process, keyed by connection IP) | 5 failed codes | 15 minutes | 15 minutes, answers 429 |
| Better Auth account lockout | `twoFactor.failedVerificationCount` / `lockedUntil` | 5 consecutive failures | persists in the auth DB | 15 minutes |
| Better Auth challenge budget | verification row per sign-in challenge | 5 attempts | challenge lifetime (10 minutes) | challenge invalidated, new sign-in required |

A successful TOTP or recovery code clears both the in-memory counter and the account counter. The in-memory map resets when the process restarts; the database lockout survives restarts. Generic Better Auth rate limits still apply per IP: sign-in 10/minute, 2FA enable/disable 10/minute, verification 20/minute.

The limiter is deliberately not configurable by an environment variable. Changing the policy means changing code, tests and this table together.

## Audit events

`logAudit()` writes these rows (details never contain a TOTP code, recovery code, secret or password):

| Action | Actor | Detail |
| --- | --- | --- |
| `admin.2fa.enabled` | operator email | factor `totp` |
| `admin.2fa.disabled` | operator email | — |
| `admin.2fa.verify_failed` | operator email or `operator` | factor, HTTP status, plugin error code, attempt count |
| `admin.2fa.lockout` | operator email or `operator` | factor, failed-attempt limit, `lockedUntil` |
| `admin.access_denied` | operator email or `anonim` | method, status 403, `reason: two_factor_required` when applicable |

Every event carries `ip_hash` from `hashIp()`, so the raw client address is never stored. Sign-in attempts keep the existing `admin.signin` / `admin.signin_failed` events.

## Development exemption

When `NODE_ENV=development`, the server listens on loopback **and** no operator credentials are configured, `createAuth()` seeds `demo@everyday.gallery` / `gallery-preview` and `server.ts` passes `enforceTwoFactor: false`. This is the only exemption: any deployment with configured operator credentials enforces 2FA even if `NODE_ENV=development`. There is no `SKIP_2FA` variable.

## Operational checklist

- Keep `BETTER_AUTH_DB_PATH` on persistent storage with tight file permissions; it holds the encrypted TOTP secret, recovery codes and sessions.
- Set `BETTER_AUTH_SECRET` (32+ characters) and `AUDIT_IP_SALT` in production. Rotating `BETTER_AUTH_SECRET` invalidates sessions and makes stored encrypted 2FA material unrecoverable.
- Keep `AUDIT_IP_SALT` stable so lockout and access-denied rows stay comparable.
- Store recovery codes offline, not in the repository or chat. Regenerate them from **Securitate** if they may have leaked.
- Review `admin.2fa.verify_failed` and `admin.2fa.lockout` rows after a lockout; repeated failures from one hash are a credential-stuffing signal.
- Test recovery on a second device before relying on it.

