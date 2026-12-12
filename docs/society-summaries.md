# Society summaries (UCMR-ADA and CREDIDAM)

Issue: **EDI-54 — Publish reviewed summaries for all three societies.**

This document records the public sources behind the demo agenda items for
UCMR-ADA and CREDIDAM, the exact quotes used, and what is sourced versus what is
demonstrative.

> **Demonstrative content.** There is no official 2026 convocation from UCMR-ADA
> or CREDIDAM in this repository. The two assemblies added here are labelled
> `is_sample = true`, their titles and places say „demonstrativ”, and every item
> ends with „nu este o convocare oficială”. The item topics and dates are a
> sample agenda derived from public statute sections; the quoted text is copied
> from the public PDFs and verified against the indexed page. Nothing here was
> reviewed by a lawyer, by UCMR-ADA or by CREDIDAM.

## Sources

| Society | Document | Version / date | Public URL | sha256 | Pages |
| --- | --- | --- | --- | --- | --- |
| UCMR-ADA | Statutul UCMR-ADA (consolidat) | 19.09.2025, file published under `2026/01` | https://ucmr-ada.ro/wp-content/uploads/2026/01/STATUT-UCMR-ADA-19.09.2025.pdf | `cb3a334813c5b18a1170725742fdb6913374131791e754f78443d4377392afcb` | 58 |
| CREDIDAM | Statutul CREDIDAM | 13.02.2019 (reg. 8123/13.02.2019) | https://credidam.ro/wp/wp-content/uploads/2019/03/STATUT-2019.02.13.pdf | `642e29e28a0a1eebdbd9c397af9cf2685a3ab08657b0b38fb5fcaf69ac9f4a65` | 29 |
| UPFR (existing demo) | Politica Generală de Repartiție 2026 | 02.05.2026 | https://upfr.ro/ro/wp-content/uploads/2026/05/Politica-Generala-de-Repartitie-UPFR-2026-05.02.2026.pdf | `e3f9b27eea93ba820de794bab36883ddbcefe41bd3a1567f5ff66fa761c4be39` | 19 |

The two new PDFs are committed under `data/documents/`. Both had to be OCR'd:

- **UCMR-ADA** has an embedded text layer, but it is corrupted around Romanian
  diacritics (for example `5` for `ș` and `S` for `ă`). The page text used for
  indexing is Tesseract OCR (`ron`, 300 dpi) of the rendered pages.
- **CREDIDAM** is a scan with no text layer. The page text is Tesseract OCR
  (`ron`, 300 dpi).

Page numbers are preserved, so `#page=N` links open the original PDF page.
Committed page text: `data/documents/ucmr-statut-2025.pages.json` and
`data/documents/credidam-statut-2019.pages.json`.

The quotes below use standard Romanian diacritics. The citation verifier
normalises diacritics, so an OCR page that drops a diacritic still matches the
printed word. OCR errors that change letters (for example a missing `s`) were
not quoted.

## What is sourced and what is demonstrative

- **Sourced:** document title, URL, version date, sha256, page numbers, section
  numbers, and every quoted sentence. Quotes were checked verbatim against the
  indexed page text with the same normalisation used by `/admin/review`
  (case, whitespace, quotation marks, dashes and diacritics are normalised).
- **Demonstrative:** the decision to put a topic on a sample agenda, the
  assembly title/place/dates, the plain-Romanian summaries and the impact
  paragraphs. The assembly dates are calculated 90 days from seed time, like the
  existing EDI-27 UPFR sample.
- **Not claimed:** that UCMR-ADA or CREDIDAM called a 2026 assembly, that any
  society or lawyer reviewed these summaries, or that the sample agenda is the
  official convocation.

## UCMR-ADA

Sample assembly: `ucmr-ada-aga-2026` — „Adunarea Generală a Membrilor UCMR-ADA
(demonstrativă)”, place „Loc demonstrativ (București) · de confirmat din
convocatorul oficial”.

| Item | Section | Page | Quote used |
| --- | --- | --- | --- |
| `ucmr-distribution-rules` — Regulile de repartizare se aprobă prin vot în Adunarea Generală | Art. 6.3.2 alin. (2) | 17 | „Metodele de repartizare a remunerațiilor se stabilesc în cadrul Adunării Generale” |
| same item | Art. 7.2.3 lit. d) | 22 | „să elaboreze Regulile de Repartiție ce urmează a fi supuse votului Adunării Generale” |
| `ucmr-quarterly-distribution` — Repartizarea remunerațiilor se face trimestrial | Art. 6.3.6 | 18 | „Repartizarea remunerațiilor se face de regulă trimestrial” |
| `ucmr-proxy-rules` — Un membru poate împuternici un singur alt membru, prin procură notarială | Art. 7.1.11 alin. (2) | 22 | „Un membru al UCMR-ADA poate împuternici un singur alt membru al UCMR-ADA să îl reprezinte și să voteze în numele său în cadrul Adunării Generale” |
| same item | Art. 7.1.11 alin. (3) lit. c) | 22 | „împuternicirea este acordată prin procură autentificată de un notar public” and „cu cel puțin 2 zile înainte de data Adunării Generale” |

The statute also states that the General Assembly is held annually, normally in
the first half of the calendar year (art. 7.1.5). That is why a general-assembly
agenda is a plausible use of this document; it is not evidence of a 2026
convocation.

## CREDIDAM

Sample assembly: `credidam-aga-2026` — „Adunarea Generală a Membrilor CREDIDAM
(demonstrativă)”, place „Loc demonstrativ (București) · de confirmat din
convocatorul oficial”.

| Item | Section | Page | Quote used |
| --- | --- | --- | --- |
| `credidam-distribution-policy` — Politica de repartizare a sumelor se aprobă de adunarea generală | Art. 12 alin. (13) lit. m) | 14 | „politica generală de repartizare a sumelor datorate titularilor de drepturi” |
| same item | Art. 12 alin. (13) lit. n) | 14 | „aprobă anual utilizarea sumelor nerepartizate sau nerevendicate” |
| `credidam-proxy-one-assembly` — Împuternicirea pentru adunarea generală este valabilă o singură dată | Art. 12 alin. (6) | 12 | „Fiecare titular de drepturi care a acordat un mandat asociaţiei are dreptul la un vot în cadrul adunării generale.” |
| same item | Art. 12 alin. (7) | 13 | „Împuternicirea este valabilă pentru o singură adunare generală şi nu poate fi dată înainte de data publicării anunțului privind adunarea generală.” |
| `credidam-member-documents` — Membrii pot cere detalii despre sumele repartizate după 30 de zile | Art. 9 alin. (1) lit. i) | 9 | „dar nu mai devreme de 30 de zile de la finalizarea repartiției, detalii şi documente privind sumele care i-au fost repartizate în ultimele 12 luni” |

The statute also states that the general assembly normally meets annually and
that convening is announced 30 days in advance (art. 12 alin. (3)–(4)). Again,
that supports the topic, not an official 2026 convocation.

## UPFR (existing demo, unchanged)

The UPFR sample assembly `upfr-aga-2026` and its three approved items were
already published by EDI-27. EDI-54 does not change their text, quotes or
reviewer label. They remain in the seed and continue to pass the same verbatim
citation tests. Source: the 2026 distribution policy listed above, pages 11–13.

## Review log

| Date | Who | What | How |
| --- | --- | --- | --- |
| 2026-12-12 | Echipa Quorum (demonstrativ) | Added the six sample items above and checked every citation | `bun run ingest:societies` plus the citation verifier used by `/admin/review`; all quotes matched the indexed page text |
| 2026-12-12 | Echipa Quorum (demonstrativ) | Labelled both assemblies as demonstrative samples | `is_sample = true`, „demonstrativ” in title and place, final sentence in each summary says „nu este o convocare oficială” |

No lawyer, no UCMR-ADA representative and no CREDIDAM representative reviewed
this content. The reviewer string in the database is
`Echipa Quorum (demonstrativ)` to make that explicit in the admin screen.

## Reproduce the check

```bash
bun run ingest:societies
bun test src/server/society-summaries.test.ts
```

The test opens a fresh database, runs the seed twice, verifies every approved
item's citations against its chunk pages, and checks that the two new assemblies
are public with `isSample: true`.
