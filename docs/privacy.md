# Privacy notice, consent, export and deletion

This document describes what the Quorum prototype actually stores, how long it keeps it,
what a member can export, and what account deletion removes. The member-facing notices are
`/members/privacy` (Romanian, `src/app/members/pages/privacy.tsx`) and
`/members/privacy/en` (English, `src/app/members/pages/privacy-en.tsx`).

Related documents:

- [`retention.md`](retention.md) — per-table schedule and the scheduled sweep (EDI-45);
- [`legal/privacy-notice-en.md`](legal/privacy-notice-en.md) — English notice copy;
- [`legal/records-of-processing.md`](legal/records-of-processing.md) — ROPA;
- [`legal/dpa-checklist.md`](legal/dpa-checklist.md) — provider DPAs and EU residency;
- [`legal/cookie-policy.md`](legal/cookie-policy.md) — essential cookies only;
- [`legal/data-minimisation-review.md`](legal/data-minimisation-review.md) — what was removed/deferred;
- [`legal/review-checklist.md`](legal/review-checklist.md) — **open legal items, not done**.

## No phone number or OTP in the prototype

Quorum sign-up is name + consent + optional societies. There is no phone field in the
form, no SMS, no OTP and no phone verification. `member.phone` exists in the schema for a
future beta but stays `NULL` for every real sign-up. Phone verification is explicitly
deferred to beta; if it is added, it needs a separate, explicit consent step before any
number is collected.

## What is stored

| Data | Table | Purpose | Retention |
| --- | --- | --- | --- |
| Chosen name | `member.name` | Identify the member inside their own account | Until account deletion |
| Consent time and notice version | `member.consent_at`, `member.consent_version` | Prove which notice was accepted and when | Until account deletion |
| Language | `member.language` | Romanian/English UI | Until account deletion |
| Optional email, email consent/suppression | `member.email`, `email_consent_at`, `email_suppressed_at` | Send only chosen notifications | Until removed, opt-out or account deletion |
| Societies, member number (optional), status, verifier, rejection reason | `membership` | Show relevant assemblies and documents | Until account deletion or the membership is removed |
| Membership proof file | `membership_proof` | Verify a claim the member chose to prove | Deleted 30 days after the decision |
| Vote intentions per agenda item | `vote_intention` | Show the member their own choice and count intentions anonymously | Assembly date + 30 days, or withdrawal/deletion |
| Proposal backings and the `named` flag | `backing` | Count support; show a name only when the member chose it | Until account deletion or backing removal |
| Prepared proxy record: holder name + instructions | `proxy_form` | Let the member prepare text they take to the society themselves | Assembly date + 30 days, or account deletion |
| Proxy delivery state: state, timestamps, holder display name (via `proxy_form`), one-time token hash | `proxy_delivery` | Show prepared → sent → holder confirmed / expired without receiving the signed proxy or holder contact data | Assembly/proxy deadline, then assembly date + 30 days, or account deletion |
| Agenda item opened (one row per item, first view) | `agenda_view` | Show what is new / already read | 12 months |
| E-signature hand-off: provider, request id, status, confirmed level | `esign_request` | Send an unsigned PDF to the configured provider and show the member the result; no document bytes are stored | Until account deletion |
| Local session token hash | `member_session` | Keep the member signed in without a password | 30 days, or sign-out/deletion |
| Push subscription, preferences, quiet hours | `push_subscription`, `push_preference`, `push_quiet_hours` | Deliver device notifications and respect choices | Until disabled; stale after 180 days |
| Email category preferences and queue | `email_preference`, `email_outbox` | Send/retry chosen categories | Queue rows 90 days after terminal status |
| Question counter | `question_log` | Rate-limit document questions; question text is not stored | 90 days |
| Technical error reports | Sentry (browser and server) | Fix bugs; user info, cookies, headers and bodies disabled | Up to 90 days; browser reporting only after consent |
| Deletion/export and admin audit | `audit_log` | Prove the operation happened; hashed IP only | Kept; actor email/IP anonymised after 24 months |

No address, payment data or government ID is stored. The email address is optional and is
collected only on the notification preferences screen, with an explicit opt-in.

The optional e-signature hand-off (`docs/esign.md`) never stores the proxy PDF or the
signed document. `esign_request` keeps only the provider, provider request id, status and
the signature level the provider confirmed. Signing URLs and tokens are not stored or
audited. Account deletion cascades this row like the rest of the member's data.

Proxy delivery tracking (`docs/proxy-delivery.md`) stores only the state, timestamps and a
one-time token hash. It never stores the signed proxy, a scan, a CNP or holder contact data.
The raw confirmation token is shown once to the member and is never stored or audited; the
holder's confirmation is self-reported and is not an identity check by Quorum.

## Consent

- Sign-up requires `POST /api/member/session` with `consent: true`.
- The checkbox starts unchecked. Without it the API returns `400` and creates no member.
- On creation the server writes `consent_at = now()` and `consent_version = 'privacy-2026-12-12'`.
- Existing members get a missing `consent_at`/`consent_version` filled in, but are not re-consented silently.
- The account area and the privacy page show the consent date and notice version.
- Vote intentions and proxy instructions can reveal a political opinion, so they rely on
  explicit consent (Art. 9(2)(a)); the member can withdraw by deleting the intention/record.
- Email and push have their own opt-ins and can be turned off independently.
- Client error reporting is gated on the same consent: `sentry/frontend.ts` initialises only
  when the local consent flag is set, and the flag is removed on account deletion. Server
  error reports are operational, sent without user info, cookies, headers, bodies or query
  strings.
- No analytics, tracking pixels or ad scripts are loaded.

## Export

`GET /api/member/export` returns a JSON attachment
(`Content-Disposition: attachment; filename="quorum-datele-mele-YYYY-MM-DD.json"`).
It is scoped to the cookie session's member only:

- profile: id, name, phone (normally `null`), language, email, created time, consent time/version;
- memberships: society id/name, member number, status, created time, verification time;
- intentions: agenda item title/order, assembly title/date, choice, updated time;
- backings: proposal title, society name, named flag, created time;
- prepared proxy forms: assembly title/date, holder name, instructions, prepared time.
- e-signature hand-offs: assembly title, document type, provider, status, confirmed
  signature level, request/completion times. No document bytes, signing URL or token.

The query never reads another member's rows, named backers, admin data or society
documents. Each export writes `audit_log` action `member.data.export` with counts only.

## Deletion

The account area has **Șterge contul**, which opens a dialog that requires typing `ȘTERGE`.
`DELETE /api/member/account` with `{"confirm":"ȘTERGE"}` then:

1. deletes the member's proof files from private storage;
2. reads counts from the personal tables for that member;
3. deletes the `member` row in one atomic statement;
4. `ON DELETE CASCADE` removes `membership`, `membership_proof`, `vote_intention`, `agenda_view`,
   `backing`, `proxy_form`, `proxy_delivery`, `esign_request`, `member_session`, `question_log`, `push_subscription`,
   `push_preference`, `push_quiet_hours`, `email_preference` and `email_outbox` rows for that member;
5. `proposal.proposer_id` becomes `NULL` (the proposal text itself is not personal data and stays);
6. writes `audit_log` action `member.account.delete` with counts only;
7. clears the `quorum_member` cookie and the browser error-reporting consent flag, and returns
   a deletion summary.

The client clears the session, navigates home and shows how many rows were deleted.

The audit entry stores `object_id = 'member:' + SHA-256(member id)` and a JSON detail with
counts. It does not store the name, phone, session token or content of any action. This is
the only legally useful record kept after deletion.

## What remains anonymous

- `agenda_intention_count` and `proposal_backing_count` are `GROUP BY` views over rows that
  still exist. After deletion or expiry the member's row is gone, so the count drops; it is
  never tied back to the member.
- Public counts are suppressed below three responses.
- `audit_log` keeps hashed references and aggregate counts, not direct personal data; actor
  emails and IP hashes are anonymised after 24 months.
- `proposal` rows authored by the member stay with `proposer_id = NULL`.
- Society and document rows are shared public data and are untouched.

## Scheduled retention

`src/server/retention.ts` runs `runRetentionSweep(db, now)` at start-up and every six hours.
It deletes expired sessions, intentions/proxy records after assembly + 30 days, agenda views
older than 12 months, terminal email rows after 90 days, stale push subscriptions after 180
days and question counters after 90 days; it anonymises audit actors/IP hashes after 24
months. Periods are env-configurable with safe defaults (see [`retention.md`](retention.md)).
The sweep is one atomic, idempotent statement. It never deletes shared content or the
anonymous count views.

The membership-proof file sweep is separate (`startProofRetentionSweep` in
`src/server/membership-proof.ts`) because files live outside the database. It runs at start-up
and every six hours and deletes the file before the row.

## Operational notes

- `PGLITE_DATA_DIR` chooses the local database. Tests use a temporary directory and close
  the handle afterwards.
- The delete statement is a single data-modifying CTE, so it is atomic on both PGlite and
  Postgres. The audit insert happens immediately after; if it fails the personal data is
  still gone, which is the safe direction to fail.
- Dry run the retention sweep with
  `PGLITE_DATA_DIR=/tmp/quorum-retention bun scripts/retention-sweep.ts`; add `--apply` to
  run it once.
- Before beta: replace `privacy@quorum.example`, complete the lawyer review, sign the DPAs,
  confirm the EU hosting region and Sentry retention, and add phone verification only with a
  separate consent step. See [`legal/review-checklist.md`](legal/review-checklist.md).
- The 90-day Sentry limit is still a project setting, not an app purge. The audit row limit is
  enforced by the retention sweep as anonymisation, not deletion.
