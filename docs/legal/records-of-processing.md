# Record of processing activities (ROPA)

Status: **draft, not legally reviewed.** This is the Art. 30 GDPR record for the Quorum
prototype. Update it whenever a feature, provider or retention period changes.

- Controller: the Quorum project team (legal entity and address to be confirmed before beta).
- Contact: privacy@quorum.example (demonstration address).
- DPO: none appointed; decide before beta.
- Joint controllers / processors: none confirmed. Hosting and providers are listed below.
- Scope: members' area (`/members`) and the operator admin area (`/admin`).

## Processing activities

| # | Activity | Purpose | Data subjects | Categories of personal data | Legal basis (intended) | Recipients / subprocessors | Transfers outside EEA | Retention | Security measures |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Local member account | Identify the member, show the account, keep the session | Members | Name, language, consent timestamp/version, session token hash | Contract / service (6(1)(b)) | Hosting; no society access | Hosting region TBD (EU target) | Account lifetime; session 30 days | HttpOnly cookie, hashed token, RLS, no member password |
| 2 | Societies and membership claim | Show relevant assemblies and documents | Members | Society id, optional member number, status, verifier, rejection reason, verification time | Contract / service (6(1)(b)) | Hosting | Hosting region TBD | Until society removed or account deleted | RLS on `membership`; admin-only review |
| 3 | Membership proof verification | Verify a claimed membership | Members who upload | Proof file (PDF/JPEG/PNG, may contain name and society), MIME, size, SHA-256, decision | Explicit consent (6(1)(a)) | Hosting (private file storage); admin reviewers | Hosting region TBD | File and row deleted 30 days after decision; decision date stays | Private storage key, type/size validation, malware scan, admin-only file route, RLS |
| 4 | Vote intentions | Let the member see their own choice; count choices anonymously | Members | Member id, agenda item, choice, update time; may reveal political opinion | Explicit consent (6(1)(a), 9(2)(a)) | Hosting | Hosting region TBD | Assembly date + 30 days; or withdrawal/deletion | RLS, aggregate view only, small-count suppression |
| 5 | Proposal backings | Count support; publish a name only on opt-in | Members | Member id, proposal id, named flag, time | Explicit consent (6(1)(a)); named publication on opt-in | Hosting | Hosting region TBD | Until withdrawal or account deletion | RLS; anonymous by default |
| 6 | Prepared proxy record | Let the member prepare text to sign and send themselves | Members | Holder name, per-item instructions, prepared time | Explicit consent (6(1)(a)) | Hosting | Hosting region TBD | Assembly date + 30 days; or account deletion | RLS; unsigned only; never sent to the society |
| 7 | Email notifications | Send chosen categories, respect opt-out | Members who opt in | Email address, category preferences, consent/suppression time, outbox subject/payload, provider id, status | Consent (6(1)(a)) | Resend (if configured); hosting | Resend is a US company, EU (Ireland) sending region intended; SCC/DPA pending | Address until removed/deleted; queue rows 90 days | Opt-in, re-check at send, one-click unsubscribe, suppression on bounce |
| 8 | Web push notifications | Deliver device notifications and quiet hours | Members who enable push | Push endpoint, p256dh/auth keys, user agent, last handshake, preferences, quiet hours, timezone | Consent (6(1)(a)) | Browser push service (Google/Mozilla/Apple) | Depends on browser vendor; may be outside EEA | Until disabled; stale after 180 days | Only after explicit enable; payload excludes vote intentions; 404/410 removes device |
| 9 | Document questions | Answer from public documents; rate-limit abuse | Members | Question counter (id, member id, time). Question text is not stored by Quorum | Legitimate interest (6(1)(f)); optional AI provider consent/contract | Hosting; optional AI provider if `LLM_API_URL` is set | AI provider TBD; none configured in demo | Counter 90 days; transient question not stored | 20/hour limit; demo uses cached answers; no training claim |
| 10 | Agenda views | Show what is new / already read | Members | Member id, agenda item, first-view time | Legitimate interest (6(1)(f)) | Hosting | Hosting region TBD | 12 months | One row per item, no re-open history; RLS |
| 11 | Audit and accountability | Prove export/deletion and admin actions; security | Members, admins | Actor, action, object type/id, before/after JSON, salted IP hash | Legal obligation / accountability (6(1)(c), 6(1)(f)) | Hosting; admin viewers | Hosting region TBD | Kept; actor/IP anonymised after 24 months | Append-only, no raw IP, admin-only viewer |
| 12 | Error reporting | Diagnose bugs and keep the service available | Members, visitors, admins | Stack trace, request id, environment; no user, cookies, headers, bodies or query strings | Consent for browser (6(1)(a)); legitimate interest for server (6(1)(f)) | Sentry-compatible endpoint configured by the operator | TBD | Up to 90 days in the project | Browser reporting gated on consent; data-collection options disabled |
| 13 | Operator sign-in | Protect the admin area | Operator/admin | Admin email, password hash, session, hashed IP, audit attempt | Contract / legitimate interest (6(1)(b), 6(1)(f)) | Hosting | Hosting region TBD | Admin session 8 hours; audit per #11 | Better Auth, password hash, rate limit, HTTPS-only cookies outside localhost |

## Data minimisation summary

- No phone number, OTP/SMS, address, payment data or government ID is collected from members.
- Question text is not stored; only a counter for the hourly limit.
- Agenda views keep one row per item, not a reading history.
- Raw IPs are never stored; the audit log uses a salted hash.
- Membership-proof files are private and deleted 30 days after the decision.
- Email is optional and only collected from the notification preferences screen.
- No analytics, tracking pixels or advertising scripts.

Full review: [`data-minimisation-review.md`](data-minimisation-review.md).

## Security measures (summary)

- TLS at the hosting/proxy layer; HttpOnly, SameSite=Lax cookies; `Secure` outside localhost.
- Member session tokens stored only as SHA-256 hashes; no member password.
- PostgreSQL row-level security policies on member, membership, intention, view, proxy,
  backing and proof tables.
- Private proof storage with random keys, MIME/size validation and a malware scan before the
  file is accepted.
- Admin area behind Better Auth, with rate limiting and an append-only audit trail.
- Retention sweep and proof sweep run at start-up and on an interval; dry-run script available.
- Backups and their retention/restore testing are **not yet documented** — open item.

## Open items

See [`review-checklist.md`](review-checklist.md). The main ones: hosting region and DPA,
Resend DPA and EU region, AI provider decision, Sentry region/retention, lawyer review,
backup policy, and a decision on whether a DPO is required.
