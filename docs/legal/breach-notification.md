# Personal data breach notification procedure

Status: **draft for counsel/DPO review. Not approved, not tested.** The technical incident
steps are in [`../incident-response.md`](../incident-response.md); this document adds the
GDPR decision and notification record. Nothing here is legal advice or evidence that
Quorum has notified anyone.

Read with [`../security.md`](../security.md), [`records-of-processing.md`](records-of-processing.md),
[`dsar-procedure.md`](dsar-procedure.md) and [`review-checklist.md`](review-checklist.md).

## 1. What counts as a personal data breach

A personal data breach is a breach of security leading to the accidental or unlawful
destruction, loss, alteration, unauthorised disclosure of, or access to, personal data
(Art. 4(12) GDPR). Examples for Quorum:

- a member’s vote intentions, proxy instructions or membership status are exposed to another
  member, a society, a label, an employer or the public;
- membership-proof files are downloadable without authorisation, or a proof file contains
  more data than the member intended;
- an admin account or session token is taken over, or `BETTER_AUTH_SECRET` leaks;
- the database, a backup or an export file is lost, stolen or restored to the wrong place;
- a misdirected email reveals an address, a society or a notification;
- a provider (hosting, Resend, error tracking, AI, backup) suffers a breach affecting
  Quorum data;
- a bug makes personal data unavailable or corrupts it without a restorable copy
  (availability breach);
- error reports or logs unexpectedly contain user data, cookies, headers, bodies or query
  strings.

Not every security incident is a personal data breach. A failed login, a blocked port scan
with no access, or a denial-of-service with no data exposure may be an incident but not a
notifiable breach. Record the assessment either way.

## 2. Roles

| Role | Who | Responsibility |
| --- | --- | --- |
| Controller | `[Quorum legal entity — to be confirmed]` | Owns the Art. 33/34 decision and filing |
| DPO | **not appointed — decision pending** | Advice, independent review, register |
| Incident lead | `[name — to be confirmed]` | Runs containment and the timeline |
| Privacy contact | `[privacy@… — to be confirmed]` | Member communication |
| Legal counsel | `[name — to be confirmed]` | Reviews notification and member wording |
| Processor contacts | `[hosting, Resend, error tracking, AI, backup]` | Notify Quorum under their DPA (none signed yet) |

The controller is the entity that must notify ANSPDCP. A processor must notify the
controller without undue delay (Art. 33(2)); it does not notify the authority on the
controller’s behalf unless instructed.

## 3. Detect, declare and start the clock

1. **Record the moment of awareness.** The 72-hour clock starts when the controller (or a
   person acting for it) has a reasonable degree of certainty that a security incident has
   occurred that may lead to personal data being compromised. A suspicion that is still
   being checked can be enough to start the internal process; do not wait for a perfect
   diagnosis.
2. **Open an incident ticket** with a UTC timeline. Record who detected it, how, and what
   was known at that moment.
3. **Declare an incident lead** and a severity (section 4).
4. **Notify the controller and, if appointed, the DPO immediately** for any suspected
   personal data breach. Do not investigate silently.
5. **Preserve evidence before changing anything** (section 6).

Detection sources: application error alerts, audit-log anomalies, backup alerts, hosting or
provider notices, member reports, security researchers, dependency advisories, and staff
observation. A member report of seeing another member’s data is an immediate SEV1
candidate.

## 4. Severity and notification triage

Severity drives response speed, not the legal decision. The legal decision is made per
breach after the risk assessment in section 5.

| Level | Examples | First response | Personal-data decision |
| --- | --- | --- | --- |
| SEV1 | Confirmed or likely exposure of intentions, proof files, email addresses, admin data; admin takeover; production database lost; site serving malware | 15 minutes, all hands | Controller + DPO now; 72-hour clock assumed |
| SEV2 | Suspected access not yet confirmed; secret exposed but not used; widespread sign-in failure; backup missing > 26 h; misdirected bulk email | 1 hour | Controller same day; assess notification |
| SEV3 | Single abusive client; one route down; failed deploy with rollback; no personal-data indication | 4 hours | Internal note; reassess if data appears |
| SEV4 | Low-risk finding; dependency advisory with a workaround; no data access | Next working day | Patch per [`../security.md`](../security.md); no notification unless facts change |

Raise severity if the data includes vote intentions, proxy instructions or membership-proof
files, because these can reveal political opinions or society membership. A small number of
affected members does not automatically make a breach low risk.

## 5. Assess the risk to data subjects

Answer these questions in the ticket, with the evidence:

1. **What data?** Account name, email, society/member number, membership proof, vote
   intention, proxy instructions, backing, sessions, push endpoint, audit data, error
   reports. State whether special-category data is involved.
2. **How many?** Approximate number of members and records; whether the set is identifiable
   or only aggregate.
3. **Who could access it?** Another member, a society, a label, an employer, the public, a
   provider, an attacker. Was access confirmed or only possible?
4. **What is the likely consequence?** Distress, discrimination, retaliation, outing of
   political views or society membership, identity/financial fraud (proof files), loss of
   service, reputational harm.
5. **What safeguards limited it?** Encryption, hashed tokens, private storage, RLS, no raw
   IP, short retention, access already revoked, data deleted before access.

Then decide:

- **No notification** — unlikely to result in a risk to rights and freedoms. Record the
  reasoning and the facts; keep the internal register entry (Art. 33(5)).
- **Notify ANSPDCP only** — risk is more than unlikely but not high.
- **Notify ANSPDCP and affected members** — high risk (Art. 34). Examples: exposed
  special-category opinions, proof files with identity/financial data, admin takeover with
  confirmed data access, credentials that allow further access.
- **Notify members without authority notification** is unusual; document why.

If the assessment is uncertain, err towards notifying the authority and record the doubt.
Do not let a provider’s own assessment replace the controller’s decision.

## 6. Contain and preserve evidence

Follow [`../incident-response.md`](../incident-response.md). In addition:

1. **Snapshot before deleting.** Capture the host, database, relevant logs, request ids,
   backup filename/hash, and the state of the affected account. Do not destroy sessions,
   files or containers until the snapshot exists.
2. **Rotate exposed secrets** in the host vault: `BETTER_AUTH_SECRET`, `DATABASE_URL`,
   `LLM_API_KEY`, `ENGINE_API_TOKEN`, `EMAIL_WEBHOOK_SECRET`, VAPID keys, `ESIGN_API_KEY`,
   `ESIGN_WEBHOOK_SECRET`. Rotating `BETTER_AUTH_SECRET` signs out every admin.
3. **Revoke member sessions** if tokens may be exposed:
   `DELETE FROM member_session;` (members are signed out; no other data is lost).
4. **Limit access** to the incident ticket and evidence. Never paste secrets, tokens, proof
   files or intention data into the ticket; reference the vault/evidence location.
5. **Keep a chain of custody:** who collected what, when, from where, hash, storage
   location. Do not edit original logs; work on copies.
6. **Do not notify members or the press before the controller and counsel decide**, except
   where delay would increase harm and the controller authorises an interim warning.

## 7. Notify ANSPDCP within 72 hours

### 7.1 Deadline and content

If notification is required, notify the Romanian supervisory authority (ANSPDCP) **without
undue delay and, where feasible, within 72 hours of becoming aware** (Art. 33(1)). The
notification must include, to the extent known (Art. 33(3)):

- the nature of the breach, including the categories and approximate number of data
  subjects and records concerned;
- the name and contact details of the DPO or other contact point;
- the likely consequences of the breach;
- the measures taken or proposed to address the breach and mitigate its effects.

A phased notification is allowed: file what is known within 72 hours, state what is still
being investigated, and update the authority without undue delay. If notification is late,
give the reasons for the delay.

### 7.2 How to file

Use the ANSPDCP’s current published breach-notification channel and form. The authority’s
site is [www.dataprotection.ro](https://www.dataprotection.ro); the exact form, email
address or portal must be confirmed by the DPO/counsel before an incident, not improvised
during one. Record:

- date/time the form was submitted and the reference number;
- a copy of the submitted content;
- the name of the person who filed it;
- any follow-up request from ANSPDCP and the response.

Do not claim that a filing was made until the confirmation/reference is saved.

### 7.3 If Quorum decides not to notify

Record the decision in the breach register with the facts, the risk assessment, the
decision-maker and the date. The register is required by Art. 33(5) even when no
notification is made. Counsel/DPO should review the decision for SEV1/SEV2.

## 8. Tell processors and receive processor notices

- **Quorum as controller:** notify the relevant processor so it can contain the breach and
  provide information. The DPA breach clause (draft: 24-hour target) applies once signed;
  none is signed yet.
- **Processor notifies Quorum:** log the notice, ask for the Art. 33(3) facts, preserve the
  provider’s notice, and assess as above. A processor’s delay does not extend Quorum’s
  72-hour clock once Quorum is aware.
- **Provider is a controller for its own processing** (for example a browser push vendor):
  the provider may notify its own authority; Quorum still assesses its own processing.

## 9. Tell affected members (Art. 34)

If the breach is likely to result in a **high risk** to members’ rights and freedoms, tell
them without undue delay, in clear and plain language (Art. 34(2)). Include:

- what happened, in plain terms, without blame or speculation;
- the categories of data involved;
- the likely consequences;
- the measures taken or proposed to address the breach and reduce harm;
- the name/contact of the DPO or privacy contact;
- what the member should do, if anything (often nothing; after session exposure, that they
  were signed out);
- where to get more information and how to complain.

Channels, in order: in-app banner on `/members`, then email and push to affected members
only (if configured), then a public note. Do not name affected members, repeat
special-category details, or include other members’ data. If email is compromised, do not
use that channel until it is secured; use the in-app banner and public page.

### 9.1 Member notice template (RO)

> **Incident de confidențialitate — `<data>`**
>
> Bună ziua, `<nume>`,
>
> Pe `<data>` am descoperit că `<descriere simplă: ce s-a întâmplat>`. Datele afectate:
> `<categorii: de exemplu nume, societate, intenție de vot, fișier de dovadă, adresă de
> email>`. Numărul de persoane afectate: `<număr aproximativ>`.
>
> Ce am făcut deja: `<măsuri: acces blocat, sesiuni închise, secret rotit, fișier șters,
> provider notificat>`. Ce mai facem: `<măsuri în curs și termen>`.
>
> Ce poți face: `<pași; de exemplu „verifică dacă ești deconectat”, „schimbă orice parolă
> refolosită”, „scrie-ne dacă observi ceva neobișnuit” sau „nimic”>`.
>
> Îți recomandăm să nu distribui acest mesaj mai departe. Pentru întrebări:
> `<adresă monitorizată>`. Revenim cu o actualizare până la `<data>`.
>
> `<nume>`, Quorum

### 9.2 Member notice template (EN)

> **Data protection incident — `<date>`**
>
> Hello `<name>`,
>
> On `<date>` we discovered that `<plain description>`. Data involved: `<categories: name,
> society, vote intention, proof file, email address>`. Approximate number of people
> affected: `<number>`.
>
> What we have done: `<containment, sessions revoked, secret rotated, file deleted,
> provider notified>`. What we are still doing: `<actions and date>`.
>
> What you can do: `<steps, e.g. “check that you are signed out”, “change any reused
> password”, “contact us if you notice anything unusual”, or “nothing”>`.
>
> Please do not forward this message. Questions: `<monitored address>`. We will update you
> by `<date>`.
>
> `<name>`, Quorum

Counsel must approve the final wording before it is sent. Do not promise that no further
data will be affected if the investigation is incomplete.

### 9.3 When member notice can be delayed or omitted

Art. 34(3) allows omission if the data was encrypted or otherwise made unintelligible, or
if individual notice would involve disproportionate effort (then a public communication is
required), or if it would be required by law. A delay requested by law enforcement must be
documented. Counsel decides; record the reason.

## 10. Evidence file

Keep one evidence folder per incident, access-restricted:

- incident ticket and full UTC timeline (detection, declaration, containment, decision,
  notification, updates);
- severity and risk assessment, including the decision not to notify;
- host/database snapshots and hashes; relevant logs; request ids; backup filename/hash;
- list of affected accounts/records, minimised (do not copy more than needed);
- secret-rotation record and session-revocation evidence;
- provider notices and correspondence;
- ANSPDCP filing, reference and updates;
- member notice, channel, audience count and date;
- remediation actions, owners and dates;
- post-incident review and follow-up tickets.

Retention of the incident file: `[to be set by counsel — keep at least until the limitation
period for legal claims ends; do not delete while an investigation, complaint or claim is
open]`.

## 11. After the incident

1. Blameless review within 5 working days: what happened, what detected it, what slowed the
   response, what worked.
2. Update [`../incident-response.md`](../incident-response.md),
   [`../security.md`](../security.md) and this procedure if the process failed.
3. Add a regression test for the technical cause where possible.
4. Update the ROPA and the breach register.
5. If the breach involved a provider, review whether the DPA/transfer assessment is still
   adequate; a provider that cannot meet the breach clause is not ready for real data.

## 12. Open items for counsel / DPO

1. Appoint a DPO or record the decision that none is required; publish the contact.
2. Confirm the ANSPDCP filing channel, form and reference process before an incident.
3. Approve the risk thresholds for “risk” and “high risk” and the examples in section 5.
4. Confirm who may decide not to notify, and who reviews that decision.
5. Approve the Romanian and English member notices and the public-page wording.
6. Confirm the 24-hour processor-notification target in the DPA template and what to do if
   a provider refuses it.
7. Set the incident-file retention period and the breach-register format.
8. Decide how members are told when email is unavailable or compromised.
9. Confirm the legal-privilege position for the incident file and counsel instructions.
10. Run a tabletop exercise and record the result.
