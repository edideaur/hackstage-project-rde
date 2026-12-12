# Demo pack — song and public document content sheet

Prepared for EDI-25. Every URL below was fetched on **2026-12-12** with `curl -L`.
The sha256 is over the exact bytes downloaded that day. Nothing here is a claim
that a society endorsed Quorum, and nothing here is legal advice.

Two things are **not** confirmed and must stay labelled as such on stage:

- Global Records has **not** given written permission to use "Visele".
- The tracking-engine numbers are **illustrative**, not a YouTube capture.

## 1. Demo song

| Field | Value | Status |
| --- | --- | --- |
| Title | Visele | Metadata in the illustrative dataset |
| Artist | Irina Rimes | Metadata in the illustrative dataset |
| Label | Global Records | Metadata in the illustrative dataset |
| ISRC | `ROGRA2600901` | **Format-valid, not verified against IFPI or the label** |
| Dataset | `data/engine/ROGRA2600901.json` | Committed, `illustrative: true` |
| Dataset sha256 | `71538f972ce7621ebf5ef66749c382a4462b76ff8ba079155ed5b96bcb4f29f0` | — |
| Rows | 14 uploads, 5 groups, 86,756,115 total views, 18,914,420 estimated uncounted | Illustrative |

### Why this song

- It is a Romanian catalogue entry, so the demo does not switch language or
  jurisdiction mid-pitch.
- The illustrative dataset has one clear official channel plus a `- Topic`
  channel, lyric videos, sped-up/nightcore edits, reuploads and covers. That is
  exactly the grouping the tracking-engine screen needs to explain.
- The gap between official and non-official uploads is large (18.9M estimated
  uncounted views), which makes the "money that is not counted" story visible
  without using a real artist's private data.
- The demo never plays the recording, embeds the video, or reproduces lyrics or
  artwork. It shows title, artist, label, ISRC and upload counts only.

### Permission status

**To confirm in writing with Global Records.** Not confirmed as of 2026-12-12.

Before any public stream, recorded video or press screenshot:

1. Ask Global Records (or the artist's management) for written permission to use
   the title, artist name, ISRC and upload metadata in a public demo.
2. If permission is not in hand, keep the "ilustrativ" label on screen and say
   it out loud; do not use the recording as background audio.
3. Do not describe the numbers as YouTube-reported or as confirmed revenue.

Also unverified: whether `ROGRA2600901` is the real ISRC for this recording. If
the label supplies a different ISRC, replace `data/engine/<isrc>.json` and set
`ENGINE_DEMO_ISRC`; no application code changes are needed.

## 2. Public document table

`Public?` means "reachable without a login on the fetch date". It does not mean
"cleared for redistribution". Only the UPFR policy PDF is committed to this repo
(`data/documents/upfr-politica-2026.pdf`); the other files were hashed, not
committed.

| Society | Document | URL | Version / date | sha256 | What it supports in the demo | Public? |
| --- | --- | --- | --- | --- | --- | --- |
| UPFR | Politica Generală de Repartiție 2026 | https://upfr.ro/ro/wp-content/uploads/2026/05/Politica-Generala-de-Repartitie-UPFR-2026-05.02.2026.pdf | Title says `05.02.2026`; PDF created 2026-04-28; page modified 2026-05-06; seed records 2026-05-02 (see flags) | `e3f9b27eea93ba820de794bab36883ddbcefe41bd3a1567f5ff66fa761c4be39` | The three approved agenda summaries and every citation in the app | Public |
| UPFR | Statutul UPFR (5712/17.02.2026) | https://upfr.ro/ro/wp-content/uploads/2026/07/Statut-UPFR-5712-17.02.2026-pt-UNBR.pdf | 17.02.2026; page modified 2026-07-23 | `6cee381e8b327b7d5182b80b1500fe8a7f8d5ab366fc51f1bb3394454c956d4d` | Directory link only. The PDF is scanned (36 pages, no text layer), so it is not ingested and no clause is quoted. | Public |
| UPFR | Convocare AGM 27.04.2026 | https://upfr.ro/convocare-pentru-adunarea-generala-anuala-a-membrilor-upfr-27-aprilie-2026/ | Page published 2026-03-24; meeting 27.04.2026, 11:00, Hotel Caro, Sala Eminescu | HTML snapshot `6c7af0de98ce68ef97e6efffbffb1721d59e67a376158f71b9c2ec67247245cf` (volatile) | Shows what a real UPFR convocare contains (date, place, agenda, proxy instruction). **It is not the demo assembly.** | Public |
| UPFR | Regulament de organizare și funcționare (SUB-13) | https://upfr.ro/ro/wp-content/uploads/2023/03/SUB-13-REGULAMENT-DE-ORGANIZARE-SI-FUNCTIONARE.pdf | 2 pages; PDF metadata 2012-03-27 | `f704fee034dc0266ad6127c62ddd1ed55db035221ec4fb26bb441e15ef22d298` | Directory / governance reference only. No clause is quoted. | Public |
| UPFR | Rapoarte trimestriale (index) + Q1 2026 "Sume repartizate" | https://upfr.ro/rapoarte-trimestriale/ · https://upfr.ro/rapoarte/trimestriale/2026/Q1/Sume%20repartizate%20Q1%202026.pdf | Q1 2026 | `843a5ffbc7f3ec0e16fd7324348e6ea2a234e64584a778ac7bc22db185338d37` | Backs "UPFR publishes quarterly collection and distribution reports" in the pitch. The report's figures are not used. | Public |
| UCMR-ADA | Statutul UCMR-ADA | https://ucmr-ada.ro/wp-content/uploads/2025/09/Statut-UCMR-ADA.pdf | PDF created 2025-09-03; linked from `/despre-noi/statut/` | `da3a73e6a22da0ce9eb2e5f23d33695edabf26573eb55567229b31af8051651c` | Directory link only. Not ingested; proxy rules remain unconfirmed in the app. | Public |
| UCMR-ADA | Raport anual de transparență 2020 | https://ucmr-ada.ro/wp-content/uploads/2022/05/Raport-transparenta-2020-romana.pdf | Report year 2020; PDF created 2021-11-19 | `203f9857479681bca5696df3b7df56f403ae797c5b7c720bbafb72f72a01fd8a` | Backs "UCMR-ADA publishes an annual transparency report". It is the report linked from the transparency page on the fetch date; do not call it current. | Public |
| UCMR-ADA | Regulament General de Repartiție (page) | https://ucmr-ada.ro/membri/regulament-general-repartitie/ | Page; the linked PDF is dated September 2022 | not hashed (page only) | Directory link for the distribution-rule page. | Public |
| CREDIDAM | Statut CREDIDAM 2026 | http://credidam.ro/wp/wp-content/uploads/2026/09/STATUT-NOU.pdf | Uploaded 2026-09; PDF created 2026-09-29 | `65af69fcfe6a7914d955219fabbe1accee3c4a47b3fc3286de39d5436c0db545` | Directory link only. Not ingested; proxy rules remain unconfirmed in the app. | Public |
| CREDIDAM | Manual de Repartiție 2022 | http://credidam.ro/wp/wp-content/uploads/2022/09/Manual-de-repartitie.pdf | 2022-09-06 | `697e5409ce2b971cc516d5c4043988f02439798aa86e2dd732a0ea8d34bdb4be` | Directory link / distribution-method reference. No figure is quoted. | Public |
| CREDIDAM | Metodologie / formulă de calcul 2022 | http://credidam.ro/wp/wp-content/uploads/2022/09/Metodologia-formula-de-calcul.pdf | 2022-09-06 | `be9617fbca13c3b6414d2917fc8c0832a9fbe6d4af557396f9a03d38fd221c62` | Directory link / calculation-method reference. No figure is quoted. | Public |
| CREDIDAM | Situații trimestriale (index) + T4 2025 "Sume repartizate" | https://credidam.ro/wp/sample-page/cine-este-credidam/situatii-trimestriale/ · http://credidam.ro/wp/wp-content/uploads/2026/01/SITUA%C8%9AIE-SUME-REPARTIZATE-%C3%8EN-TRIMESTRUL-IV-2025.pdf | Q4 2025; PDF created 2026-01-30 | `b13a0028afcb4d9c21a36b0809e92f5a5a39ff3ef5eaa3a732b27027161a3613` | Backs "CREDIDAM publishes quarterly distribution situations". The report's figures are not used. | Public |
| RO law | Legea nr. 8/1996 (UPFR-hosted consolidated copy) | https://upfr.ro/ro/wp-content/uploads/2019/09/legea-8-1996-forma-sintetica-pentru-data-2019-09-20.pdf | Consolidated for 2019-09-20 | `b0e75fd79bfd9ac0970a7df4cb56c41dc1cd531c73103e304476535abd1d3617` | Legal-basis reference only; not cited by the app. | Public |
| RO law | Legea nr. 69/2022 (CREDIDAM-hosted copy) | http://credidam.ro/wp/wp-content/uploads/2022/06/legea-nr-69-2022-pentru-modificarea-si-completarea-legii-nr-8-1996-privind-dreptul-de-autor-si-drepturile-conexe-1.pdf | 2022 | `b98f46bb957811f4bd027659ae309bf406d1ee03d3f1f68bfc02190c922fcf21` | Legal-basis reference only; not cited by the app. | Public |

### Not public or not fetched

| Item | Why | Status |
| --- | --- | --- |
| UPFR AGM approval materials (reports, budget, financial statements, draft resolutions) | UPFR says they are available at the office under Art. 170(7) of Law 8/1996, or electronically on request via `https://upfr.ro/acces-alte-documente/` | Not public; not fetched |
| UPFR 2026 approved budget / 2025 financial statements | Same as above; no direct public PDF found | Not fetched |
| UCMR-ADA member portal and platform | `https://portal.ucmr-ada.ro/`, `https://platforma-membri.ucmr-ada.ro` require a member login | Not public; not fetched |
| UCMR-ADA 2021–2025 transparency reports | Only the 2020 report is linked from the public transparency page | Not fetched (does not appear to be published) |
| CREDIDAM member portal | `https://utilizatori.credidam.ro:4432/` requires a login | Not public; not fetched |
| Any 2027 UPFR convocare | Not published on the fetch date; the newest public notice is the 27.04.2026 one | Not fetched |
| Global Records permission letter | Private correspondence | Not obtained |
| YouTube capture for `ROGRA2600901` | No `YOUTUBE_API_KEY` was used; the committed cache is illustrative | Not fetched |
| Quorum demo assembly, proposal, threshold, backers, vote intentions, earnings | Fictional seed data | Not a public document; labels in the UI say so |

## 3. Exact claims each document backs

| Claim used in the demo / pitch | Backed by | Locator |
| --- | --- | --- |
| "For distribution, the only digital source considered is YouTube." | UPFR Politica Generală de Repartiție 2026 | p. 11, §3.5.2 — "Sursele digitale luate în considerare în cadrul procesului de repartiție se limitează exclusiv la YouTube." |
| "Producers report quarterly net revenue and views; the deadline is 45 days after the quarter." | UPFR policy | p. 12, §3.5.5 and §3.5.13 |
| "Reports are audited and need a declaration on own responsibility." | UPFR policy | p. 12, §3.5.14–3.5.15 — "Rapoartele sunt supuse auditului." |
| "Private copying is split 20.04% radio, 22.83% TV, 57.13% YouTube." | UPFR policy | p. 13, §4.1.1 a–c |
| "A YouTube report without artist, title, ISRC, revenue and views is not used." | UPFR policy | p. 12, §3.5.7 and p. 13, §4.1.1 ii — "nu vor fi luate în considerare în realizarea distribuției" |
| "UPFR publishes its statute." | UPFR statute page / PDF | URL in the table; no clause quoted |
| "UPFR publishes quarterly reports." | UPFR quarterly report index + Q1 2026 PDF | URLs in the table; figures not used |
| "A real UPFR AGM was convened for 27 April 2026." | UPFR convocare page | Page published 2026-03-24. **Not the demo assembly.** |
| "UCMR-ADA publishes an annual transparency report." | UCMR-ADA transparency page / 2020 PDF | URL in the table; latest linked report is 2020 |
| "CREDIDAM publishes quarterly distribution situations." | CREDIDAM quarterly index / T4 2025 PDF | URLs in the table; figures not used |
| "The demo assembly, proposal, threshold and money are demonstrative." | No public document. This is a product label. | UI banners and the demo script |

### Claims that must never be made

- "Global Records approved this demo." — no written permission.
- "This is UPFR's official 2027 assembly." — the demo assembly is seeded.
- "These are YouTube-reported views / confirmed earnings." — the dataset says
  `illustrative: true`; the UI must keep the estimate label.
- "The UPFR statute says the proxy threshold is 20 / two members." — the statute
  is not ingested; the app marks these as unconfirmed.
- "UCMR-ADA's 2020 transparency report is current." — it is the latest public
  link, not a current-year report.

## 4. Data-quality flags

1. **Policy date mismatch.** The filename and cover say `05.02.2026` (5 February
   2026), while `src/server/seed.ts` stores `published_at = '2026-05-02'`. The
   date is not shown as a legal deadline anywhere in the demo, but fix it before
   anyone cites the publication day. The PDF itself was uploaded in 2026-05 and
   created on 2026-04-28.
2. **Scanned statute.** The UPFR statute has no text layer. Do not quote it until
   it is OCR'd and ingested (see `docs/ingestion.md`).
3. **Old UCMR-ADA report.** The only transparency report linked publicly is for
   2020. It proves the practice, not the current numbers.
4. **2022 CREDIDAM methodology.** Check whether CREDIDAM has a newer manual
   before using it as a current description.
5. **Volatile HTML hash.** The convocare hash is a snapshot of a WordPress page
   with widgets; it will change. PDFs are the stable artefacts.
6. **ISRC.** `ROGRA2600901` is format-valid but not verified. The engine API
   validates format only; a wrong ISRC would not break the demo, but would make
   the story wrong.

## 5. Fetch log

| Date | Method | Notes |
| --- | --- | --- |
| 2026-12-12 | `curl -L --max-time 60` | All URLs returned HTTP 200. `credidam.ro` redirects to `https://credidam.ro/wp/`; PDFs are still served over `http://` links, so use `-L` and prefer the `https://credidam.ro/wp/wp-content/...` form when linking in the product. |
| 2026-12-12 | `sha256sum` | Hashes above. The committed UPFR policy copy still matches the live PDF byte for byte (`e3f9b27e…`). |
| 2026-12-12 | `pdfjs-dist` (first page + metadata) | Used only to read page counts and creation dates; no text is redistributed. |
