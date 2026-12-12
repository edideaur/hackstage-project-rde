# Data subject request procedure (DSAR)

Status: **draft operating procedure for counsel/DPO review. Not approved, not tested with a
real request.** The self-service export and delete features exist in code; the rest of this
procedure is manual and some of it is not implemented. Nothing here is legal advice.

This procedure covers requests under Chapter III GDPR from members and prospective members
of the Quorum prototype. It must be read with [`../retention.md`](../retention.md),
[`records-of-processing.md`](records-of-processing.md) and
[`review-checklist.md`](review-checklist.md).

## 1. Roles and contacts

| Role | Who | Responsibility |
| --- | --- | --- |
| Controller | `[Quorum legal entity — to be confirmed]` | Owns the decision and the response |
| Privacy contact | `[privacy@… — to be confirmed]` | Intake, acknowledgment, member communication |
| DPO | **not appointed — decision pending** | Advice, escalation, register oversight |
| Operator / engineer | `[name — to be confirmed]` | Runs export, deletion and manual queries |
| Legal counsel | `[name — to be confirmed]` | Reviews refusals, extensions, complex requests |

Until the contact and DPO decision are confirmed, do not publish this procedure as a
member-facing promise. The current notice contains a demonstration address
(`privacy@quorum.example`).

## 2. Rights covered

| Right | GDPR | Quorum position |
| --- | --- | --- |
| Access and copy | Art. 15 | Self-service export plus a manual supplement (section 6) |
| Rectification | Art. 16 | Member edits name, language and societies in the account area |
| Erasure | Art. 17 | Self-service “Șterge contul” plus manual fallback (section 7) |
| Restriction | Art. 18 | **No self-service control.** Manual hold only (section 8) |
| Objection | Art. 21 | Manual assessment; stop the affected legitimate-interest processing |
| Portability | Art. 20 | JSON export from the account area |
| Withdraw consent | Art. 7(3) | Delete the intention/backing/proxy, clear email, disable push, or delete the account |
| Automated decisions | Art. 22 | None: membership verification is human; no scoring or profiling with legal effect |
| Complaint | Art. 77 | ANSPDCP (Romania) or the member’s local authority |

A request does not have to use a form, cite GDPR, or use the words “data subject request”.
Treat any expression of concern about personal data as a possible request and triage it.

## 3. Intake

### 3.1 Channels

1. **In-app, signed in:** the member uses “Descarcă datele mele” or “Șterge contul” on the
   account page. These are authenticated requests and normally need no further identity
   check.
2. **Email:** `[privacy@… — to be confirmed]`. The current notice shows
   `privacy@quorum.example`, which is a demonstration address and must not be treated as
   monitored.
3. **Post:** `[address — to be confirmed]`.
4. **Verbal / social media / staff:** record the request and ask the person to confirm it in
   writing or through the signed-in account, without disclosing any data in the first reply.

### 3.2 First response targets

| Step | Target | Legal status |
| --- | --- | --- |
| Log the request in the DSAR register | Same working day | Internal control |
| Acknowledge receipt | 5 working days | Good practice, not a GDPR deadline |
| Verify identity | Without undue delay | Record the dates; do not let identity checks become an excuse for delay |
| Substantive response | **1 month from receipt** | Art. 12(3) |
| Extension notice (complex) | Before the first month ends | Up to 2 further months, with reasons |
| Erasure completion | Same response window | Art. 17 |

Time spent waiting for identity evidence must be recorded. Do not tell the requester that a
clock has “paused” unless the delay is genuinely caused by their identity evidence.

### 3.3 DSAR register fields

Keep the register in a restricted-access system (not a public ticket queue). Do not paste
proof files, intentions, email content or tokens into it.

- request id and date/time received (UTC);
- channel and the exact wording (or a safe summary);
- requester name and contact used;
- right(s) requested;
- identity-verification method and date;
- deadline, any extension and the reason;
- affected systems/tables;
- actions taken, date and operator;
- response sent, date and channel;
- refusal/partial refusal ground, if any;
- reviewer and evidence location.

Retention of the register: `[to be set by counsel/DPO — suggested 24 months after closure,
then delete or anonymise]`. It contains personal data and must not be kept indefinitely by
default.

## 4. Identity verification

The member account is passwordless: a session cookie is the authentication factor. The
chosen name is not verified, email is optional and a member number is optional. This makes
remote identity checks harder than in a normal account system.

### 4.1 Signed-in request

If the request arrives through the authenticated member area, the session is sufficient for
export and deletion. The API resolves the member from the session; the member cannot name
another member id. Record “authenticated session” as the verification method.

### 4.2 Email or post

1. **Do not confirm or deny that an account exists** in the first reply.
2. Ask the requester to send the request from the email address stored on the account, if
   one is stored. If no email is stored, or the address does not match, ask them to use the
   signed-in account area or to provide proportionate supporting information.
3. Proportionate information may include: the name used in the account, the societies
   claimed, approximate sign-up date, and the last action they remember. Do not ask for a
   government ID, a membership-proof file or a password as a first step.
4. If doubt remains, ask for one additional item and explain why. Do not collect more than
   is necessary to verify the request.
5. If verification fails, refuse in writing, explain the doubt and the complaint route.
   Do not disclose the data “to help”.
6. Record the method and the documents seen (not copies, unless counsel says otherwise) in
   the register.

### 4.3 Someone acting for a member

Require written authority from the member and verify the member’s identity as above, unless
the representative has legal authority (for example a court appointment). Counsel must
review the authority wording.

## 5. The one-month clock

1. The clock starts when the controller receives the request, not when the member fills in a
   form. If the request is unclear, ask for clarification promptly and record the date.
2. Respond within **one month** of receipt. The response may be a copy, a confirmation that
   action was taken, or a reasoned refusal.
3. For complex or numerous requests, extend by **up to two further months**. Send the
   extension notice before the first month ends, with the reason.
4. Requests are normally free. A manifestly unfounded or excessive request may be refused
   or charged a reasonable fee; the burden is on the controller and counsel must approve the
   refusal.
5. If the controller does not act, tell the member about the complaint route and the
   possibility of a judicial remedy (Art. 77–79).

## 6. Access and export

### 6.1 Self-service export

The member uses “Descarcă datele mele” on the account page, which calls:

```
GET /api/member/export
```

The response is a JSON attachment named `quorum-datele-mele-YYYY-MM-DD.json` with
`format: "quorum-member-export-v1"`. It contains only rows scoped to the signed-in member:

- `profile`: id, name, phone, language, created-at, consent-at and consent version;
- `memberships`: society id/name, member number, status, created-at;
- `intentions`: agenda item, assembly, choice, updated-at;
- `backings`: proposal, society, named flag, created-at;
- `proxyForms`: assembly, holder name, instructions, prepared-at;
- `esignRequests`: assembly, type, provider, status, signature level, timestamps.

The export request is audited as `member.data.export` with counts, not content.

### 6.2 What the export does not contain

The export is not a complete Art. 15 answer by itself. It omits at least:

- email preferences and `email_outbox` delivery rows (address, subject/payload, status);
- push subscriptions, push preferences and quiet hours;
- agenda-view rows (one per item, first-view time);
- question-rate counters;
- membership-proof metadata and files (files are deleted 30 days after the decision; a
  pending proof may still exist);
- audit entries that reference the member (pseudonymous `member:<hash>` reference);
- feedback, activation events, proposal reports/grants and AI-usage counters;
- the source of data, recipients, retention periods and the logic behind any processing.

For a full access request, an operator must compile a **manual supplement** from the
database. Use a read-only, least-privilege session, select only the requester’s rows, and
have a second person check the output before sending. Do not include other members’ data,
named backers, admin notes, secrets, or information protected by legal privilege.

### 6.3 Format and explanation

Provide the export plus the supplement as JSON or CSV. Add a short cover note that explains
field names, internal codes, the source of each category, recipients/subprocessors, retention
and the member’s other rights. Do not dump raw SQL output or internal IDs that are not
meaningful to the member.

## 7. Erasure

### 7.1 Self-service deletion

The member uses “Șterge contul” on the account page, types `ȘTERGE` and confirms. The client
calls:

```
DELETE /api/member/account
Content-Type: application/json

{"confirm": "ȘTERGE"}
```

The handler:

1. resolves the member from the session (no member id is accepted from the client);
2. deletes membership-proof files for that member;
3. deletes the `member` row in one transaction;
4. relies on `ON DELETE CASCADE` for memberships, intentions, backings, proxy forms,
   sessions, question logs, events, feedback, agenda views, push/email preferences,
   subscriptions, e-sign requests and similar personal rows;
5. sets `proposal.proposer_id` to `NULL` for proposals the member created;
6. writes an audit entry `member.account.delete` with counts only;
7. clears the member session cookie.

The response is `{"ok": true, "deleted": {...counts...}}`.

### 7.2 Manual request by email

1. Verify identity as in section 4.
2. Prefer asking the member to use the self-service flow; it is faster and avoids an
   operator handling the session.
3. If the member cannot use the flow, an authorised operator may run the same deletion
   path only after the controller approves it in writing. Do not run ad-hoc SQL outside the
   reviewed path.
4. Record the request id, approval, counts and date in the register. Send the member the
   deletion summary (without internal identifiers).

### 7.3 Residual data to explain honestly

Deletion is not absolute. Explain that:

- anonymous counts remain and can no longer be linked to the member;
- proposal text remains as shared content, with `proposer_id` set to `NULL`;
- the audit log keeps a pseudonymous `member:<hash>` reference and the action, not the
  member’s name; actor/IP are anonymised after 24 months;
- backups may still contain the data until the backup rotation period ends. **Backup
  deletion and restore are not yet documented**; do not promise a specific backup erasure
  date until the backup policy is approved;
- copies held by a provider (email, error tracking, AI) depend on that provider’s deletion
  process and DPA, which is **not signed**.

### 7.4 When erasure can be refused or limited

Consider Art. 17(3) exceptions (legal obligation, legal claims, freedom of expression,
public-interest archiving/research/statistics). Counsel must approve any refusal. Do not
delete shared public documents or audit evidence needed for an open incident or legal claim;
instead restrict access and document why.

## 8. Restriction and objection

### 8.1 Restriction (Art. 18)

There is **no restriction flag or self-service control in the application**. A restriction
request is therefore a manual, best-efforts process until engineering adds a control:

1. Verify identity and log the request.
2. Decide which processing must stop. “Restriction” means keeping the data but limiting
   future processing, not deleting it.
3. Practical interim measures:
   - stop email and push for the member (clear preferences / disable subscription);
   - stop the agenda-view feature for the member (do not write new views);
   - avoid automated use of the data and limit access to named staff;
   - preserve the data in place, marked in the register, until the request is resolved.
4. Do **not** silently delete the account as a substitute for restriction; ask the member
   which outcome they want.
5. Tell the member if a technical limitation means the restriction cannot be fully applied,
   and record the limitation. This is a known gap; see
   [`review-checklist.md`](review-checklist.md).

### 8.2 Objection (Art. 21)

Objections are most likely to the legitimate-interest processing: agenda views, question
counters, security logs and audit. Assess each:

- **Agenda views:** delete the member’s `agenda_view` rows and stop writing new ones; this
  removes the “new/already read” feature for that member.
- **Question counter:** the counter is an abuse limit. An objection may be balanced against
  the need to prevent abuse; counsel/DPO must decide. Do not simply disable rate limits.
- **Audit and security logs:** usually retained for legal accountability and security; if
  the member objects, explain the compelling grounds and restrict access rather than delete
  evidence.

Record the balancing decision and the response. If the controller continues processing,
tell the member about the complaint and judicial routes.

## 9. Logging and evidence

- The application audit log records export and deletion actions with counts. It does not
  record the contents.
- The DSAR register records the request, verification, decision, response and operator.
- Keep copies of the acknowledgment, extension, refusal and final response, plus the
  export/supplement manifest (hashes, row counts, date).
- Do not keep a copy of the member’s export or proof file after the response is sent unless
  needed for an open complaint or legal claim; if kept, restrict access and set a deletion
  date.
- Never put special-category data, tokens or full email bodies in a ticket or chat.

## 10. Templates

Romanian is the primary member language. Use the member’s language where known. Replace
`<…>`; do not send a template with placeholders left in.

### 10.1 Acknowledgment (RO)

> Bună ziua, `<nume>`,
>
> Am primit cererea ta din `<data>` privind `<dreptul invocat>`. Am înregistrat-o cu numărul
> `<ID>` și îți răspundem în termen de o lună, până la `<data limită>`.
>
> Dacă avem nevoie de informații suplimentare pentru a-ți confirma identitatea, îți scriem
> separat. Nu îți vom cere date mai multe decât este necesar.
>
> Pentru întrebări: `<adresă monitorizată>`.
>
> `<nume operator>`, Quorum

### 10.2 Acknowledgment (EN)

> Hello `<name>`,
>
> We received your request on `<date>` about `<right>`. It is logged as `<ID>`. We will
> respond within one month, by `<deadline>`.
>
> If we need more information to verify your identity, we will write separately. We will
> not ask for more data than necessary.
>
> Questions: `<monitored address>`.
>
> `<operator name>`, Quorum

### 10.3 Identity check (RO)

> Pentru a proteja contul, nu putem trimite datele până nu confirmăm că cererea vine de la
> titular. Te rugăm să ne scrii de pe adresa de email din cont sau să folosești butonul
> „Descarcă datele mele” din contul autentificat. Dacă nu ai o adresă în cont, îți putem
> cere informații restrânse despre cont (numele folosit, societățile, data aproximativă a
> înscrierii). Nu ne trimite buletin, parolă sau fișier de dovadă prin email.

### 10.4 Extension (RO)

> Cererea ta `<ID>` este complexă și avem nevoie de mai mult timp pentru a o soluționa
> corect. Prelungim termenul cu `<o lună / două luni>`, până la `<data>`, conform art. 12(3)
> GDPR. Motivul: `<motiv>`. Îți mulțumim pentru răbdare.

### 10.5 Erasure confirmation (RO)

> Am șters contul și datele asociate la `<data>`. Au fost șterse: numele, apartenențele,
> intențiile, susținerile, formularele de procură, sesiunile, preferințele de notificare și
> fișierele de dovadă. Contoarele anonime rămân, dar nu mai pot fi legate de tine. Textul
> propunerilor publice rămâne, fără numele tău. Jurnalul de audit păstrează o referință
> pseudonimă a operațiunii, fără numele tău.
>
> Backupurile pot conține date până la `<perioadă — de confirmat>`. Dacă ai întrebări:
> `<adresă>`.

### 10.6 Refusal (RO)

> Nu putem da curs cererii `<ID>` pentru `<dreptul>` deoarece `<motivul legal, de ex. art.
> 17(3) GDPR>`. Am decis `<ce rămâne>` și îți explicăm mai jos. Poți depune plângere la
> ANSPDCP (`www.dataprotection.ro`) sau te poți adresa instanței. Pentru întrebări:
> `<adresă>`.

> **Counsel must approve refusal wording before it is sent.** Do not copy a template
> ground that does not fit the facts.

## 11. Escalation and complaints

- Member unhappy with the response: offer a review by the controller and, if appointed,
  the DPO; then ANSPDCP or the courts.
- Suspected data breach in the request or response: follow
  [`breach-notification.md`](breach-notification.md) immediately.
- Request involves another member’s data: do not disclose it; redact and document.
- Request from a public authority: route to counsel before responding; check legal basis
  and notify the controller.

## 12. Open items for counsel / DPO

1. Confirm the controller identity and a monitored privacy contact; replace
   `privacy@quorum.example`.
2. Decide whether a DPO is required and, if so, appoint and publish the contact.
3. Approve the identity-verification standard for a passwordless, optional-email product.
4. Approve the one-month workflow, extension wording, refusal grounds and the DSAR register
   retention period.
5. Decide how restriction and objection are implemented when the app has no restriction
   flag; specify the minimum engineering change.
6. Decide the residual-data wording for audit entries, anonymous counts, proposal text and
   backups.
7. Set a backup retention/erasure statement before promising deletion from backups.
8. Approve the Romanian and English templates, including the complaint route.
9. Decide whether a request log can be kept in the existing ticket system or needs a
   separate restricted register.
10. Test the procedure end-to-end with a test account and record the result.
