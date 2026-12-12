# Membership proof options (EDI-38)

Research date: 2026-12-12. Public sources only. This note compares ways to prove
that a Quorum member belongs to UPFR, UCMR-ADA or CREDIDAM, and recommends a primary
path plus a fallback for each. It is written to fit the existing upload → admin queue
flow (`src/app/members/membership-proof.tsx`, `src/server/membership-proof.ts`).

## What is already public

All three societies publish a member list. That changes the design space: a name can
sometimes be checked without asking the member for a document, but a public list is
not proof of identity and may be stale.

| Society | Public list | Format / size | Fields visible | Freshness |
| --- | --- | --- | --- | --- |
| UPFR | https://upfr.ro/ro/wp-content/uploads/2023/07/Lista-Membrilor-UPFR.xlsx (linked from https://upfr.ro/membrii-upfr/) | XLSX, 2 sheets | `NUME SOCIETATE`, `CUI SOCIETATE`, `NUME ADMINISTRATOR`, `NR. CRT.`, `DATA LA CARE AU DEPUS REPERTORIUL` | File path is **2023/07**; the page still links it on 2026-12-12. Treat as stale for members joined after mid-2023. |
| UCMR-ADA | https://ucmr-ada.ro/wp-content/uploads/2026/10/Lista-membri-UCMR-ADA-la-01.10.2026.pdf (linked from https://ucmr-ada.ro/membri/lista-membrilor-ucmr-ada-2/) | PDF, 180 pages | `Nr. Crt`, `Anul la care a devenit membru`, `Nume / Denumire`, `Calitate` | Updated **01.10.2026**. No member number. |
| CREDIDAM | http://credidam.ro/wp/wp-content/uploads/2026/08/Membri-Activi-1.pdf (linked from https://credidam.ro/wp/activi/) | PDF, 401 pages | `NrCRD`, `Nume`, `Prenume`, `Pseudonim/Nume de scena`, `Data la care a devenit membru`, revocation/restoration request dates | File path **2026/08**. Includes revocation history, so active status can be inferred but not confirmed from the list alone. |

What is **not** public: a membership-verification API, a public member-number lookup,
or a machine-readable status endpoint. The member portals (`my.upfr.ro`,
`utilizatori.credidam.ro`, UCMR-ADA's online platform) are for declarations and
repertoire, not for third-party membership proof. No public API documentation was
found. Any API integration would be a private agreement, not a public feature.

## Options compared

Cost is a qualitative build + operations rating, not a supplier quote. Time is the
member-facing turnaround under normal staffing. Staff time is an operational
estimate for one case and should be measured in the pilot.

| Option | Cost | Time | Privacy | Failure modes | Accessibility |
| --- | --- | --- | --- | --- | --- |
| **A. Upload statement/letter (PDF)** — the existing primary path | Low build (already built); medium ops (manual review) | Minutes to upload; review same day–3 days | High sensitivity: a society letter may contain CNP, address, IBAN, repertoire. Must be admin-only, no-store, retention-limited. | Blurry scan; wrong person; altered PDF; expired letter; member-number theft; replay of the same letter by another account; oversized file; malware (already scanned). | Works with scanner or phone photo; PDF is familiar; users without a scanner need help. FileInput is labelled; errors need plain language. |
| **B. Upload member card photo (JPEG/PNG)** | Same as A | Minutes | Card usually shows name, member number, photo, maybe CNP. Higher visual-PII risk than a letter. | Glare/blur; card expired; borrowed card; photo of another person's card; edited image; member-number theft. | Easiest for phone users; no scanner. Hard for people without a smartphone camera. |
| **C. Society e-mail confirmation** | Low build (mailto + template); medium ops (waiting on society) | 1–10 business days, outside Quorum's control | Minimal data transfer if the society replies only "yes/no + member number"; but e-mail is not encrypted end-to-end and staff inboxes are a risk. | Society does not reply; wrong inbox; spoofed sender; no standard format; staff turnover; member's data sent to a shared inbox. | Good for people who already use e-mail; no upload. Bad for people without e-mail or with low literacy. |
| **D. Society API** | High build + maintenance + DPA/security review; per-society integration | Seconds if real-time; 1–5 days if batch | Best data minimisation if the API returns only a boolean + member number. Requires a written agreement, credentials management and audit. | No public API exists; credentials leak; stale data; rate limits; society changes schema; revocation lag; no test environment. | Invisible to the member (best), but only if the society cooperates. Not available today. |
| **E. ROeID** | Free to the citizen; integration cost high/uncertain for a private association | Instant if the member already has ROeID | Strong identity assurance, minimal document collection. But it proves **identity**, not membership; Quorum would still need a membership source. | Not a membership registry; public description limits it to **government digital platforms**; coverage/digital divide; no public integration offer for private associations; would still need a society check. | Requires a smartphone and a chip ID card; poor for older members or people without a card reader/phone. Not a sole path. |
| **F. Manual admin callback** | Low build; high ops (phone time) | Same day–2 days | Phone number + voice; no document retention. Risk of social engineering and of staff writing notes with extra data. | Impersonation; no recording; staff availability; language/accent; member cannot take calls; no audit trail unless logged. | Good for non-digital members; bad for hearing impairment, phone anxiety, or people abroad. Always offer e-mail as an alternative. |
| **G. Public-list name match only** | Very low build | Instant | The list is already public, but matching in-app can confirm membership to anyone who knows a name. Do not reveal "found" to an unauthenticated user. | Homonyms; name changes; stale list; pseudonyms; member-number theft; company vs individual mismatch; a person can claim a famous name. | Excellent (no upload), but too weak alone. Use as a **pre-check**, never as the only proof. |

### ROeID note

ROeID describes itself as the digital identity for public administration:

> "Cu ROeID, ai un singur set de credențiale pentru toate platformele digitale
> guvernamentale"
> — https://www.roeid.ro/ (homepage, accessed 2026-12-12)

and says citizens can activate it free:

> "Poți activa facil și gratuit identitatea digitală descarcând aplicația"
> — same page

Those two public statements are enough to rule ROeID out as a **primary** membership
proof for a private collecting society: it is an identity provider for government
platforms, not a membership registry. Treat "ROeID integration possible" as
**unconfirmed** until the society or a public integration programme says otherwise.

## Member-number theft and related risks

A member number is an identifier, not a secret. It can be printed on a card, shared
in a group chat, or guessed if sequential. Do not verify by member number alone.

Concrete controls, using what the code already has:

1. Treat the member number as a **claim**, not proof. The admin compares it with the
   uploaded document and, where possible, the public list.
2. **Bind the document to a name.** The upload copy already says the name and society
   must be visible. Add "numele de pe document trebuie să fie al tău".
3. **Detect duplicates.** `membership_proof.sha256` already exists: flag the same file
   hash uploaded by two different members, and the same member number used by two
   accounts, for admin review.
4. **Rate-limit and audit.** Every upload/decision is already audited. Add a counter
   for repeated rejected uploads and surface it in the queue.
5. **Do not display full member numbers publicly.** Keep them in the member's own
   account and the admin queue only.
6. **Company path for UPFR.** Match the company name + CUI against the public XLSX,
   and require the uploader to show they are the administrator/legal representative.
   Do not expose the administrator's name from the public list in the UI.
7. **Never let a public-list match flip a status by itself.** It can only produce an
   admin suggestion, same as the existing `precheckProof()` extension point.

Other failure modes to design for: a member who changed their name (married name,
stage name), a company that changed its name/CUI, a member whose list entry is stale,
and a document that is genuine but expired. The rejection reason must say which one
it is, so the member knows what to send next.

## Recommendation per society

### UPFR — upload + company/CUI cross-check; e-mail/callback fallback

- **Primary:** upload a UPFR statement/letter (PDF) or member card (JPEG/PNG). Review
  against the public XLSX by **company name + CUI** and, if needed, the administrator
  name. The document is decisive because the public list is from 2023.
- **Fallback:** e-mail `office@upfr.ro` / `secretariat@upfr.ro` (the addresses in the
  AG convocation), then a callback to `021.222.20.45/46` if the member prefers.
- **Why not list-only:** the list is stale and contains no member number; a company
  name can be similar to another company's.
- **Extra check:** because UPFR members are companies, ask for the administrator's
  authority only if the upload does not show it. Do not collect the administrator's
  personal data unless needed.

### UCMR-ADA — upload + current list match; e-mail/callback fallback

- **Primary:** upload an UCMR-ADA statement/letter or member card. Cross-check name,
  join year and quality against the 01.10.2026 public list.
- **Fallback:** e-mail `ada@ucmr-ada.ro`, phone `021/316.79.60`, `021/316.79.61`,
  `021/316.79.76` (published on https://ucmr-ada.ro/contact/).
- **Why this order:** the list is current and has enough fields to catch a wrong
  name/year, but it has no member number, so the document remains the proof.
- **Proxy interaction:** UCMR-ADA requires a notarised proxy 2 days before the
  assembly. Membership verification should be completed well before that; show the
  proxy deadline separately.

### CREDIDAM — upload + active-status check; e-mail/callback fallback

- **Primary:** upload a CREDIDAM statement/letter or member card. Cross-check name,
  pseudonym and join date against the 2026-08 public list, and check that the list
  does not show a revocation request that has not been restored.
- **Fallback:** e-mail `office@credidam.ro`, phone `021.307.92.00` (published in the
  2026 convocations).
- **Why this order:** CREDIDAM's list is current and rich, but a revocation date is
  not the same as a current status; the document or the society must confirm.
- **Proxy interaction:** the authenticated proxy must be registered 25 days before
  the assembly. Surface that deadline in the verification screen for CREDIDAM, or the
  member may verify in time but miss the proxy deadline.

## Draft verification flow

The flow keeps the existing status machine:
`claimed → pending → verified | rejected → pending` and the existing admin queue.
The additions are (1) a visible "what counts as proof" explanation, (2) a
society-contact fallback, and (3) duplicate/member-number warnings for admins.

### Member-facing states and copy (Romanian)

**1. Add the society (existing join screen)**

> Alege societățile din care faci parte. Poți adăuga și numărul de membru, dacă îl
> știi. Numărul singur nu dovedește apartenența; îl folosim ca să verificăm mai
> repede.

Field label (existing):

> `{SOCIETATE} · număr de membru`

Helper:

> Îl găsești pe cardul de membru sau pe ultima adeverință. Dacă nu îl ai, poți
> continua și fără el.

**2. Membership card — status "Declarat"**

> Ai declarat că faci parte din {SOCIETATE}, dar încă nu am verificat asta.

Primary action:

> Încarcă dovada de membru

Secondary action:

> Nu ai un document? Cere o adeverință

**3. Upload**

Label:

> Încarcă dovada de membru

Description (keep the existing text, add the name rule):

> Un extras sau o adeverință de la societate (PDF), ori o fotografie clară a cardului
> de membru (JPEG sau PNG). Trebuie să se vadă numele tău și societatea. Maximum 5 MB.

Privacy note (extend the existing one):

> Acoperă datele care nu țin de apartenență (de exemplu IBAN-ul, CNP-ul sau adresa).
> Fișierul este văzut doar de echipa Quorum, nu este public și se șterge la 30 de zile
> după verificare.

Button:

> Trimite dovada

**4. Pending**

> Am primit dovada pentru {SOCIETATE}. Echipa Quorum o verifică. Până atunci o poți
> înlocui cu alt fișier.

**5. Rejected**

> Dovada nu a fost acceptată

Reason (from the admin, e.g.):

> Numele nu se vede în fotografie. Încarcă o poză mai clară sau o adeverință de la
> societate.

Action:

> Încarcă un fișier nou

**6. Verified**

> Apartenența la {SOCIETATE} este verificată din {DATA}.

**7. Fallback — "Cere o adeverință"**

> Nu ai un document la îndemână? Societatea îți poate confirma apartenența.

Three options, in this order:

1. **E-mail** — pre-filled `mailto:` with subject
   `Cerere de adeverință de membru — {NUME}` and body:
   > Bună ziua, sunt {NUME} și vă rog să îmi confirmați calitatea de membru
   > {SOCIETATE}, cu numărul de membru {NUMĂR}, pentru verificarea în platforma
   > Quorum. Vă mulțumesc.
2. **Telefon** — show the published number and hours:
   - UPFR: `021.222.20.45/46`
   - UCMR-ADA: `021/316.79.60`, `021/316.79.61`, `021/316.79.76`
   - CREDIDAM: `021.307.92.00`
   Copy: "Sună societatea și cere confirmarea. Notează numele persoanei care ți-a
   răspuns; îl poți adăuga în câmpul de mai jos."
3. **Poștă / la sediu** — link to the society contact page. Copy: "Poți trimite
   documentul prin poștă sau îl poți ridica de la sediu."

After the member uses a fallback, the status stays `claimed` until an admin records
the confirmation. Do not auto-verify on a mailto click.

**8. Admin queue**

Title:

> Dovezi de membru în așteptare

Each row shows: member name, society, member number, upload time, file link, and an
advisory suggestion (if `precheckProof()` is later wired):

> Sugestie automată (informativă). Nu schimbă statusul.

Actions:

> Aprobă

> Respinge

Rejection dialog:

> Motivul respingerii (minimum 10 caractere)

Example reasons:

> Numărul de membru nu se vede. Încarcă un extras în care apare numărul tău.

> Numele de pe document nu corespunde numelui din cont. Încarcă un document pe
> numele tău sau actualizează numele din cont.

Admin-side duplicate warning (new, no schema change needed for the first version):

> Același fișier a fost încărcat și de {ALT_MEMBRU}. Verifică înainte de aprobare.

### Status and retention rules (unchanged)

- `verified` is final; no new upload and no second decision.
- Changing the member number drops a verified membership back to `claimed`.
- Retention is 30 days after verification (`PROOF_RETENTION_DAYS`), then the file is
  deleted and `verified_at` is kept.
- Every upload, view, approve/reject and deletion is audited; audit rows never carry
  file contents.

## Rollout and measurement

1. Ship the copy and the fallback screen first; it needs no new dependency.
2. Add duplicate-hash / duplicate-member-number warnings to the admin queue.
3. Pilot with 20–30 members per society, including at least five who need the
   fallback. Measure: upload success rate, rejection reasons, time to decision,
   fallback usage, and proxy-deadline misses.
4. Only then evaluate a society API. Do not build one before a written agreement and
   a data-protection review.
5. Keep ROeID out of the critical path. If it is ever offered, it is an additional
   identity check, not a replacement for the society's membership confirmation.

## Sources

- UPFR member list: https://upfr.ro/ro/wp-content/uploads/2023/07/Lista-Membrilor-UPFR.xlsx
- UPFR members page: https://upfr.ro/membrii-upfr/
- UCMR-ADA member list (01.10.2026): https://ucmr-ada.ro/wp-content/uploads/2026/10/Lista-membri-UCMR-ADA-la-01.10.2026.pdf
- UCMR-ADA contact: https://ucmr-ada.ro/contact/
- CREDIDAM active members (2026/08): http://credidam.ro/wp/wp-content/uploads/2026/08/Membri-Activi-1.pdf
- CREDIDAM members page: https://credidam.ro/wp/activi/
- ROeID: https://www.roeid.ro/
- Existing implementation: `src/server/membership-proof.ts`,
  `src/server/member-membership-proof-api.ts`, `src/app/members/membership-proof.tsx`,
  `src/server/membership-proof.test.ts`
