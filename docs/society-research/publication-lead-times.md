# Publication and lead times for the last three assemblies (EDI-37)

Research date: 2026-12-12. Public sources only. All dates are 2026 unless stated.

Purpose: establish how much time Quorum has between the public convocation/agenda
and (a) the assembly and (b) the proxy deadline, to decide whether the 10-day
AI-summary + human-review pipeline fits. Where a society does not publish a web
publication date, the convocation's own registration/issue date is used and marked
with **†**. Do not present a † value as a verified web-publication timestamp.

## Method

- Publication date: the WordPress REST API `date` for UPFR posts; the visible post
  date for CREDIDAM pages; the convocation's registration/issue date for documents
  where the site shows no separate post date (†).
- Assembly date: the convocation text (first convocation; the second-convocation
  date is noted only where it changes the deadline).
- Proxy deadline: computed from the statute (UPFR: before the meeting; UCMR-ADA:
  assembly − 2 days; CREDIDAM: assembly − 25 days), not guessed.
- Lead days are calendar days: `assembly − publication` and `proxy deadline −
  publication`.

## UPFR

Sources: annual convocation posts via `https://upfr.ro/wp-json/wp/v2/posts` and the
statute at
https://upfr.ro/ro/wp-content/uploads/2026/07/Statut-UPFR-5712-17.02.2026-pt-UNBR.pdf.

| Assembly | Assembly date | Convocation/agenda published | Proxy deadline | Supporting documents | Lead to assembly | Lead to proxy |
| --- | --- | --- | --- | --- | --- | --- |
| Annual 2026 | 27.04.2026 (second: 28.04.2026) | **24.03.2026, 16:19** (post date) | Before the meeting starts (27.04.2026); no day count in the statute | Materials at the UPFR office or electronically on request; no publication date stated in the convocation | **34 days** | **34 days** |
| Extraordinary written vote 2025 (distribution policy) | No meeting; written vote window 04–09.08.2025 | **04.08.2025, 18:31** (post date) | Vote by e-mail within **5 days** of publication → 09.08.2025 | Amendment text and annex linked in the same post | 0 days (same-day procedure) | **5 days** (vote window) |
| Annual 2024 | 23.04.2024 (second: 24.04.2024) | **22.03.2024, 16:58** (post date) | Before the start of the meeting (23.04.2024) | Materials at the office or electronically on request; no publication date stated | **32 days** | **32 days** |

Notes:

- The 2026 and 2024 posts give the full agenda. The 2025 written-vote post gives the
  amendment text, not a meeting agenda.
- The statute requires the convocation to reach members at least 30 days before the
  proposed date (art. 9.3(III), pp. 9–10). The 2026 post (34 days) and 2024 post
  (32 days) satisfy it; the 2025 urgency procedure deliberately uses the 5-day
  written-vote route instead.
- UPFR's proxy deadline is effectively the assembly start, so the lead to the proxy
  deadline equals the lead to the assembly.

## CREDIDAM

Sources: the annual and extraordinary pages
(`https://credidam.ro/wp/adunarea-generala-anuala/`,
`https://credidam.ro/wp/aga-2026/`) and the convocation PDFs listed in
`credidam.md`.

| Assembly | Assembly date | Convocation/agenda published | Proxy deadline | Supporting documents | Lead to assembly | Lead to proxy |
| --- | --- | --- | --- | --- | --- | --- |
| Annual 2026 | 27.04.2026 (second: 28.04.2026) | **27.03.2026** (post date; convocation registered 26.03.2026) | **02.04.2026** (25 days before 27.04) | Board pack available at the office on written request in the 30 days before the assembly (from 28.03.2026); not a public web pack | **31 days** | **6 days** |
| Extraordinary 2026 | 19.01.2026 (second: 20.01.2026) | **18.12.2025** (post date; convocation registered 11.12.2025) | **25.12.2025** (25 days before 19.01.2026) | Same 30-day office consultation right (from 20.12.2025) | **32 days** | **7 days** |
| Annual 2025 | 28.04.2025 (second: 29.04.2025) | **27.03.2025 †** (convocation registration date; no separate public post date retrievable) | **03.04.2025** (25 days before 28.04) | Same 30-day office consultation right (from 29.03.2025) | **32 days** | **7 days** |

Notes:

- The 25-day proxy rule is the binding constraint, not the 30-day convocation rule.
  In all three cases the proxy deadline falls **6–7 days after publication**.
- The 2026 annual case is the tightest: publication on 27.03, authentication and
  registration due on 02.04. A member who first learns of the assembly from Quorum
  has six days, including a notary visit.
- The 14.04.2026 date in the convocation is the deadline for requesting **group
  representative forms**, not the proxy deadline. Do not display it as the proxy
  deadline.

## UCMR-ADA

Sources: the AG page (`https://ucmr-ada.ro/membri/adunari-generale/`) and the
convocation PDFs. UCMR-ADA does not expose a post date for individual convocations;
the registration/issue date is used and marked †.

| Assembly | Assembly date | Convocation/agenda published | Proxy deadline | Supporting documents | Lead to assembly | Lead to proxy |
| --- | --- | --- | --- | --- | --- | --- |
| Ordinary 2025 (held 2026) | 23.04.2026 (second: 24.04.2026) | **18.03.2026 †** (Nr. ieșire 1631/18.03.2026; file path 2026/03) | **21.04.2026** (2 days before 23.04) | No general public pack deadline. The 2026 agenda has no statute/regulation change, so the special art. 7.1.5(6) rule does not apply | **36 days** | **34 days** |
| Extraordinary 2025 | 18.09.2025 (second: 19.09.2025) | **04.08.2025 †** (Nr. ieșire 4637/04.08.2025; file path 2025/08) | **16.09.2025** (2 days before 18.09) | Statute and general-regulation amendments available at the office between publication and the meeting (art. 7.1.5(6)); the convocation says so | **45 days** | **43 days** |
| Ordinary 2024 (held 2025) | 25.04.2025 | **Not retrievable.** The AG page links "Convocator Adunarea Generala 2024" to `2025/03/CONVOCATOR_UCMR-ADA_AGA_2024.pdf`, which returns **HTTP 404** on 2026-12-12 | **23.04.2025** (2 days before 25.04), computed from the statute | Unknown; no public convocation to inspect | **Unknown** | **Unknown** |

Notes:

- The 2026 convocation is the current 2025-financial-year ordinary assembly, held in
  April 2026. Its title still says "pentru anul 2025".
- The missing 2025 ordinary convocation is the one gap in this table. It is recorded
  as unfetched, not inferred. The assembly date (25.04.2025) is public from the
  adopted decisions list; the publication date and pack timing are not.
- 34–43 days of lead to the proxy deadline make UCMR-ADA the easiest society for the
  10-day pipeline.

## Does the 10-day pipeline fit?

Target: AI summary + human review + publication **at least 10 days before the proxy
deadline**, so a member can still act on the summary.

| Society | Lead publication → proxy deadline | 10-day pipeline fits? |
| --- | --- | --- |
| UPFR | 32–34 days | Yes, with a large margin |
| UCMR-ADA | 34–43 days (2025 ordinary unknown) | Yes, with a large margin |
| CREDIDAM | **6–7 days** | **No.** The statute itself leaves only 6–7 days after a compliant publication |

CREDIDAM consequence: a 10-day pipeline is arithmetically impossible for the
society's current publication pattern. Do not promise "reviewed 10 days before the
proxy deadline" for CREDIDAM. Either:

1. run a **5-day fast lane** (AI draft within 24h, one named reviewer within 48h,
   publish by day 3–4, hard stop at day 5), or
2. publish an **official-links brief** on day 0 and the reviewed analysis after the
   proxy deadline, clearly labelled as post-deadline.

## Under-5-days fallback policy

Trigger: fewer than 5 calendar days between the public convocation/agenda and the
proxy deadline (or, if no proxy applies, fewer than 5 days to the assembly).

Policy:

1. **Do not publish an unreviewed AI summary.** No generated recommendation, no
   "impact" text, no vote-intention guide.
2. Publish an **official brief** within 12 hours: links to the convocation, agenda,
   statute, proxy form and the computed deadlines; a one-paragraph neutral
   description of each agenda item taken from the convocation.
3. Show a persistent banner: "Analiza Quorum nu a putut fi verificată înainte de
   termenul de procură. Verifică documentele oficiale înainte să votezi sau să
   semnezi o procură."
4. Notify members immediately (e-mail/push) with the deadline, not with an AI summary.
5. Queue the full analysis for human review **after** the proxy deadline; if it is
   published later, label it "publicat după termenul de procură" and keep the date
   visible.
6. Log the exception (society, assembly, publication date, deadline, reason) and
   report it in the weekly ops review.
7. If the assembly itself is fewer than 5 days away, suppress proxy guidance
   entirely and show only the official documents and the venue/time.

For the 5–9-day window (CREDIDAM's normal case): run the fast lane, but keep the
same "reviewed by" date visible and do not describe the output as a 10-day review.

## Data quality flags

- **UPFR 2025 written vote** is not a meeting. Its "lead" is the 5-day statutory
  voting window, and there is no proxy deadline. The table keeps it because it is
  one of the last three UPFR decision events and because it is the precedent for a
  short-window procedure.
- **CREDIDAM 2025 annual** publication date is a † value (convocation registration
  date). The 6–7-day pattern is consistent across the two 2026 cases, so the
  conclusion does not depend on that one date.
- **UCMR-ADA 2025 ordinary** cannot be computed because the public convocation is
  a 404. Needs manual confirmation from UCMR-ADA or a site archive.
- All lead numbers assume the convocation was published on its registration/post
  date. If a society publishes later than it registers, the true lead is shorter.
  This matters most for CREDIDAM, where every day cuts into the 6–7-day window.

## Sources

UPFR:

- 2026 annual: https://upfr.ro/convocare-pentru-adunarea-generala-anuala-a-membrilor-upfr-27-aprilie-2026/
- 2025 written vote: https://upfr.ro/convocarea-adunarii-generale-a-membrilor-upfr-in-regim-de-urgenta/
- 2024 annual: https://upfr.ro/convocare-pentru-adunarea-generala-a-membrilor-upfr/
- Post dates: https://upfr.ro/wp-json/wp/v2/posts?search=convocare

CREDIDAM:

- 2026 annual: https://credidam.ro/wp/adunarea-generala-anuala/
- 2026 extraordinary: https://credidam.ro/wp/aga-2026/
- 2026 annual convocation: http://credidam.ro/wp/wp-content/uploads/2026/03/CONVOCATOR-1.pdf
- 2026 extraordinary convocation: http://credidam.ro/wp/wp-content/uploads/2025/12/CONVOCATOR.pdf
- 2025 annual convocation: http://credidam.ro/wp/wp-content/uploads/2025/03/CONVOCATOR-AGA-2025.pdf

UCMR-ADA:

- AG page: https://ucmr-ada.ro/membri/adunari-generale/
- 2026 ordinary convocation: https://ucmr-ada.ro/wp-content/uploads/2026/03/Convocator-Adunare-Generala-pentru-anul-2025.pdf
- 2025 extraordinary convocation: https://ucmr-ada.ro/wp-content/uploads/2025/08/Convocator-AGA-EXTRAORDINARA-2025.pdf
- 2025 ordinary convocation (404 on 2026-12-12): https://ucmr-ada.ro/wp-content/uploads/2025/03/CONVOCATOR_UCMR-ADA_AGA_2024.pdf
