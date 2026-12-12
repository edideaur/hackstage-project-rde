# Admin access and 2FA

## Hackathon state

- Admin accounts use the existing Better Auth email + password login at `/login?next=/admin`.
- Every admin API route goes through `requireAdmin()` in `src/server/admin-api.ts`.
- A member session (`quorum_member` cookie) is not accepted by admin routes.
- The admin UI only hides links; it is not the security boundary.

Local demo credentials come from `createAuth()` in `auth-server.ts`: when the server runs in development on localhost without configured credentials, the operator is `demo@everyday.gallery` / `gallery-preview`. Production must set `GALLERY_LOGIN_EMAIL` and `GALLERY_LOGIN_PASSWORD_HASH`, plus `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL`.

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

## Before the beta (required)

1. Enable Better Auth's two-factor plugin with TOTP.
2. Require 2FA for every operator account and issue recovery codes.
3. Store recovery codes hashed; show them once.
4. Audit failed 2FA attempts and lock out after repeated failures.
5. Test recovery on a second device.
6. Remove the local demo credential path entirely from production builds.

Do not put real member data behind a password-only admin account.

# Jurnal de audit

## Ce se înregistrează

Every admin action appends a row to `audit_log` through `logAudit()` in `src/server/audit.ts`. A row holds the actor (admin email, or `anonim` for a blocked request), the action, the object type and id, `before`/`after` JSON snapshots, a hashed client address and the timestamp. The legacy `detail` column keeps small extra facts, such as why an approval was blocked.

Actions currently written:

- `admin.signin` and `admin.signin_failed` — successful and failed admin sign-ins.
- `admin.access_denied` — an admin API call rejected by `requireAdmin()` (403).
- `summary.approve`, `summary.unpublish`, `summary.edit`, `summary.approve_blocked` — the publish switch and blocked approvals.
- `summary.generate` and `summary.generate_failed` — draft generation.

Proposal moderation and membership verification do not have an admin action in this build yet (`/admin/proposals` is still an empty state). When those routes are added they must call `logAudit()` with `objectType` `proposal` or `membership`.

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
