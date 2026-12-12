# Subprocessor register

Status: **draft register. No provider is approved for real member data. No DPA listed here
is signed.** “Not signed” means no countersigned DPA (and, where needed, SCCs) is on file.
The register is evidence of what is pending, not evidence of compliance.

Use this register with [`records-of-processing.md`](records-of-processing.md),
[`dpa-checklist.md`](dpa-checklist.md) and the draft
[`dpa-template.md`](dpa-template.md). Update the ROPA and the privacy notice when a row
changes. The controller is the Quorum project team (legal entity to be confirmed); the
member and admin areas are in scope.

## 1. Register

| # | Provider | Role | Service / feature | Purpose | Personal data | Data subjects | Region / location | Transfer mechanism | DPA status | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Hosting provider — `[TBD]` | Processor | Application server, PostgreSQL/PGlite, private proof storage, TLS/proxy | Run the member and admin areas | Name, language, email (optional), consent timestamp/version, society, optional member number, membership status/verifier/rejection, proof file, intentions, backings, proxy record, session hash, views, counters, audit, preferences | Members, prospective members, admins, visitors | `[EU region — to be confirmed]` | `[SCC / adequacy / EEA]` | **not signed** | Choose EU region; obtain subprocessor list, backup location, support-access locations and deletion-on-termination terms |
| 2 | Backup/storage provider — `[TBD]` | Processor | Encrypted database dumps and provider snapshots/PITR | Restore after loss or corruption | Same as production database, encrypted | Members, admins | `[EU bucket/region — to be confirmed]` | `[SCC / adequacy / EEA]` | **not signed** | Daily logical backup and PITR are targets in `docs/security.md`; no provider is engaged and no restore drill is recorded |
| 3 | Resend | Processor | Transactional email (`src/server/email.ts`) | Send opted-in notifications and account email | Email address, category preferences, consent/suppression times, outbox subject and payload, provider message id, delivery status | Members who opt in | US company; **EU (Ireland) sending region intended, not verified** | SCC Module 2 intended; **not signed/assessed** | **not signed** | Sign the Resend DPA; confirm domain/sending region and subprocessor list; do not enable `EMAIL_WORKER=1` for real data first |
| 4 | Error-tracking service (Sentry-compatible endpoint, `rustrak.edideaur.works` in code) | Processor — **or controller if self-hosted by Quorum** | Server errors, and browser errors only after consent | Diagnose bugs and keep the service available | Stack trace, request id, environment, tags; configuration disables user info, cookies, headers, request bodies, query strings and stack-frame variables | Members, visitors, admins | `[operator-configured — region to be confirmed]` | `[SCC / adequacy / self-hosted in EEA]` | **not signed** | Confirm who operates the endpoint, where it stores data, the access list and the 90-day project retention; if self-hosted, replace this row with an internal note |
| 5 | AI/LLM provider (optional, `LLM_API_URL`) | Processor, **if enabled** | “Ask the documents” answer generation (`src/server/ask-api.ts`, `src/server/summary-generator.ts`) | Answer questions from public document excerpts | Question text (may contain personal data), public document excerpts and citations; Quorum does not attach the member id to the prompt | Members who ask a question | `[provider/region — to be confirmed]` | `[SCC / adequacy / none]` | **not signed** | **No provider is configured in the demo.** Before enabling: DPA, EU processing, no training on data, prompt/output retention, logging controls, cost/abuse limits |
| 6 | Browser push service — Google (FCM), Mozilla, Apple, depending on browser | Processor/independent controller of the browser vendor | Web-push delivery (`src/server/push.ts`) | Deliver device notifications the member enabled | Push endpoint, `p256dh`/`auth` keys, user agent, last handshake, preferences, quiet hours, timezone; encrypted payload; **no vote intentions in the payload** | Members who enable push | Global; depends on browser vendor | Vendor terms; no SCC negotiated by Quorum | **not signed** | Assess before enabling push in production. The vendor may act as an independent controller for delivery metadata; confirm role, payload retention and transfer position |
| 7 | E-signature provider (optional, `ESIGN_API_URL`) | Processor, **if configured** | Hand an unsigned proxy PDF to a signing provider (`src/server/esign.ts`) | Let the member sign a proxy with a provider | Member name/reference, holder name, per-item instructions, assembly and unsigned PDF | Members who choose e-signature; holder name | `[provider/region — to be confirmed; Romanian/EU providers exist]` | `[SCC / adequacy / EEA]` | **not signed** | **No provider is configured in the demo.** Quorum never receives the signed document. If enabled, add the provider’s DPA, role and transfer terms |

Legend: **not signed** = no countersigned DPA/SCC on file. **Not configured** = the feature is
off unless an operator sets the environment variable; no data is sent in the demo.

## 2. What this register does not cover

- **The controller’s own staff and contractors.** They are not subprocessors, but access
  must be role-limited and covered by confidentiality.
- **The hosting provider’s own subprocessors.** Obtain the current list and attach it to the
  ROPA; they are not separately listed here until received.
- **Browser and operating-system vendors** beyond push delivery, such as the browser’s
  update or crash-reporting services. They are outside Quorum’s processing.
- **Payment providers, SMS/OTP providers, analytics and advertising.** None are used in the
  prototype. Adding one requires a new row, DPA, transfer assessment, ROPA/privacy-notice
  update and a consent change if needed.
- **Public authorities.** Disclosures required by law are not a subprocessor relationship;
  handle them under the DPA/counsel process.

## 3. Change control

Before adding or replacing a provider:

1. Confirm the role (processor, controller, joint controller) and the exact data flow.
2. Obtain and review the DPA, subprocessor list, security report and transfer terms; use
   [`dpa-template.md`](dpa-template.md) as the checklist, not as an executed contract.
3. Complete the transfer assessment and record the region for production, backups, logs and
   support access.
4. Update this register, the ROPA, [`privacy-notice-en.md`](privacy-notice-en.md) and the
   Romanian notice if the provider is member-facing.
5. If the provider enables a new purpose or special-category data, update the DPIA screening
   and consent wording.
6. Record the signature date and file location in [`dpa-checklist.md`](dpa-checklist.md).
7. Do not enable the feature for real member data until steps 1–6 are done.

## 4. Status summary

| Provider | DPA | EU region confirmed | Subprocessor list received | Ready for real data? |
| --- | --- | --- | --- | --- |
| Hosting | ☐ not signed | ☐ no | ☐ no | ☐ no |
| Backups | ☐ not signed | ☐ no | ☐ no | ☐ no |
| Resend | ☐ not signed | ☐ no (Ireland intended) | ☐ no | ☐ no |
| Error tracking | ☐ not signed | ☐ no | ☐ no | ☐ no |
| AI provider | ☐ not signed | ☐ no (not configured) | ☐ no | ☐ no |
| Browser push | ☐ not signed | ☐ no | ☐ no | ☐ no |
| E-signature | ☐ not signed | ☐ no (not configured) | ☐ no | ☐ no |

## 5. Items that require a lawyer or DPO

1. Confirm the controller entity and whether each provider is a processor, controller or
   joint controller — especially the error-tracking endpoint (self-hosted?) and the browser
   push vendors.
2. Approve the DPA template and the provider-specific Schedules before signature.
3. Decide the transfer mechanism for Resend (US), the error-tracking endpoint and any AI or
   e-signature provider; complete the TIA.
4. Confirm the EU region for production, backups, logs and support access; obtain written
   confirmation, not a marketing page.
5. Decide whether backups are in scope of the deletion obligation and how deletion from
   backups is evidenced.
6. Approve the subprocessor change-notice period and the right to object.
7. Review the security report/audit evidence for each provider and whether it is sufficient.
8. Confirm whether browser push requires a separate assessment or consent wording.
9. Decide whether the e-signature provider is a processor for Quorum or a separate
   controller/trust service; update the member notice accordingly.
10. Re-review this register when a provider, region, feature or retention period changes.
