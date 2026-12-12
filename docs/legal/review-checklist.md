# Legal review checklist

Status as of 12 December 2026: **pending. Nothing here is legal advice or evidence of
completion.** The code and documents are ready for a review; the items below are not done.

## Not done — blocking before real personal data

| # | Item | Status | Evidence / next action |
| --- | --- | --- | --- |
| 1 | Lawyer review of the privacy notice (RO + EN) | ☐ not done | Send this folder and `docs/privacy.md`; record the reviewer, date and changes |
| 2 | Lawyer review of retention periods | ☐ not done | Confirm assembly+30 days for intentions/proxy, 24-month audit, 90-day email/question, 12-month views, 180-day push |
| 3 | Legal basis for political-adjacent opinions | ☐ not done | Confirm Art. 9(2)(a) explicit consent is enough and that the consent wording is specific |
| 4 | Hosting DPA signed | ☐ not done | Choose provider/region first, then sign; see `dpa-checklist.md` |
| 5 | Hosting EU region confirmed | ☐ not confirmed | Ask for the exact region for app, database, object storage and backups |
| 6 | Resend DPA + SCCs signed | ☐ not done | Resend is a US company; EU (Ireland) sending region is intended, not verified |
| 7 | Error-reporting provider DPA/region | ☐ not confirmed | Identify the operator of `rustrak.edideaur.works`, region and 90-day retention |
| 8 | AI provider DPA / EU residency | ☐ not configured | No provider is enabled in the demo. Decide before enabling `LLM_API_URL` |
| 9 | Browser push vendor assessment | ☐ not done | Google/Mozilla/Apple endpoints; payload and transfer assessment |
| 10 | DPO decision | ☐ not decided | Document whether a DPO is required and, if so, appoint and publish contact |
| 11 | Controller identity and address | ☐ placeholder | Replace “Quorum project team” with the legal entity |
| 12 | Privacy contact | ☐ placeholder | Replace `privacy@quorum.example` with a monitored address |
| 13 | Backup policy and restore test | ☐ not documented | Region, encryption, retention, deletion on termination |
| 14 | Sentry project retention | ☐ not confirmed | Set to 90 days and record a screenshot/setting |
| 15 | Data subject request procedure | ☐ draft only | Who answers, within one month, identity check, log |
| 16 | Breach procedure | ☐ not documented | 72-hour authority notification, member communication, processor escalation |
| 17 | DPIA screening | ☐ not done | Special-category data at scale may require a DPIA even for a prototype |
| 18 | Cookie policy review | ☐ not done | Confirm essential-only position; re-review if analytics are added |
| 19 | Romanian/English consistency | ☐ draft | Compare `docs/legal/privacy-notice-en.md` with `/members/privacy` after edits |
| 20 | Consent version bump after review | ☐ not done | Set a new `consentVersion` if the final notice changes what is consented to |
| 21 | Delete-account verification with a lawyer | ☐ not done | Confirm the audit residue, anonymous counts and proposer `NULL` are acceptable |
| 22 | Terms/community rules | ☐ not in scope | Decide whether the prototype needs terms beyond the privacy notice |

## Implemented in code (not a legal sign-off)

These are engineering facts the reviewer can rely on, but they do not replace items 1–22.

- [x] Privacy notice at `/members/privacy` (Romanian) and `/members/privacy/en` (English),
      linked from sign-up, footer and the data-collection screens.
- [x] Cookie policy page and document; essential cookies only, no analytics.
- [x] Explicit consent checkbox at sign-up; `consent_at` + `consent_version` stored.
- [x] Export (`GET /api/member/export`) and delete (`DELETE /api/member/account`) with typed
      confirmation.
- [x] Retention sweep (`src/server/retention.ts`) for sessions, intentions, proxy records,
      agenda views, email queue, push subscriptions, question counters and audit actors.
- [x] Proof retention sweep (file + row) 30 days after the decision.
- [x] ROPA, DPA checklist, data-minimisation review and English notice drafted.
- [x] Audit log with salted IP hash and actor anonymisation after 24 months.

## Review record

| Date | Reviewer | Scope | Outcome | Follow-up |
| --- | --- | --- | --- | --- |
| — | — | — | Not reviewed | — |

Do not fill this table with a name until the review actually happened.
