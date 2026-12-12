# Data processing agreement — draft template

Status: **draft template for counsel review. Nothing in this file is signed, negotiated,
approved or in force.** It is not legal advice and must not be sent to a provider as an
executed contract. Complete every `[…to be confirmed…]` field, have counsel review it, and
file the countersigned agreement (with any SCCs) before enabling a provider for real member
data.

This template follows the mandatory content of Article 28(3) GDPR. Use one agreement per
provider. Schedule 1 records what that provider actually does; Schedule 2 is the approved
subprocessor list; Schedule 3 records security measures; Schedule 4 records the transfer
mechanism. A provider that is self-hosted by the controller, or that determines its own
purposes, may not be a processor at all — counsel must decide the role first.

Cross-references: [`records-of-processing.md`](records-of-processing.md),
[`subprocessors.md`](subprocessors.md), [`dpa-checklist.md`](dpa-checklist.md),
[`review-checklist.md`](review-checklist.md).

## 1. Parties and roles

This Data Processing Agreement (“DPA”) forms part of the agreement between:

- **Controller:** `[Quorum legal entity — to be confirmed]`, registered at
  `[address — to be confirmed]`, represented by `[name, role]` (“Controller”); and
- **Processor:** `[provider legal name]`, registered at `[address]`, represented by
  `[name, role]` (“Processor”).

The Controller determines the purposes and means of the processing described in Schedule 1.
The Processor processes Personal Data only as a processor on the Controller’s documented
instructions, including the instructions in this DPA and Schedule 1.

**Controller contact for data protection:** `[privacy@… — to be confirmed]`.
**Processor contact for data protection / security:** `[name, email, phone]`.
**Controller DPO:** `[not appointed — decision pending]`.

Where the Processor is established outside the EEA, or processes Personal Data outside the
EEA, Schedule 4 applies.

## 2. Subject matter, duration, nature and purpose

### 2.1 Subject matter

The Processor provides the service identified in Schedule 1 and processes Personal Data
only as necessary to provide that service, secure it and support the Controller as described
in this DPA.

### 2.2 Duration

Processing starts when the service is enabled and continues for the term of the underlying
service agreement. After termination or expiry, the Processor must return or delete
Personal Data in accordance with clause 11. The deletion period in Schedule 1 is part of the
duration of processing.

### 2.3 Nature and purpose

The nature of the processing is `[hosting / storage / transmission / error monitoring /
answer generation / backup — select for this provider]`. The purpose is limited to
`[purpose from Schedule 1]`. The Processor must not process Personal Data for its own
purposes, for advertising, for product improvement beyond the documented service, or to
train or improve a general AI model.

### 2.4 Categories of data subjects

- members and prospective members of Romanian collective-management societies;
- visitors to the public site (only where the service receives technical data);
- operators/administrators of the Quorum instance;
- persons named in a member-prepared proxy or membership-proof file, where applicable.

### 2.5 Categories of Personal Data

Depending on Schedule 1: chosen name, language, optional email address, consent timestamp
and notice version; society and optional member number, membership status and verification
decision; membership-proof file metadata and, where the service stores the file, the file
content; vote intentions and prepared proxy instructions; proposal backings and the optional
“show my name” flag; session token hashes; push endpoint and browser keys; notification
preferences and quiet hours; agenda-view records; question-rate counters; audit records
(actor reference, action, object reference, salted IP hash); error reports (stack trace,
request id, environment). See the ROPA for the full inventory.

> **Special-category warning.** Vote intentions and proxy instructions can reveal a
> political opinion. Membership proof can reveal society membership and may contain
> identity or financial data the member did not redact. The Processor must treat these
> categories as sensitive, restrict access to named personnel, and never use them for a
> purpose of its own. The legal condition for this processing is still under review — see
> [`dpia-screening.md`](dpia-screening.md).

### 2.6 Controller instructions

The Controller instructs the Processor to process Personal Data solely to provide the
service in Schedule 1, to secure it, to prevent abuse, to assist with the Controller’s
GDPR obligations and to comply with the Controller’s documented instructions. The
Processor must immediately inform the Controller if, in its opinion, an instruction
infringes the GDPR or another applicable law.

## 3. Processor obligations

The Processor must:

1. **Process only on instructions.** Process Personal Data only on the Controller’s
   documented instructions, including for transfers, unless required to do so by EU or
   Member State law. If law requires processing, the Processor must inform the Controller
   before processing unless the law prohibits that notice on important public-interest
   grounds.
2. **Confidentiality.** Ensure that persons authorised to process Personal Data are bound
   by appropriate confidentiality obligations (contractual or statutory) and receive
   appropriate training.
3. **Security.** Implement and maintain the technical and organisational measures in
   Schedule 3, taking account of the state of the art, the costs of implementation and the
   nature, scope, context and purposes of processing, as well as the risk to data subjects.
4. **Assistance with data subject rights.** Assist the Controller by appropriate technical
   and organisational measures, insofar as possible, in fulfilling the Controller’s
   obligation to respond to requests under Chapter III GDPR. The Processor must not answer
   a data subject request itself unless the Controller instructs it to; it must forward the
   request without undue delay.
5. **Assistance with security, breach, DPIA and prior consultation.** Assist the Controller
   in ensuring compliance with Articles 32–36 GDPR, taking into account the nature of the
   processing and the information available to the Processor.
6. **Breach notification.** Notify the Controller without undue delay, and in any event
   within the period in Schedule 1 (target: 24 hours after becoming aware), when it becomes
   aware of a Personal Data Breach. The notice must include the information in clause 8.
   The Processor must not notify a supervisory authority or data subjects on the
   Controller’s behalf unless instructed in writing, except where law requires it.
7. **Records.** Maintain records of processing carried out on behalf of the Controller,
   including the categories of processing, transfers, and a list of subprocessors, and make
   them available to the Controller on request.
8. **No sale or independent use.** Not sell, rent, disclose or otherwise use Personal Data
   for its own purposes, for advertising, or to train a model, except as expressly agreed in
   writing in Schedule 1.
9. **No re-identification.** Not attempt to re-identify pseudonymised or aggregated data,
   and not combine Personal Data with data from another source, unless instructed by the
   Controller in writing.
10. **Notification of requests and government access.** Promptly notify the Controller of
    any legally binding request for disclosure of Personal Data by a public authority,
    unless prohibited by law, and challenge disproportionate requests where lawful.
11. **Deletion and return.** Return or delete Personal Data as required by clause 11 and
    certify deletion on request.

## 4. Subprocessors

4.1 The Processor must not engage another processor (“Subprocessor”) without the
Controller’s prior specific or general written authorisation. The initial authorised
Subprocessors are listed in Schedule 2. A general authorisation is given only for the
categories listed there.

4.2 The Processor must give the Controller prior written notice of any intended addition or
replacement of a Subprocessor, at least `[30]` days before the change, with the information
needed to assess it (name, location, service, data, transfer mechanism). The Controller may
object on reasonable data-protection grounds. If the parties cannot resolve the objection,
the Controller may suspend or terminate the affected service without penalty.

4.3 The Processor must impose on each Subprocessor, by written contract, data-protection
obligations that are at least as protective as this DPA, in particular regarding
confidentiality, security, breach notification, transfers and deletion. The Processor
remains fully liable to the Controller for the Subprocessor’s performance.

4.4 The Processor must maintain an up-to-date list of Subprocessors and provide it to the
Controller on request. Schedule 2 must be re-issued when the list changes.

## 5. International transfers

5.1 The Processor must process Personal Data within the EEA unless the Controller has
authorised a transfer in writing and a valid transfer mechanism is in place.

5.2 Where a transfer outside the EEA is authorised, the parties must put in place the
appropriate safeguards under Chapter V GDPR, normally the **2021/914 SCCs, Module 2
(controller to processor)**, completed with the parties’ details, the processing in
Schedule 1, and the optional clauses selected by the Controller. For the United Kingdom,
the UK Addendum or IDTA applies if relevant. An adequacy decision may be relied on only if
it covers the specific recipient and processing.

5.3 Before any restricted transfer, the Processor must provide the information needed for a
transfer impact assessment, including onward transfers, government-access laws and
practices, and the location of support access. The Controller records the assessment in
Schedule 4.

5.4 The Processor must notify the Controller before changing the location of processing or
adding a Subprocessor outside the EEA. It must not onward-transfer Personal Data without
the Controller’s prior written authorisation and a flow-down of the same safeguards.

## 6. Data subject requests

6.1 The Processor must have a documented route for data subject requests and must forward
any request it receives to the Controller without undue delay and in any event within
`[3]` working days.

6.2 The Processor must provide the functionality and information the Controller reasonably
needs to respond, including the ability to export, correct, restrict, delete and return
Personal Data, and to explain the categories of data and recipients.

6.3 The Processor must not charge the Controller for reasonable assistance under this
clause unless the underlying agreement says otherwise.

## 7. Security

7.1 The Processor must implement at least the measures in Schedule 3, including encryption
in transit and at rest, access control and MFA for administrative access, logging,
vulnerability management, secure development, personnel confidentiality and physical
security.

7.2 The Processor must notify the Controller without undue delay of any change that
materially reduces the security of the service.

7.3 The Controller may require the Processor to demonstrate compliance by responding to a
security questionnaire and by providing an independent report (for example SOC 2 Type II or
ISO/IEC 27001 certificate) at least annually.

## 8. Personal Data Breach

8.1 “Personal Data Breach” has the meaning in Article 4(12) GDPR: a breach of security
leading to accidental or unlawful destruction, loss, alteration, unauthorised disclosure of,
or access to, Personal Data.

8.2 The Processor must notify the Controller without undue delay and within the period in
Schedule 1 after becoming aware. The initial notice must include, to the extent known:

- what happened, when and how it was detected;
- the categories and approximate number of data subjects and records affected;
- the categories of Personal Data and whether special-category data is involved;
- the likely consequences for data subjects;
- the measures taken or proposed to contain and remediate the breach;
- a named contact for follow-up.

8.3 The Processor must provide updates as more information becomes available and must
cooperate fully with the Controller’s investigation, notification and remediation. The
Processor must not delay notification to complete its investigation.

8.4 The Processor must preserve evidence and must not delete logs, snapshots or affected
data until the Controller confirms that preservation is no longer required, unless
deletion is necessary to contain the breach and is documented.

8.5 The Controller remains responsible for deciding whether to notify the supervisory
authority or data subjects. The Processor must not make that notification or issue a public
statement without the Controller’s written instruction, unless required by law.

## 9. Audit and inspection

9.1 The Processor must make available all information necessary to demonstrate compliance
with Article 28 GDPR and allow for and contribute to audits, including inspections, by the
Controller or an auditor mandated by the Controller.

9.2 Audits must be reasonable, during normal business hours, on at least `[30]` days’
notice, subject to confidentiality and to the safety of the Processor’s systems and other
customers. The Processor may satisfy the audit right with an current independent report
and a written questionnaire, but must permit an on-site inspection where the report is
insufficient or a breach requires it.

9.3 The Processor must notify the Controller without undue delay of any audit finding that
affects Personal Data.

## 10. Liability and indemnity

10.1 Liability between the parties is governed by the underlying service agreement and
applicable law, including Article 82 GDPR. Nothing in this DPA limits a data subject’s
rights or a party’s liability to a data subject.

10.2 The Processor must indemnify the Controller for fines, damages and reasonable costs
caused by the Processor’s breach of this DPA, to the extent permitted by law and the
underlying agreement. `[Counsel to review cap, exclusions and whether this is accepted by
the provider.]`

## 11. Return and deletion

11.1 At the Controller’s choice, on termination or on written request, the Processor must
return all Personal Data to the Controller in a structured, commonly used and
machine-readable format, and delete the Personal Data it holds.

11.2 Deletion must cover production data, replicas, logs and backups, unless EU or Member
State law requires retention. Where deletion from backups is technically impossible, the
Processor must isolate the data, prevent further processing, and delete it on the next
backup rotation; the period is recorded in Schedule 1.

11.3 The Processor must certify deletion in writing within `[30]` days of the request,
identifying the data, systems and backups covered. The Controller may audit the
certificate.

11.4 The Processor must delete Personal Data without undue delay when the Controller
instructs it and must not retain copies for its own purposes.

## 12. Term, order of precedence and governing law

12.1 This DPA takes effect when signed by both parties and continues until the later of the
end of the service agreement and completion of the return/deletion obligations.

12.2 In case of conflict, this DPA prevails over the underlying agreement on data-protection
matters; the SCCs prevail over this DPA to the extent of the conflict for restricted
transfers.

12.3 This DPA is governed by `[Romanian law — to be confirmed]`, and the courts of
`[city — to be confirmed]` have jurisdiction, without prejudice to mandatory data-protection
law and the SCCs.

12.4 Amendments must be in writing and signed by both parties. The Controller may update
Schedule 1 or 3 to reflect a change in processing only with the Processor’s written
agreement where the change increases the Processor’s obligations.

## Schedule 1 — Service, processing and retention

Complete **one row per service agreement**. A provider may appear in more than one row only
if the roles and terms are the same.

| Field | Hosting | Email (Resend) | Error tracking (Sentry-compatible) | AI/LLM (optional) | Backups |
| --- | --- | --- | --- | --- | --- |
| Provider legal name | `[TBD]` | Resend | `[operator of the configured endpoint]` | `[TBD — none configured]` | `[TBD]` |
| Service | Application server, Postgres/PGlite, private proof storage | Transactional email delivery | Server errors and consent-gated browser errors | “Ask the documents” answer generation | Encrypted database dumps |
| Purpose | Run the member and admin areas | Send opted-in notifications and account email | Diagnose bugs and keep the service available | Answer questions from public documents | Restore after loss or corruption |
| Nature | Storage, retrieval, transmission | Transmission, delivery metadata | Collection and storage of error events | Transmission to model; return of generated text | Storage |
| Data subjects | Members, admins, visitors | Members who opt in | Members, visitors, admins | Members who ask a question | Members, admins |
| Personal data | Account, membership, proof, intention, backing, proxy, session, push/email prefs, audit, views, counters | Email address, preferences, outbox subject/payload, provider id, status | Stack trace, request id, environment; **no user, cookies, headers, bodies or query strings** | Question text (may contain personal data) and public document excerpts; no account id is sent by Quorum | Same as production database, encrypted |
| Special categories | Yes — intentions/proxy may reveal political opinion; proof may reveal membership and extra data | No, but content of email may reveal membership/activity | No by design; verify configuration | Possibly, if the question contains it | Yes — inherits all production data |
| Location / region | `[EU region — to be confirmed]` | US company; EU (Ireland) sending region intended, **not verified** | `[region — to be confirmed; may be self-hosted]` | `[region — to be confirmed]` | `[EU region — to be confirmed]` |
| Retention | Per [`../retention.md`](../retention.md) | Outbox rows 90 days; address until opt-out/deletion | Up to 90 days intended; project setting to be confirmed | `[prompt/response retention — to be confirmed]` | PITR 14 days intended; logical backups 30 days intended |
| Subprocessors | `[attach list]` | `[attach list]` | `[attach list]` | `[attach list]` | `[attach list]` |
| Transfer mechanism | `[SCC / adequacy / none]` | SCC Module 2 intended; not signed | `[SCC / adequacy / self-hosted in EEA]` | `[SCC / adequacy / none]` | `[SCC / adequacy / none]` |
| Breach notice to Controller | `[24h target — to be agreed]` | `[24h target — to be agreed]` | `[24h target — to be agreed]` | `[24h target — to be agreed]` | `[24h target — to be agreed]` |
| Deletion on termination | `[30 days — to be agreed]` | `[30 days — to be agreed]` | `[30 days — to be agreed]` | `[30 days — to be agreed]` | `[backup rotation — to be agreed]` |
| DPA status | **not signed** | **not signed** | **not signed** | **not signed** | **not signed** |

Notes:

- The error-tracking row may describe a **self-hosted** service operated by the same
  controller. If so, it is not a processor-to-controller transfer and this DPA should be
  replaced by an internal operating note. Counsel/DPO must confirm who operates
  `rustrak.edideaur.works` and where it stores data.
- No AI provider is configured in the demo. Do not enable `LLM_API_URL` for real member
  data until the DPA, retention and no-training terms are signed.
- The backup row must match the real backup architecture in [`../security.md`](../security.md)
  and [`../deploy.md`](../deploy.md). Those documents are targets, not evidence that a
  provider is engaged.
- Browser push vendors (Google/Mozilla/Apple) are not covered by this template. Their role
  and terms must be assessed separately; see [`subprocessors.md`](subprocessors.md).

## Schedule 2 — Approved subprocessors

**No subprocessor is approved for real member data yet.** The list below is a placeholder
to be completed from each provider’s current subprocessor page, with the date and version.

| Provider | Service | Location | Personal data | Transfer mechanism | Approved? |
| --- | --- | --- | --- | --- | --- |
| `[none approved]` | — | — | — | — | ☐ no |

The Processor must notify changes under clause 4.2. Attach the provider’s subprocessor list
export to the ROPA when it is received.

## Schedule 3 — Technical and organisational measures

At minimum, and subject to the provider’s actual service:

1. **Encryption.** TLS 1.2+ in transit; encryption at rest for databases, object storage and
   backups; keys managed separately from data; documented rotation.
2. **Access control.** Unique accounts, MFA for administrative and support access, least
   privilege, quarterly access review, immediate revocation on departure.
3. **Logging and monitoring.** Audit logs for administrative access and data access;
   tamper-evident retention; alerting on suspicious access; no raw member data in logs where
   avoidable.
4. **Network and infrastructure.** Firewalls, private networking, patching, vulnerability
   scanning, secure configuration, DDoS protection at the hosting layer.
5. **Application security.** Secure development, dependency scanning, code review, secrets
   management, separation of production and non-production data.
6. **Personnel.** Confidentiality undertakings, background checks where lawful, privacy and
   security training, disciplinary process.
7. **Physical security.** Data-centre controls, visitor management, media disposal.
8. **Data minimisation and retention.** Collect only the fields in Schedule 1; delete per
   the stated periods; no copies outside the agreed systems.
9. **Resilience.** Backup, restore testing, incident response, business continuity, RPO/RTO
   targets recorded.
10. **Special-category controls.** Named-access lists for proof files and intention data;
    no support access without a ticket; no use for model training; no export to personal
    devices.

## Schedule 4 — Transfer impact assessment (to be completed)

| Question | Answer |
| --- | --- |
| Recipient and destination | `[provider, country, region]` |
| Transfer mechanism | `[adequacy / SCC Module 2 / other]` |
| SCC module and version | `[2021/914 Module 2 — to be attached]` |
| Government access laws relevant to the recipient | `[to be assessed by counsel]` |
| Practical likelihood of access | `[to be assessed]` |
| Supplementary measures | `[encryption, pseudonymisation, EU-only support, transparency report]` |
| Onward transfers | `[list]` |
| Assessment date and reviewer | `[pending]` |

## Signature block (not executed)

| Party | Name | Role | Signature | Date |
| --- | --- | --- | --- | --- |
| Controller | `[name]` | `[role]` | — | — |
| Processor | `[name]` | `[role]` | — | — |

> **Do not sign this template as-is.** The blanks must be completed for the specific
> provider, the Schedules must match the real service, and counsel must review it. A
> signature is evidence of a contract, not evidence that the processing is lawful.

## Items that require a lawyer or DPO

1. Controller legal entity, address, representative and privacy contact.
2. Whether each provider is a processor, a controller or a joint controller — especially
   the error-tracking endpoint (self-hosted?), Resend and the browser push vendors.
3. Whether the Art. 28(3) clauses and Schedule 1 are complete for each service.
4. The transfer mechanism and TIA for Resend (US), the error-tracking endpoint and any AI
   provider; whether SCC Module 2 is the right module.
5. The breach-notification period (24-hour target) and whether the provider can meet it.
6. Whether backups are covered by deletion obligations and what “deletion from backups”
   means for each provider.
7. The audit right, liability cap and indemnity — providers often refuse the draft wording.
8. Whether an AI provider may use prompts for training, and the retention of prompts and
   outputs.
9. Whether the special-category data (intentions, proxy instructions, proof files) needs
   additional contractual safeguards or a DPIA before processing.
10. Whether any provider’s terms incorporate its own subprocessors or onward transfers
    without notice.
