# DPA checklist

Status: **nothing below is signed.** No provider is approved for real member data yet. The
hackathon demo runs locally/with test data; email and push workers stay off unless configured.

Use one row per provider. “Signed” may only be ticked when the countersigned DPA (and, where
needed, the SCC module) is on file.

## Status board

| Provider | Role | Service used | DPA status | SCC / transfer status | EU residency confirmed | Owner | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Hosting provider (TBD) | Processor | App server + Postgres/PGlite + private proof storage | ☐ not signed | ☐ not assessed | ☐ not confirmed | TBD | Choose an EU region; confirm subprocessor list, backup location and deletion on termination |
| Resend | Processor | Transactional email (`src/server/email.ts`) | ☐ not signed | ☐ SCCs pending | ☐ EU (Ireland) sending region intended, not verified | TBD | US company. Sign the Resend DPA; confirm the domain/region; record the subprocessor list |
| Sentry-compatible error endpoint (`rustrak.edideaur.works` in code) | Processor (operator-configured) | Server and consent-gated browser errors | ☐ not signed | ☐ not assessed | ☐ not confirmed | TBD | Confirm who operates it, where it stores data, retention (90 days intended) and whether it is self-hosted |
| AI/LLM provider (optional, `LLM_API_URL`) | Processor, if enabled | “Ask the documents” answer generation | ☐ not signed | ☐ not assessed | ☐ not confirmed | TBD | **No provider is configured in the demo.** If enabled, question text + public document excerpts leave the app |
| Browser push service (Google/Mozilla/Apple) | Independent controller/processor of the browser vendor | Web-push delivery | n/a (browser vendor terms) | ☐ not assessed | ☐ depends on vendor | TBD | Endpoint + encrypted payload only; no vote intentions in payloads. Assess before enabling push in production |
| Backup/storage provider (TBD) | Processor | Database backups | ☐ not signed | ☐ not assessed | ☐ not confirmed | TBD | Define retention, encryption and restore testing |

## Questions to ask every processor

1. **Role and instructions.** Will you process only on our documented instructions? Do you
   subprocess without notice or consent?
2. **Subprocessors.** Full list, locations, and how changes are notified. Are any outside the
   EEA?
3. **Location.** Which regions host production data, backups, logs and support access? Can we
   pin an EU region contractually? Is support access from outside the EEA?
4. **Transfers.** Which transfer mechanism applies (adequacy decision, SCC module, UK IDTA)?
   Are the SCCs signed and appended to the DPA?
5. **Security.** Encryption in transit and at rest, key management, access control, MFA,
   logging, vulnerability management, incident notification timeline.
6. **Breach notification.** Who tells us, within what time, with what content? Do you notify
   the supervisory authority or do we?
7. **Deletion and return.** What happens on termination? Are backups included? How long until
   deletion is complete?
8. **Audit.** Can we audit or receive an independent report (SOC 2 / ISO 27001)?
9. **Confidentiality.** Are staff bound by confidentiality? Is training documented?
10. **Data subject requests.** How do you assist with access, erasure and objection?
11. **AI-specific (if used).** Is the data used for training? Is there a zero-retention
    option? Which model/region? Can we disable logging? What is the retention of prompts?
12. **Push-specific.** Which push service receives the endpoint in each browser? What is the
    payload retention? Is the payload encrypted end-to-end to the browser?

## EU residency checks

- [ ] Production database and object storage pinned to an EU region.
- [ ] Backups in the same region (or a documented EU region).
- [ ] Error-reporting project in the EU, or a documented transfer + SCC.
- [ ] Email sending domain verified in the EU region; DPA/SCC on file.
- [ ] AI provider (if enabled) offers EU processing and no training on our data.
- [ ] Admin/support access from outside the EEA documented and minimised.
- [ ] Subprocessor list exported and attached to the ROPA.

## Signature record

| Document | Version | Signed by Quorum | Signed by provider | Date | File location |
| --- | --- | --- | --- | --- | --- |
| Hosting DPA | — | ☐ | ☐ | — | — |
| Resend DPA + SCCs | — | ☐ | ☐ | — | — |
| Sentry/error-reporting DPA | — | ☐ | ☐ | — | — |
| AI provider DPA (only if enabled) | — | ☐ | ☐ | — | — |
| Backup provider DPA | — | ☐ | ☐ | — | — |

Do not paste a signature date or tick “signed” until the executed document is filed. This
checklist is evidence of what is **pending**, not of compliance.
