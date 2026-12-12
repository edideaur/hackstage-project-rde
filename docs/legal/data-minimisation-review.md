# Data-minimisation review

Status: **prototype review, not a legal opinion.** The question is not only “is this lawful?”
but “do we need this field at all?”.

## Collected because the product needs it

| Data | Why it is necessary | Minimisation applied |
| --- | --- | --- |
| Name | The member must recognise their own account and sign a preparation sheet | One free-text name; no legal identity check, no ID document |
| Language | Romanian/English UI | `ro` / `en` only |
| Optional email | Only for the notification categories the member ticks | Asked only on the notifications screen, never at sign-up; blank removes it |
| Societies, optional member number | Show relevant assemblies; a member may know their number | Number is optional; status is a short enum |
| Membership proof | The member chooses to prove a claim | PDF/JPEG/PNG, max 5 MB, private storage, deleted 30 days after decision |
| Vote intention | The core feature: show the member their own choice and count anonymously | One row per member/item; no free text, no history, no device/IP |
| Backing | Count support for a member proposal | One row per member/proposal; anonymous by default; name only on opt-in |
| Prepared proxy | Let the member prepare text to sign themselves | Holder name + per-item enum only; no signature, no file upload, no sending |
| Session | Passwordless local sign-in | Opaque token, hashed at rest, 30 days |
| Push subscription | Device notifications the member enables | Endpoint/keys only; payload excludes vote intentions; stale after 180 days |
| Email preferences | Respect opt-in/opt-out | Category booleans; queue rows purged after 90 days |
| Question counter | Stop abuse of the document assistant | No question text, no answer, no model prompt stored; 90 days |
| Agenda view | Show what is new | One row per member/item, first view only; no re-open history; 12 months |
| Audit | Prove export/deletion and admin actions | Action/object/counts; salted IP hash, never raw IP; actor anonymised after 24 months |
| Consent timestamp/version | Prove which notice was accepted | Timestamp + short version string |

## Removed or never built

- **Phone number, SMS and OTP.** The hackathon product decision is no phone verification. The
  sign-up form has no phone field, the API does not require one and no SMS provider is
  configured. `member.phone` remains in the schema for a possible beta and stays `NULL`.
  Adding it requires a separate explicit consent step and a new retention row.
- **Member password.** The member session is passwordless; there is no password hash to leak.
- **Question text and model prompts.** `question_log` stores an id, member id and timestamp
  only. The question is used in memory and is not written to the database.
- **Reading history.** `agenda_view` keeps one row per member/item and no per-re-open
  timestamp, by design.
- **Raw IP addresses.** `audit_log.ip_hash` is `sha256(salt + address)`.
- **Analytics, pixels, ads, session recording, fingerprinting.** None are loaded.
- **Signed proxies and proxy files.** Quorum only prepares text; it never receives the signed
  form.
- **Payment data, government ID, address, date of birth.** Not collected.
- **Named backers by default.** Backing is anonymous unless the member ticks “show my name”.
- **Per-device notification history.** Only the current subscription is kept; disabling push
  or a 404/410 from the push service removes it.

## Deferred, with conditions

| Item | Decision | Condition before enabling |
| --- | --- | --- |
| Phone verification / OTP | Deferred to beta | Separate explicit consent, SMS provider DPA, retention period, rate limits |
| AI proof pre-check | Extension point only (`precheckProof` returns `null`) | Must only suggest, never decide; DPA/EU residency; no file content retention by the provider |
| AI document answers | Works from cached/keyword answers in the demo; no provider configured | DPA, EU processing, no training on our data, prompt retention decision |
| Email notifications | Code exists, worker off without `EMAIL_WORKER=1` and provider keys | Resend DPA/SCC, EU region, address verification, bounce handling test |
| Web push | Code exists; VAPID keys must be configured | Assess browser push vendors; confirm payload has no vote intentions |
| Analytics | Not planned | Would need a consent banner, cookie policy change and ROPA update first |
| Backups | Not documented | Define encrypted EU backups, retention and restore test before beta |

## Residual risks

1. **Special-category opinions.** Vote intentions and proxy instructions can reveal political
   opinions. Explicit consent and the short assembly+30-day retention are the main safeguards;
   the legal review must confirm the Art. 9 condition.
2. **Small groups.** Anonymous counts are suppressed below three, but a very small society can
   still make inference easier. Consider a higher threshold for small societies.
3. **Free-text name and holder name.** A member could type extra personal data. The UI asks for
   a name only; do not add free-text “notes” fields.
4. **Proof files can contain more than membership.** The upload screen tells members to cover
   IBAN and other data; human review and the 30-day deletion limit the exposure.
5. **Error reports.** Even with data collection disabled, stack traces can include file paths.
   Confirm the Sentry project retention and access list.
6. **Email deliverability data.** The provider sees the address and message metadata; the DPA
   and region must be confirmed.

## Review cadence

Re-run this review when a field is added, a provider is enabled, retention changes or a new
screen collects data. Keep the ROPA and the retention table in sync.
