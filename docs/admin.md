# Admin access and 2FA

## Sign-in and the 2FA gate

- Admin accounts use Better Auth email + password at `/login?next=/admin`, then TOTP (or a one-time recovery code).
- Better Auth's `twoFactor` plugin is enabled in `auth-server.ts` with issuer **Quorum**, 6-digit / 30-second TOTP and ten encrypted recovery codes.
- Every admin API route goes through `requireAdmin()` in `src/server/admin-api.ts`.
- A member session (`quorum_member` cookie) is not accepted by admin routes.
- The admin UI only hides links; it is not the security boundary.

**Production always enforces 2FA.** `server.ts` passes `enforceTwoFactor: !isLocalDemo(hostname, development)` to `createAdminRoutes()`, so any deployment with configured operator credentials (including a development build outside the local demo) gets 403 from every admin API until the session's user has `twoFactorEnabled`. There is no `SKIP_2FA` or other environment bypass. The one exemption is the local development demo described below.

Local demo credentials come from `createAuth()` in `auth-server.ts`: when the server runs in development on localhost without configured credentials, the operator is `demo@everyday.gallery` / `gallery-preview` and 2FA is not required. This path does not exist outside development. Production must set `GALLERY_LOGIN_EMAIL` and `GALLERY_LOGIN_PASSWORD_HASH`, plus `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL`.

## Enrollment runbook (production)

1. Deploy with the production operator credentials and a writable `BETTER_AUTH_DB_PATH`.
2. Sign in with email + password. The admin shell opens on the enrollment screen and every admin API stays closed (403) until enrollment finishes.
3. Open **Securitate** (also shown directly after the first sign-in). Enter the account password and choose **Începe înrolarea**.
4. Add the displayed `otpauth://` URI or secret to an authenticator app. There is no QR dependency; the URI and the secret are copyable text.
5. Save the ten one-time recovery codes offline, tick the confirmation box, then enter the current six-digit code and choose **Verifică și activează 2FA**.
6. The next sign-in requires the TOTP step. The admin session is issued only after it succeeds.

The enrollment secret and the recovery codes are shown once. They are never written to the audit log, logs or analytics.

## Recovery procedure

- Lost phone: at the sign-in challenge choose the recovery-code path and enter one unused code. Each code works exactly once; the same code is rejected afterwards.
- Still signed in: **Securitate → Generează coduri de recuperare noi** replaces all old codes. The new set is shown once; save it offline.
- No code and no phone: the operator cannot bypass 2FA in production. Restore access by disabling 2FA for the operator directly in the auth database with a privileged maintenance procedure (`twoFactor` row and `user.twoFactorEnabled`), then re-enroll. Treat this as a security incident and rotate the password.

## Disable and re-enroll

Disabling requires both the account password and a current TOTP code. The endpoint refuses the request without a valid current code. After disabling, the operator is signed out of admin data (the next admin call is 403) and must enroll again. To re-enroll, use the same flow; there is no separate “reset” button.

## Lockout

Failed TOTP/recovery attempts are throttled by an in-memory limiter in `src/server/admin-2fa.ts` and, independently, by Better Auth's account lockout. See `docs/security.md` for the thresholds and the audit events.

## Citation and neutrality checks

Every generated draft is checked before it can be published:

- Each citation must appear word for word on the page it names. Whitespace, quote style, dashes, non-breaking spaces, case and diacritics are ignored; changed words, numbers, paraphrases, truncated fragments and wrong pages still fail. A wrong page reports the page where the quote was actually found.
- The text is checked against a Romanian banned-phrase list for recommendations and judgment ("ar trebui să votezi", "votați pentru", "recomandăm", "cel mai bun", "evident că").
- If `LLM_API_URL` and `LLM_API_KEY` are set, a cheaper model (`LLM_CHECK_MODEL`) can add neutrality flags. It can only add flags, has a timeout, and falls back to the phrase list on any error. Without a key the app is fully offline.

The generator retries once, sending the failures back to the model. If the retry still fails, the draft stays `needs_review` and the failed report is stored in `agenda_item.checks`. The review screen shows the per-citation reason and the neutrality flags.

Approval is blocked (HTTP 409 plus a `summary.approve_blocked` audit row) while any citation or neutrality check fails, and no summary can be approved without at least one citation. There is deliberately no one-click override: an admin must fix the text or the citation and save it, which recomputes the checks. This keeps the rule "no quote, no publication; no recommendation, no publication" true even for an operator mistake.

## AI cost and kill switch (EDI-43)

Every model call is checked before it runs: `AI_KILL_SWITCH`, the monthly cap
(`AI_MONTHLY_CAP_USD`), the per-feature caps (`AI_CAP_SUMMARY_USD`,
`AI_CAP_CHECK_USD`, `AI_CAP_ASK_USD`) and the per-member hourly limit. Usage is
written to `ai_usage` as token counts and a price-derived cost only; prompts,
questions and answers are never stored. `GET /api/admin/ai-usage` (admin-only)
shows month-to-date cost, the breakdown per feature, the caps and the remaining
amount. See [ai-models.md](ai-models.md) for the model choice, the price fields
that must be confirmed from provider pricing, the benchmark protocol and the
fallback policy.

If a cap or the kill switch blocks a call, Ask serves the local document answer
with an `aiLimited` flag and draft generation leaves the reviewed seed summaries
in place. No route crashes and no draft is published automatically.

## Beta check

- TOTP 2FA is enabled and required for the production operator.
- Recovery codes are stored encrypted by Better Auth and shown once.
- Failed attempts and lockouts are audited with a hashed IP.
- Recovery is covered by `src/server/admin-2fa.test.ts`.
- The local demo credential path only exists when `NODE_ENV=development`, the server is on loopback and no operator credentials are configured; production refuses to start sign-in without configured credentials.

# Jurnal de audit

## Ce se înregistrează

Every admin action appends a row to `audit_log` through `logAudit()` in `src/server/audit.ts`. A row holds the actor (admin email, or `anonim` for a blocked request), the action, the object type and id, `before`/`after` JSON snapshots, a hashed client address and the timestamp. The legacy `detail` column keeps small extra facts, such as why an approval was blocked.

Actions currently written:

- `admin.signin` and `admin.signin_failed` — successful and failed admin sign-ins.
- `admin.2fa.enabled` — a TOTP enrollment has been verified.
- `admin.2fa.disabled` — 2FA was turned off with a current code and password.
- `admin.2fa.verify_failed` — a wrong TOTP or recovery code (factor, HTTP status, plugin error code; never the code itself).
- `admin.2fa.lockout` — the failed-attempt budget was spent; includes the lock expiry and hashed IP.
- `admin.access_denied` — an admin API call rejected by `requireAdmin()` (403), including a production session that has not completed 2FA.
- `summary.approve`, `summary.unpublish`, `summary.edit`, `summary.approve_blocked` — the publish switch and blocked approvals.
- `summary.generate` and `summary.generate_failed` — draft generation.
- `proposal.edit`, `proposal.approve`, `proposal.reject`, `proposal.*_blocked` — proposal wording and publication.
- `proposer.grant`, `proposer.revoke`, `proposer.*_blocked` — the proposer role.
- `proposal.report`, `proposal_report.resolve`, `proposal_report.resolve_blocked` — member reports and their handling.

Membership verification writes its own `membership.*` rows through the
membership-proof flow. See `docs/proposals.md` for the proposal rules and states.

## Immutability

`audit_log` is append-only. The code only inserts, and there is no update or delete route. Production should also grant the request role `INSERT` and `SELECT` only, so a compromised request path cannot rewrite history:

```sql
REVOKE UPDATE, DELETE ON audit_log FROM quorum_app;
```

Retention deletes, if the policy requires them, must run as a separate privileged maintenance job against the database — never through the app.

## IP hashing

The raw client address is never stored. `hashIp()` computes `sha256(AUDIT_IP_SALT + ':' + address)` and stores only the hex digest. Set `AUDIT_IP_SALT` in production and keep it stable; without the salt the demo fallback is used, which makes hashes comparable across deployments. Rotating the salt changes future hashes but leaves old rows valid.

## Viewer and CSV

`/admin/audit` (admin-only) filters by actor, object type, object id and a date range. Rows expand to show the before/after JSON. `GET /api/admin/audit` returns `{items, total, limit, offset}`; the limit defaults to 50 and is clamped to 1–200. `GET /api/admin/audit.csv` takes the same filters, uses RFC 4180 escaping and caps the export at 10,000 rows with `Content-Disposition: attachment; filename="quorum-audit-YYYY-MM-DD.csv"`.

## Retention

Keep audit rows at least 24 months; keep rows that concern published summaries or membership decisions for as long as the related decision can be challenged. A yearly review should either archive a closed year to cold storage or delete it as a whole period, never individual rows. Export the period to CSV first and store that export with the same access rules as the database.
