# Retention and deletion schedule (EDI-45)

Status: implemented in code, **not reviewed by a lawyer**. Legal bases below are the
intended ones; see [`legal/review-checklist.md`](legal/review-checklist.md).

This document is the source of truth for how long Quorum keeps each kind of personal data.
The member-facing notices (`/members/privacy`, `/members/privacy/en`) summarise the same
periods. The implementation is `src/server/retention.ts`; membership-proof files keep their
own file-aware sweep in `src/server/membership-proof.ts`.

## Principles

- Keep personal data only while the member uses Quorum or while a stated purpose needs it.
- Assembly-relative data (vote intentions, prepared proxy records) is tied to the assembly
  date, not to when the member clicked: **assembly date + 30 days**.
- Do not delete shared public content: `society`, `document`, `chunk`, `assembly`,
  `agenda_item`, `proposal`. Deleting a member sets `proposal.proposer_id = NULL`.
- Anonymous aggregates are views over remaining rows. The sweep never deletes a count or a
  materialised aggregate; when an expired row goes, the count it contributed to goes with it.
  Counts are still suppressed below three responses.
- A data-modifying statement cannot partially commit: the whole sweep is one atomic
  statement. A second run on the same clock changes nothing.

## Per-table schedule

| Data / table | What it holds | Why | Retention period | Then | Intended legal basis |
| --- | --- | --- | --- | --- | --- |
| `member` | Chosen name, language, optional email, consent time/version, email consent/suppression time | Local account, consent proof, notifications | Until account deletion; a member with no activity can be deleted by the member at any time | Deleted with the member row (cascade) | Contract / service (Art. 6(1)(b)); consent for email (6(1)(a)) |
| `member_session` | SHA-256 of the session token, member id, expiry | Keep the member signed in without a password | 30 days from sign-in (`expires_at`), or sign-out / account deletion | Deleted by the sweep at expiry | Contract / service (6(1)(b)); security (6(1)(f)) |
| OTP / SMS codes | **Not collected.** There is no phone field, SMS or OTP flow | Would be a second login factor if added | n/a — nothing is stored | — | — |
| `membership` | Society, optional member number, status, verifier, rejection reason, verification time | Show relevant assemblies; record the verification decision | Until the member removes the society or deletes the account | Deleted by cascade | Contract / service (6(1)(b)) |
| `membership_proof` | Private file reference, MIME, size, SHA-256, scan/decision state | Verify a claimed membership | Until the decision, then **30 days** (`delete_after`) | File deleted first, then the row; only `membership.verified_at` and the audit entry survive | Explicit consent (6(1)(a)); verification is voluntary |
| `vote_intention` | Member id, agenda item, choice, update time | Show the member their own intention and count choices anonymously | **Assembly date + 30 days** (override `RETENTION_INTENTION_GRACE_DAYS`) | Deleted; the anonymity count drops accordingly | Explicit consent (Art. 9(2)(a)) for political-adjacent opinions |
| `backing` | Proposal, member id, `named` flag, time | Count support; show a name only when chosen | Until the member withdraws or deletes the account. No timed sweep, because the proposal stays open for the assembly cycle | Deleted by member action or cascade | Explicit consent (6(1)(a)); named backing is published only on opt-in |
| `proxy_form` | Holder name, per-item instructions, prepared time | Let the member prepare text they print and sign themselves | **Assembly date + 30 days** (override `RETENTION_PROXY_GRACE_DAYS`) | Deleted. Quorum never receives the signed proxy | Explicit consent (6(1)(a)) |
| `agenda_view` | One row per member and agenda item opened, first-view time | Show what is new / informed | **12 months** from the first view (override `RETENTION_AGENDA_VIEW_DAYS`) | Deleted | Legitimate interest (6(1)(f)); no reading history is built |
| `push_subscription` | Endpoint, browser keys, user agent, last handshake | Deliver device notifications the member enabled | Until the member disables push or the subscription is stale for **180 days** (override `RETENTION_PUSH_DAYS`); 404/410 removes it sooner | Deleted | Consent (6(1)(a)); contract for the notification feature |
| `push_preference`, `push_quiet_hours` | Per-type switches, quiet hours, timezone | Respect notification choices | Until changed, account deletion, or the last device is removed | Deleted by member action or cascade | Consent / contract |
| `email_preference` | Per-category opt-in | Send only chosen categories | Until changed or account deletion | Deleted by cascade | Consent (6(1)(a)) |
| `email_outbox` | Recipient address, subject, payload, provider id, status, attempts | Queue, retry and audit delivery | **90 days** after it is sent/failed/skipped (override `RETENTION_EMAIL_DAYS`); queued rows stay until sent | Deleted | Consent (6(1)(a)); security/abuse (6(1)(f)) |
| `question_log` | One id per question, member id, time. The question text is **not** stored | Rate-limit document questions (20/hour) | **90 days** (override `RETENTION_QUESTION_LOG_DAYS`) | Deleted | Legitimate interest (6(1)(f)); abuse prevention |
| `audit_log` | Actor, action, object id, before/after, optional hashed IP | Accountability, security, proof of deletion/export | Rows kept; after **24 months (720 days)** the actor email and IP hash are anonymised (override `RETENTION_AUDIT_ANONYMISE_DAYS`). Pseudonymous object ids and the action stay | Actor becomes `anonymised`; `ip_hash` becomes `NULL`. No raw IP is ever stored | Legal obligation / accountability (6(1)(c), 6(1)(f)) |
| `society`, `document`, `chunk`, `assembly`, `agenda_item`, `proposal` | Public/shared content; proposals may name a proposer | Operate the service | Not personal data after `proposal.proposer_id` is set to `NULL`; public documents are kept for traceability | Not deleted by the retention sweep | Not applicable / legitimate interest |
| Error reports (Sentry) | Stack trace, request id, no user, cookies, headers, bodies or query strings | Fix bugs | Up to **90 days** in the Sentry project; browser reporting only after consent | Purged by the Sentry project retention setting (not by this app) | Consent for browser reporting; legitimate interest for server errors |

The optional email address is the only contact data. Phone, address, payment data and
government ID are not collected. `member.phone` exists for a future beta and stays `NULL`;
there is no OTP/SMS flow today.

## What is deleted vs anonymised

**Deleted**

- every expired session and stale push subscription;
- vote intentions and prepared proxy records after the assembly + grace period;
- agenda views older than 12 months;
- terminal email queue rows after 90 days;
- question counters after 90 days;
- membership-proof rows (and their private files) 30 days after the decision;
- all personal rows on account deletion (`membership`, `vote_intention`, `backing`,
  `proxy_form`, `agenda_view`, `member_session`, `question_log`, push and email preference
  rows and subscriptions); the proof files are deleted before the member row.

**Anonymised, not deleted**

- `audit_log`: after 24 months the `actor` email is replaced with `anonymised` and
  `ip_hash` is nulled. The action, object type, pseudonymous object id and timestamps stay
  so an operator can still prove an operation happened.
- `proposal`: the text is shared content and stays; `proposer_id` becomes `NULL` on account
  deletion.
- Anonymous counts: `agenda_intention_count` and `proposal_backing_count` keep counting the
  rows that remain. They are never linked back to a member.

**Never stored**

- raw IP addresses (only `sha256(salt + address)` in `audit_log`);
- question text (`question_log` stores an id and a timestamp);
- signed proxies or proof file content after the retention date;
- passwords for members (there is no member password), analytics, tracking pixels or ads.

## Scheduler

`startRetentionSweep(db)` runs at server start-up and every six hours. It mirrors
`startProofRetentionSweep(db)`; the proof sweep runs separately because it deletes files
outside the database.

| Environment variable | Default | Meaning |
| --- | --- | --- |
| `RETENTION_INTENTION_GRACE_DAYS` | `30` | Days after the assembly date before intentions go |
| `RETENTION_PROXY_GRACE_DAYS` | `30` | Days after the assembly date before proxy records go |
| `RETENTION_AGENDA_VIEW_DAYS` | `365` | Days after the first view |
| `RETENTION_EMAIL_DAYS` | `90` | Days for sent/failed/skipped queue rows |
| `RETENTION_PUSH_DAYS` | `180` | Days without a handshake before a device subscription is stale |
| `RETENTION_QUESTION_LOG_DAYS` | `90` | Days for rate-limit counters |
| `RETENTION_AUDIT_ANONYMISE_DAYS` | `720` | Days before actor/IP anonymisation (24 months) |
| `RETENTION_SWEEP_MS` | `21600000` | Sweep interval (minimum 1000 ms) |
| `RETENTION_SWEEP` | unset | Set to `0` to leave the scheduler off (migrations, one-off jobs) |

Dry run (no writes):

```bash
PGLITE_DATA_DIR=/tmp/quorum-retention bun scripts/retention-sweep.ts
```

Apply once (the normal scheduler does this automatically):

```bash
PGLITE_DATA_DIR=/tmp/quorum-retention bun scripts/retention-sweep.ts --apply
```

Tests: `bun test src/server/retention.test.ts` covers every rule, the fresh-row guard,
idempotency, audit anonymisation and account-deletion cascades.

## Open items

- Lawyer review of the periods, especially the assembly+30-day window and the 24-month audit
  period.
- Confirm the production hosting region and the Sentry project retention before beta.
- Sign the Resend DPA and confirm the EU sending region; sign DPAs for any AI provider.
- Confirm the Sentry project retention; the app does not purge Sentry.
