# CREDIDAM — statute record (EDI-34)

Status: **confirmed against the current public statute** — no statutory cap on the
number of members a proxy holder may represent.
Research date: 2026-12-12. Public sources only.

## Source and version

| Field | Value |
| --- | --- |
| Society | Centrul Român pentru Administrarea Drepturilor Artiștilor Interpreți (CREDIDAM) |
| Document | `STATUTUL CENTRULUI ROMÂN PENTRU ADMINISTRAREA DREPTURILOR ARTIŞTILOR INTERPREŢI (CREDIDAM)` |
| Version | Nr. reg. **8123/13.02.2019**, authenticated ("S-a cerut autentificarea prezentului înscris"), 29 pages |
| Statute URL | http://credidam.ro/wp/wp-content/uploads/2019/03/STATUT-2019.02.13.pdf |
| Statute page | https://credidam.ro/wp/statut-aprobat-de-orda-si-aviz/ |
| 2026 annual AG page | https://credidam.ro/wp/adunarea-generala-anuala/ (published 27 March 2026) |
| 2026 extraordinary AG page | https://credidam.ro/wp/aga-2026/ (published 18 December 2025) |
| 2026 annual convocation | http://credidam.ro/wp/wp-content/uploads/2026/03/CONVOCATOR-1.pdf — Nr. reg. 15867/26.03.2026 |
| 2026 extraordinary convocation | http://credidam.ro/wp/wp-content/uploads/2025/12/CONVOCATOR.pdf — Nr. reg. 56952/11.12.2025 |
| 2025 annual convocation | http://credidam.ro/wp/wp-content/uploads/2025/03/CONVOCATOR-AGA-2025.pdf — Nr. reg. 13805/27.03.2025 |

Method: the statute PDF has no text layer (scanned pages). All 29 pages were
rendered and OCR'd with Tesseract 5.5.4 (`ron`); pages 12–13 were then opened as
images and read. Page numbers are PDF page numbers, which match the printed page
numbers. The three convocations are 1-page scans and were OCR'd the same way. Where
the scan makes the Romanian cedilla/comma glyph ambiguous, the modern ș/ț form is
used; the wording is unchanged.

Version caveat: the public statute is the **2019 authenticated text**. The
extraordinary assembly of 19 January 2026 approved Hotărârea nr. 103 (statute
amendment, annexing the member list), and the 2026 annual assembly proposes
Hotărârea nr. 104 (completing the association's name). No consolidated post-2025
statute is linked from the statute page checked on 2026-12-12. However, the 2025 and
2026 convocations cite and repeat the same art. 12 pct. I alin. (7) proxy rule
(25 days, authenticated form), so the rule below is operative. Flag the version when
quoting in-product.

## Public assembly calendar

Public pages, **not confirmed in writing**. As of 2026-12-12 the most recent
convocations are:

- annual assembly **27 April 2026** (second convocation 28 April 2026),
  https://credidam.ro/wp/adunarea-generala-anuala/;
- extraordinary assembly **19 January 2026** (second convocation 20 January 2026),
  https://credidam.ro/wp/aga-2026/.

Both dates have passed. No later (2027) convocation is published on either page on
2026-12-12, so there is no upcoming general assembly date to show.

## Agenda proposals

- The Board (`consiliul director`) convenes the assembly and issues the convocation;
  no separate member agenda-setting clause was found:
  "Convocarea şedinţelor se face de către consiliul director, cu 30 de zile înainte
  de data fixată" (art. 12 pct. I alin. (4), p. 12).
- No clause was found giving an individual member the right to add an item to the
  agenda or to demand an extraordinary assembly. The statute instead gives a
  **document-consultation right**: any member may consult the board pack, on written
  request approved by the executive director, in the 30 days before the assembly
  (art. 12 pct. I alin. (12), p. 13).
- Candidates for the Board and committees must file written, reasoned applications
  at least 45 days before an election assembly (art. 12 pct. I alin. (5), p. 12).
  That is a candidacy deadline, not an agenda-proposal right.

Product consequence: for CREDIDAM, Quorum should present member proposals as input
to the Board and should emphasise the 30-day document-consultation window, not an
agenda-add right.

## Proxies

Confirmed rule: **no maximum number of members per holder is stated in the statute**.

- Holder eligibility: "o altă persoană sau entitate" — any other person or entity,
  provided the designation does not create a conflict of interest
  (art. 12 pct. I alin. (7), p. 12).
- Maximum: **none stated**. The seed keeps `maxMembersPerHolder: null` but changes
  the status to confirmed and records `hasMemberCap: false`. The UI must say
  "statutul nu prevede un număr maxim", not "se confirmă".
- Form: the proxy must be concluded **in authenticated form** ("în formă autentică")
  and **registered at the CREDIDAM office** (art. 12 pct. I alin. (7), p. 12;
  repeated in both 2026 convocations). In practice this means a notarised proxy.
- Deadline: **at least 25 days before the assembly** ("cu cel puţin 25 de zile
  înainte de data la care va avea loc adunarea generală"). For the 2026 annual
  assembly (27/28 April) that is **2 April 2026**; for the extraordinary assembly
  (19/20 January 2026) it was **25 December 2025**.
- Validity: one assembly only, and it cannot be given before the announcement of the
  assembly is published (art. 12 pct. I alin. (7), p. 13).
- Special case: artists who performed in a collective performance may appoint a
  written group representative; without proof, that representative cannot vote for
  them (art. 12 pct. I alin. (8), p. 13).

Practical effect: Quorum's prepared form cannot be the legal proxy. The member must
authenticate it and register it at CREDIDAM 25 days ahead. The product should show
the computed deadline prominently and warn that the deadline is earlier than the
assembly.

## Proxy form and signature acceptance

| Aspect | What the public text says | Quote | Page / section |
| --- | --- | --- | --- |
| Handwritten signature | Not specified in the statute — confirm with CREDIDAM. The statute requires an **authenticated form** ("formă autentică"). In Romanian notarial practice that means the signature is given before a notary, but the statute does not use the word "olografă". Treat "handwritten before a notary" as an inference, not a quoted rule. | "Împuternicirea trebuie încheiată în formă autentică și înregistrată la sediul CREDIDAM, cu cel puţin 25 de zile înainte de data la care va avea loc adunarea generală." | p. 12, art. 12 pct. I alin. (7) |
| Qualified electronic signature | Not specified in the statute — confirm with CREDIDAM. The text requires an authenticated instrument registered at the office; it contains no qualified-electronic-signature clause. | — (no clause) | — |
| Delivery | Registered at the CREDIDAM office, at least 25 days before the assembly. No e-mail or post route is stated in the statute or in the 2026 convocation. | "Împuternicirea trebuie încheiată în formă autentică și înregistrată la sediul CREDIDAM, cu cel puţin 25 de zile înainte de data la care va avea loc adunarea generală." | p. 12, art. 12 pct. I alin. (7) |
| Registration / approval | Registration at the office within the 25-day deadline is the stated step. No separate approval by the Board is stated. The proxy is valid for one assembly and cannot predate the published announcement. | "Împuternicirea este valabilă pentru o singură adunare generală și nu poate fi dată înainte de data publicării anunțului privind adunarea generală." | p. 13, art. 12 pct. I alin. (7) |

Result: **authenticated form, registered at the office 25 days before.** The public
text does not say "handwritten signature" or "qualified electronic signature"; both
are therefore "not specified in the statute — confirm with CREDIDAM". Document
version: statute Nr. reg. 8123/13.02.2019; 2026 convocation Nr. reg.
15867/26.03.2026.

## Remote participation

- The statute provides for an in-person assembly. No video-conference or online
  attendance clause was found.
- Decisions may also be voted **on paper ballots signed by the rights holder**
  ("Hotărârile adunării generale se pot vota și pe buletine de vot, semnate de
  titularul de drepturi") (art. 12 pct. I alin. (9), p. 13). This is a voting method,
  not remote attendance.
- The 2026 convocations require access at the venue "în baza legitimației de membru
  şi a delegaţiei"; no remote accreditation option is offered.

## Quorum and majorities

- Convocation: **30 days** before the fixed date, by public announcement on the
  association's website and any other mass medium, including electronic
  (art. 12 pct. I alin. (4), p. 12).
- First convocation: the assembly is validly constituted and adopts decisions by
  simple majority, i.e. **50%+1 of the association's members**, by open vote
  (art. 12 pct. I alin. (5), p. 12).
- No quorum: the Board convenes a second assembly **within at most 15 days** of the
  first convocation (art. 12 pct. I alin. (10), p. 13).
- Second convocation: valid with **50%+1 of the members who expressed a vote**
  (art. 12 pct. I alin. (11), p. 13).
- Dissolution or change of the association's purpose: at least **2/3 of all members**
  (art. 12 pct. I alin. (9), p. 13).
- Supporting documents: the board pack is available at the CREDIDAM office, on
  written request, in the **30 days before** the assembly; it is not published as a
  public web pack (art. 12 pct. I alin. (12), p. 13).

## Quotes

| Quote (exact printed text) | Page | Section |
| --- | --- | --- |
| "Fiecare membru al organismului de gestiune colectivă are dreptul de a desemna, printr-o împuternicire, o altă persoană sau entitate, pentru a participa și vota în numele său, în cadrul adunării generale, cu condiția ca această desemnare să nu conducă la un conflict de interese." | 12 | art. 12 pct. I alin. (7) |
| "Împuternicirea trebuie încheiată în formă autentică și înregistrată la sediul CREDIDAM, cu cel puţin 25 de zile înainte de data la care va avea loc adunarea generală." | 12 | art. 12 pct. I alin. (7) |
| "Împuternicirea este valabilă pentru o singură adunare generală și nu poate fi dată înainte de data publicării anunțului privind adunarea generală." | 13 | art. 12 pct. I alin. (7) |
| "Convocarea şedinţelor se face de către consiliul director, cu 30 de zile înainte de data fixată şi se comunică prin anunţ public pe pagina web a asociaţiei, precum și prin orice alt mijloc de comunicare în masă, inclusiv electronic." | 12 | art. 12 pct. I alin. (4) |
| "Adunarea generală este statutar constituită şi ia hotărâri valabile cu majoritate simplă, respectiv cu votul deschis a jumătate plus unu (50%+1) din numărul membrilor asociaţiei." | 12 | art. 12 pct. I alin. (5) |
| "Dacă după prima convocare nu se întruneşte cvorumul, consiliul director va proceda la o a doua convocare a adunării generale, care va avea loc în cel mult 15 zile de la data primei convocări." | 13 | art. 12 pct. I alin. (10) |
| "La a doua convocare, adunarea generală îşi desfăşoară activitatea în mod statutar şi ia hotărâri valabile cu majoritatea simplă (50%+1) din numărul membrilor care și-au exprimat votul." | 13 | art. 12 pct. I alin. (11) |
| "Hotărârile adunării generale cu privire la dizolvarea asociaţiei sau transformarea scopului social, se pot lua cu cel puţin 2/3 din numărul total al asociaţilor. Hotărârile adunării generale se pot vota și pe buletine de vot, semnate de titularul de drepturi." | 13 | art. 12 pct. I alin. (9) |
| "Orice membru poate consulta, pe baza cererii scrise, aprobată de directorul executiv, cu limitarea accesului la datele personale ale angajaţilor CREDIDAM și cu respectarea prevederilor legale privind protecția datelor cu caracter personal, inclusiv în format electronic, la sediul CREDIDAM, într-un interval de 30 de zile înainte de adunarea generală următoarele documente:" | 13 | art. 12 pct. I alin. (12) |
| "Împuternicirea trebuie încheiată în formă autentică și înregistrată la sediul Asociaţiei CREDIDAM, cu cel puțin 25 de zile înainte de data la care va avea loc Adunarea Generală Anuală, respectiv 27/28 aprilie 2026." | web/1 | Convocator AG 2026 |

## To confirm (not blocking the seed change)

- Whether the 2025 statute amendment (Hotărârea nr. 103) changed art. 12 pct. I
  alin. (7). The 2026 convocation repeats the same 25-day/authenticated-form rule, so
  the operational answer is unchanged; a consolidated text is still needed for a
  verbatim in-product citation.
- Whether CREDIDAM applies an internal cap on proxies per holder in practice. No
  public rule states one; confirm with the secretariat if the product needs a hard
  validation rather than a warning.
- The exact authentication requirement: the statute says "formă autentică", which in
  Romanian practice means notarial authentication, but the public text does not spell
  out "notar public" as UCMR-ADA does.

## Seed mapping

`src/server/seed.ts` → `credidam.proxyRules`:

- `maxMembersPerHolder: null`
- `hasMemberCap: false`
- `status: "confirmed"`
- holder: any other person or entity, no conflict of interest
- authenticated proxy registered at the office, 25 days before
- source: statute p. 12 (art. 12 pct. I alin. (7))
