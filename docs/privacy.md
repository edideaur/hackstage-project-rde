# Privacy notice, consent, export and deletion

This document describes what the Quorum prototype actually stores, how long it keeps it,
what a member can export, and what account deletion removes. The member-facing notice is
`/members/privacy` (`src/app/members/pages/privacy.tsx`).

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
| Societies, member number (optional), status | `membership` | Show relevant assemblies and documents | Until account deletion or the membership is removed |
| Vote intentions per agenda item | `vote_intention` | Show the member their own choice and count intentions anonymously | Until account deletion or intention removal |
| Proposal backings and the `named` flag | `backing` | Count support; show a name only when the member chose it | Until account deletion or backing removal |
| Prepared proxy record: holder name + instructions | `proxy_form` | Let the member prepare text they take to the society themselves | Until account deletion |
| E-signature hand-off: provider, request id, status, confirmed level | `esign_request` | Send an unsigned PDF to the configured provider and show the member the result; no document bytes are stored | Until account deletion |
| Local session token hash | `member_session` | Keep the member signed in without a password | 30 days, or sign-out/deletion |
| Question counter | `question_log` | Rate-limit document questions; question text is not stored | Until account deletion |
| Technical error reports | Sentry (browser and server) | Fix bugs; user info, cookies, headers and bodies disabled | Up to 90 days; browser reporting only after consent |
| Deletion/export audit | `audit_log` | Prove the operation happened; hashed member ref and counts only | Up to 24 months |

No email, address, payment data or government ID is stored. The schema has no email column.

The optional e-signature hand-off (`docs/esign.md`) never stores the proxy PDF or the
signed document. `esign_request` keeps only the provider, provider request id, status and
the signature level the provider confirmed. Signing URLs and tokens are not stored or
audited. Account deletion cascades this row like the rest of the member's data.

## Consent

- Sign-up requires `POST /api/member/session` with `consent: true`.
- The checkbox starts unchecked. Without it the API returns `400` and creates no member.
- On creation the server writes `consent_at = now()` and `consent_version = 'privacy-2026-12-12'`.
- Existing members get a missing `consent_at`/`consent_version` filled in, but are not re-consented silently.
- The account area and the privacy page show the consent date and notice version.
- Client error reporting is gated on the same consent: `sentry/frontend.ts` initialises only
  when the local consent flag is set, and the flag is removed on account deletion. Server
  error reports are operational, sent without user info, cookies, headers, bodies or query
  strings.
- No analytics, tracking pixels or ad scripts are loaded.

## Export

`GET /api/member/export` returns a JSON attachment
(`Content-Disposition: attachment; filename="quorum-datele-mele-YYYY-MM-DD.json"`).
It is scoped to the cookie session's member only:

- profile: id, name, phone (normally `null`), language, created time, consent time/version;
- memberships: society id/name, member number, status, created time;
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

1. reads counts from the personal tables for that member;
2. deletes the `member` row in one atomic statement;
3. `ON DELETE CASCADE` removes `membership`, `vote_intention`, `backing`, `proxy_form`,
   `esign_request`, `member_session` and `question_log` rows for that member;
4. `proposal.proposer_id` becomes `NULL` (the proposal text itself is not personal data and stays);
5. writes `audit_log` action `member.account.delete` with counts only;
6. clears the `quorum_member` cookie and returns a deletion summary.

The client clears the session, navigates home and shows how many rows were deleted.

The audit entry stores `object_id = 'member:' + SHA-256(member id)` and a JSON detail with
counts. It does not store the name, phone, session token or content of any action. This is
the only legally useful record kept after deletion.

## What remains anonymous

- `agenda_intention_count` and `proposal_backing_count` are `GROUP BY` views over rows that
  still exist. After deletion the member's row is gone, so the count drops by one; it is
  never tied back to the member.
- Public counts are suppressed below three responses.
- `audit_log` keeps hashed references and aggregate counts, not personal data.
- `proposal` rows authored by the member stay with `proposer_id = NULL`.
- Society and document rows are shared public data and are untouched.

## Operational notes

- `PGLITE_DATA_DIR` chooses the local database. Tests use a temporary directory and close
  the handle afterwards.
- The delete statement is a single data-modifying CTE, so it is atomic on both PGlite and
  Postgres. The audit insert happens immediately after; if it fails the personal data is
  still gone, which is the safe direction to fail.
- Before beta: replace `privacy@quorum.example`, legal-review the notice, decide the Sentry
  retention window, and add phone verification only with separate consent.
- The 90-day Sentry and 24-month audit limits are stated policy, not an automated purge job
  yet. Add a scheduled purge before beta; until then they depend on the Sentry project and
  operator retention settings.
