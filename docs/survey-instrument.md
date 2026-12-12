# Post-assembly survey instrument

**Version:** 1.0
**Created:** 2026-12-12
**Owner:** Quorum team
**Status:** instrument and templates only. No survey responses exist yet. Every
result, average and quote is marked **PENDING** and must come from a real
assembly. Do not ship invented numbers, quotes or benchmarks.

This is the measurement instrument for the EDI-65 loop described in
[`feedback-triage.md`](./feedback-triage.md). It defines one post-assembly
survey in Romanian and English, the consent text, the branching rules and the
rule that the survey never asks for a vote choice.

## 0. One response, not a second survey

There is exactly one response definition: **one row per member and assembly in
`assembly_feedback`**, editable by the member. The ten-question instrument below
is the target version of that card. The in-app card today
(`src/app/members/assembly-feedback.tsx`) implements the rating, "what helped",
the blocker selector and free text; the remaining questions are additions to the
same card and the same row, not a separate survey with a different denominator.

Do not send a second tool (Typeform, Google Forms, a separate table) and then
add its answers to the card's response count. If an external tool is ever used,
it must write into the same definition or be reported separately and labelled as
such.

The admin view (`src/app/admin/feedback.tsx`) and the admin feedback endpoints
(`/api/admin/feedback`, `/api/admin/feedback.csv`) remain the only readers
besides the member's own card. The public report never reads
`assembly_feedback`.

## 1. Rules that apply before any question is written

- **Never ask for a vote choice.** Do not ask how the member voted, how they
  intend to vote, which candidate or list they prefer, or what instructions
  they gave a proxy holder. Do not infer a vote from a proxy instruction, a
  backing or a free-text answer. Quorum does not hold official votes.
- **Ask about the process, not the preference.** "Was the source easy to find?"
  is allowed. "Which way did you lean?" is not.
- **If a member volunteers a vote choice in free text**, do not code it as a
  theme, do not count it, do not quote it and do not publish it. Keep it only in
  the private field, and extract only the process issue, for example "I was not
  sure my intention stayed private".
- **Never ask about another person.** No holder's contact data, no other
  member's intention, no "who else in your society thinks X".
- **No sensitive data beyond the minimum.** No CNP, phone, address, health,
  ethnicity, religion, income or political affiliation. Free-text fields say so.
- **No tracking.** No analytics, pixels, UTM codes, referral codes, IP logging,
  device fingerprint, time-on-page or scroll tracking. Time is self-reported.
- **Voluntary and reversible.** One response per assembly, editable, deleted
  with the account. A member can skip any question except the overall rating.
- **Small counts stay hidden.** Every count below 3 is suppressed, including
  zeros, in the admin view and in anything published.

The "never ask for a vote choice" rule is repeated in
[`interview-synthesis.md`](./interview-synthesis.md) because it also applies to
interview notes and coding.

## 2. Consent text

The consent screen appears before Q1. The acknowledgement starts unchecked and
the submit button stays disabled until it is ticked. The current card has an
inline privacy sentence but no checkbox; adding the checkbox is a **PENDING**
code change, not a change made by this document.

### Romanian

> **Înainte să începi**
>
> Acest chestionar este despre adunarea care tocmai s-a încheiat. Ne ajută să
> aflăm ce a funcționat și ce trebuie schimbat în Quorum.
>
> - Participarea este voluntară. Poți sări peste orice întrebare în afara notei
>   generale și poți închide pagina oricând.
> - Răspunsul este privat. Echipa Quorum îl vede în panoul intern; în raportul
>   public apar doar teme și numere, niciodată textul tău. Numele tău apare în
>   panoul intern doar dacă bifezi explicit căsuța de la final.
> - Nu te întrebăm cum ai votat sau cum intenționezi să votezi. Quorum nu ține
>   voturi oficiale și nu trimite intenția ta la societate.
> - Nu cerem procura semnată, CNP, telefon sau date despre alte persoane. Te
>   rugăm să nu pui date personale în răspunsurile libere.
> - Răspunsul este legat de contul tău ca să ai un singur răspuns pe adunare și
>   să îl poți edita. Îl poți modifica oricând. Când îți ștergi contul, răspunsul
>   este șters. Prototipul nu are încă o perioadă fixă de ștergere pentru
>   feedback.
> - Nu folosim instrumente de analiză sau de urmărire. Nu există întrebări
>   obligatorii în afara notei generale.
> - Pentru orice întrebare: privacy@quorum.example (adresă demonstrativă în
>   prototip).
>
> ☐ Am citit nota și sunt de acord să trimit răspunsul. Știu că pot sări peste
> întrebări și că numele meu rămâne ascuns dacă nu îl aprob.

### English

> **Before you start**
>
> This survey is about the assembly that just ended. It helps us learn what
> worked and what to change in Quorum.
>
> - Taking part is voluntary. You can skip any question except the overall
>   rating, and close the page at any time.
> - Your answer is private. The Quorum team sees it in the internal admin view;
>   the public report shows themes and numbers only, never your text. Your name
>   appears in the internal view only if you tick the box at the end.
> - We do not ask how you voted or how you intend to vote. Quorum does not hold
>   official votes and does not send your intention to the society.
> - We do not ask for the signed proxy, a national ID number, a phone number or
>   information about other people. Please do not put personal data in free-text
>   answers.
> - Your answer is linked to your account so you have one response per assembly
>   and can edit it. You can change it at any time. Deleting your account
>   deletes it. The prototype does not yet have a fixed retention period for
>   feedback.
> - We use no analytics or tracking tools. No question is required except the
>   overall rating.
> - Questions: privacy@quorum.example (demo address in the prototype).
>
> ☐ I have read this notice and agree to submit my answer. I understand I can
> skip questions and that my name stays hidden unless I approve it.

### Consent rules

- The checkbox is never pre-ticked. No checkbox, no submit.
- Consent is not bundled with email or push opt-ins. A member can answer without
  receiving email.
- The consent version is recorded with the response so a later notice change is
  auditable. Field: `consent_version` (**PENDING** schema addition).
- Withdrawal: edit or clear the response in the card. Full deletion is by
  account deletion, which cascades, or by a request to privacy@quorum.example.
  A single-row delete button does not exist yet (**PENDING** product gap).

## 3. The ten questions

Scales are always stored as numbers. For 1–5 scales, 1 is the negative end and 5
the positive end; do not reverse a scale mid-survey. All free-text answers are
optional and capped (existing fields: 1000 / 1000 / 2000 characters; new fields:
500 characters unless stated).

### Q1 — Overall usefulness

- **Field:** `rating` (exists today)
- **Type:** 1–5, required, single choice
- **RO:** Cât de utilă a fost adunarea pentru tine? (1 = deloc utilă, 5 = foarte
  utilă)
- **EN:** How useful was the assembly to you? (1 = not at all useful, 5 = very
  useful)
- **Why:** overall signal, comparable across assemblies. It is not a vote and
  says nothing about the member's position.

### Q2 — Understanding

- **Fields:** `understanding` (new), `helped` (exists today)
- **Type:** 1–5, optional; optional open follow-up
- **RO:** Cât de bine ai înțeles ce se decide în punctele care te interesau?
  (1 = deloc, 5 = foarte bine)
- **EN:** How well did you understand what is being decided in the items that
  mattered to you? (1 = not at all, 5 = very well)
- **RO follow-up:** Ce te-a ajutat să înțelegi? (opțional; un rezumat, un citat,
  documentul original, explicația cuiva)
- **EN follow-up:** What helped you understand? (optional; a summary, a
  citation, the original document, someone's explanation)
- **Why:** separates "the assembly was useful" from "I understood the decision".
  Self-rated understanding is not a test and is not verified.

### Q3 — Time

- **Fields:** `time_spent` (new), `time_enough` (new)
- **Type:** single choice + single choice
- **RO:** Cât timp ți-a luat, aproximativ, să ajungi la o decizie pentru punctele
  care te interesau?
  - sub 5 minute
  - 5–15 minute
  - 15–30 de minute
  - 30–60 de minute
  - peste 60 de minute
  - nu am ajuns la o decizie
- **EN:** Roughly how long did it take you to reach a decision on the items that
  mattered to you?
  - under 5 minutes
  - 5–15 minutes
  - 15–30 minutes
  - 30–60 minutes
  - over 60 minutes
  - I did not reach a decision
- **RO follow-up:** A fost suficient timpul? (Da / Parțial / Nu)
- **EN follow-up:** Was that enough time? (Yes / Partly / No)
- **Why:** time is a known blocker. This is self-reported; we do not measure
  time on page, heartbeats or scroll depth.
- **Branch:** Q3 is asked even when the member opened no agenda item, so
  "could not decide in time" is visible.

### Q4 — Documents and sources

- **Fields:** `documents_source` (new), `documents_note` (new, optional)
- **Type:** single choice + optional open
- **RO:** Pentru punctele care te interesau, ai găsit documentul original sau
  sursa citată?
  - Da, pentru toate punctele
  - Da, pentru unele
  - Nu
  - Nu am căutat documentul
- **EN:** For the items that mattered to you, did you find the original document
  or the cited source?
  - Yes, for every item
  - Yes, for some
  - No
  - I did not look for the document
- **RO follow-up:** Care punct a fost greu de verificat? (opțional; fără date
  personale)
- **EN follow-up:** Which item was hard to verify? (optional; no personal data)
- **Why:** tests whether the citation is usable, not whether the member agrees
  with the content. Do not ask what they concluded from the document.
- **Branch:** if "Nu am căutat documentul", skip the follow-up.

### Q5 — Proxy and guide

- **Fields:** `proxy_prepared` (new), `proxy_clarity` (new), `proxy_note`
  (new, optional), `guide_prepared` (new), `guide_clarity` (new)
- **Type:** single choice, then branch
- **RO:** Ai pregătit procura sau ghidul pentru această adunare?
  - Procura
  - Ghidul
  - Ambele
  - Niciuna
- **EN:** Did you prepare the proxy or the guide for this assembly?
  - The proxy
  - The guide
  - Both
  - Neither
- **Storage:** the single choice becomes two booleans, `proxy_prepared` and
  `guide_prepared`; "Ambele" sets both to true. Ask `proxy_clarity` only when the
  proxy was prepared and `guide_clarity` only when the guide was prepared.

**Branch A — proxy or guide prepared**

- **RO:** Cât de clar a fost procesul? (1 = deloc clar, 5 = foarte clar)
- **EN:** How clear was the process? (1 = not at all clear, 5 = very clear)
- **RO follow-up:** Ce a mers și ce nu? (opțional)
- **EN follow-up:** What worked and what did not? (optional)
- Ask the same clarity question for the guide if the member prepared both;
  store `proxy_clarity` and `guide_clarity` separately.
- Do **not** ask for the holder's name, contact data or the instructions. Do
  **not** ask whether the proxy was sent or confirmed; that is already a
  self-reported product event, not a survey question.

**Branch B — neither prepared**

- **RO:** Ce te-a oprit să pregătești procura sau ghidul?
  - Nu am avut nevoie
  - Nu am știut cum
  - Nu am avut timp
  - Am renunțat pe parcurs
  - Altceva
- **EN:** What stopped you from preparing the proxy or the guide?
  - I did not need one
  - I did not know how
  - I did not have time
  - I gave up partway
  - Something else
- **Why:** distinguishes "not needed" from "did not know" and "gave up", which
  lead to different fixes.

### Q6 — AI summary clarity

- **Fields:** `ai_read` (new), `ai_clarity` (new), `ai_source_checked` (new)
- **Type:** filter + 1–5 + single choice
- **RO filter:** Ai citit cel puțin un rezumat la această adunare? (Da / Nu)
- **EN filter:** Did you read at least one summary for this assembly? (Yes / No)
- **RO:** Dacă da, cât de mult te-a ajutat rezumatul să înțelegi punctul?
  (1 = deloc, 5 = foarte mult)
- **EN:** If yes, how much did the summary help you understand the item?
  (1 = not at all, 5 = very much)
- **RO:** Ai verificat sursa citată? (Da / Parțial / Nu)
- **EN:** Did you check the cited source? (Yes / Partly / No)
- **Why:** separates summary quality from trust. It does not test whether the
  summary changed a decision.
- **Branch:** if the filter is "Nu", skip the clarity and source questions and
  store `ai_read = false`. Do not treat a skipped answer as a low score.

### Q7 — Trust

- **Fields:** `trust` (new), `trust_note` (new, optional)
- **Type:** 1–5, optional; optional open
- **RO:** Cât de sigur ești că intenția ta rămâne privată și nu este trimisă
  societății? (1 = deloc sigur, 5 = foarte sigur)
- **EN:** How confident are you that your intention stays private and is not
  sent to the society? (1 = not at all confident, 5 = very confident)
- **RO follow-up:** Ce ți-ar da mai multă încredere? (opțional)
- **EN follow-up:** What would give you more confidence? (optional)
- **Why:** the core trust signal. It is about the handling of the intention, not
  about the member's position.
- **Note:** the follow-up is a suggestion box. Code it as a feature request only
  if it names the participation step it unblocks; otherwise it is a trust note.

### Q8 — Privacy understanding

- **Fields:** `privacy_known` (new, array), `privacy_clarity` (new)
- **Type:** multi-select + single choice
- **RO prompt:** Înainte de această adunare, știai că...? (bifează tot ce se
  aplică; nu este un test)
  - Intenția mea este privată și nu este un vot oficial.
  - Numerele sub 3 membri sunt ascunse.
  - Quorum nu primește procura semnată.
  - Numele meu apare public doar dacă aleg asta.
  - Rezumatele AI sunt ciorne până sunt verificate, iar sursa este la un click.
  - Niciuna dintre ele.
- **EN prompt:** Before this assembly, did you know that...? (tick all that
  apply; this is not a test)
  - My intention is private and is not an official vote.
  - Counts below 3 members are hidden.
  - Quorum does not receive the signed proxy.
  - My name appears publicly only if I choose it.
  - AI summaries are drafts until reviewed, and the source is one click away.
  - None of these.
- **RO follow-up:** Cât de clară a fost nota de confidențialitate?
  (Foarte clară / Destul de clară / Puțin clară / Nu am citit-o)
- **EN follow-up:** How clear was the privacy notice?
  (Very clear / Fairly clear / Not very clear / I did not read it)
- **Why:** measures whether the copy is understood. "Niciuna" is a valid answer,
  not an error, and is never shown as a failure to the member. "Niciuna" is
  exclusive: if it is selected, clear the other options.
- **Branch:** never skip Q8 because of a low trust score; the combination is the
  signal.

### Q9 — Blockers

- **Fields:** `blocker` (exists today), `blocked` (exists today)
- **Type:** single choice, optional (default „Nimic”); optional open
- **RO:** Ce te-a blocat în această adunare?
  - Nimic nu m-a blocat
  - Lipsă de timp
  - Agenda sau rezumatele
  - Intrarea în cont
  - Procura sau ghidul
  - Notificările
  - Altceva
- **EN:** What blocked you in this assembly?
  - Nothing blocked me
  - Lack of time
  - The agenda or the summaries
  - Signing in
  - The proxy or the guide
  - Notifications
  - Something else
- **RO follow-up:** Detalii despre blocaj (opțional; fără date personale ale
  altor persoane)
- **EN follow-up:** Details about the blocker (optional; no other person's
  personal data)
- **Why:** keeps continuity with the v1 card and the existing admin blocker
  distribution. The option list must stay identical to
  `feedbackBlockerLabels`; adding an option is a schema check-constraint change.

### Q10 — NPS-style recommendation

- **Fields:** `nps` (new), `nps_reason` (new, optional), `comment` (exists today
  as the closing catch-all)
- **Type:** 0–10 + optional open
- **RO:** Cât de probabil este să recomanzi Quorum unui alt membru al
  societății? (0 = deloc probabil, 10 = foarte probabil)
- **EN:** How likely are you to recommend Quorum to another member of the
  society? (0 = not at all likely, 10 = very likely)
- **RO follow-up:** De ce? (opțional)
- **EN follow-up:** Why? (optional)
- **RO closing field:** Orice altceva? (opțional)
- **EN closing field:** Anything else? (optional)
- **Why:** a standard, comparable signal. It is not a satisfaction guarantee and
  must not be presented as a growth forecast.
- **Scoring:** promoters 9–10, passives 7–8, detractors 0–6. NPS = promoter share
  minus detractor share. Show a distribution; do not show an NPS for fewer than
  3 responses. With small societies, label it descriptive, not a benchmark.

## 4. Branching map

`S1` is routing, not a scored question.

```
S1. Did you open at least one agenda item?  [Da / Nu]
 |
 +-- Nu  --> Q1, Q3, Q5, Q7, Q8, Q9, Q10 (Q10 optional)
 |            skip Q2, Q4, Q6
 |
 +-- Da  --> Q1, Q2, Q3, Q4, Q5, Q7, Q8, Q9, Q10
              Q6 only if at least one summary was read
              Q4b only if the member looked for a document
              Q5 branch A or B
```

Rules:

- Branching never reveals another member's answer, count or identity.
- Branching never asks for a vote choice, a proxy instruction or holder data.
- A skipped question is stored as `null`, not as 1 or as "no". Skips are not
  failures and are not counted as negative answers.
- `S1 = Nu` is not a disqualification. Those responses still count for trust,
  blockers and NPS, and they are reported separately from full-path responses.
- Do not branch on rating (for example, only ask "why" after a low score). That
  would bias the free text.
- The card is available for `past` and `today` assemblies only. A future
  assembly never shows the post-assembly survey.

## 5. Delivery

- **In-app card** on the assembly page after the assembly ends. It is the
  primary path and the only one that writes directly to the card.
- **One email** to members who opted in, linking to the assembly page. No second
  reminder to non-responders. Email is not required to answer.
- **No push reminder** for the survey in v1.0. Push is for assembly
  notifications, not for chasing feedback.
- **No pop-up, no exit-intent, no modal on the member home.**
- **Language:** `member.language`; Romanian is the default, English is a full
  translation. The current card is Romanian-only (**PENDING** English card).
- **Accessibility:** visible labels, keyboard-operable radio lists and
  checkboxes, no colour-only scale, no time limit, no auto-advance, error text
  next to the field.
- **Identity:** signed-in only. An anonymous visitor sees the sign-in prompt,
  not the questions.

## 6. Analysis export

The raw admin CSV (`GET /api/admin/feedback.csv`) is an internal working file.
It contains `nume_afisat` and must never be published. Before analysis, replace
the name with a random `response_id`, replace assembly and society names with
codes, and drop exact timestamps to an ISO week.

The anonymised worksheet is
[`survey-analysis-template.csv`](./survey-analysis-template.csv). The file has a
header and two `PENDING` shape rows; delete the shape rows before importing real
data. The column dictionary is below. The file contains no member id, name,
email, phone, membership number, exact timestamp or raw free text.

| Column | Allowed values / meaning |
| --- | --- |
| `response_id` | Random pseudonym, for example `R-7F3A`. Never the member id or feedback row id. |
| `source` | `survey`, `interview`. |
| `assembly_code` | `A1`, `A2`, ... assigned per analysis round. |
| `society_code` | `S1`, `S2`, ... never the society name in the analysis file. |
| `language` | `ro`, `en`. |
| `week` | ISO week of collection, for example `2026-W50`. No exact time. |
| `path` | `opened_full` or `opened_no_items` (S1 routing). Members who never open the assembly are reached by interviews, not by this survey. |
| `rating` | 1–5 or blank for an interview that did not answer it. |
| `understanding` | 1–5 or blank. |
| `time_bucket` | `lt5`, `5_15`, `15_30`, `30_60`, `gt60`, `no_decision`, blank. |
| `time_enough` | `yes`, `partly`, `no`, blank. |
| `documents_source` | `all`, `some`, `none`, `not_looked`, blank. |
| `proxy_prepared` | `yes`, `no`, blank. |
| `proxy_clarity` | 1–5 or blank. |
| `guide_prepared` | `yes`, `no`, blank. |
| `guide_clarity` | 1–5 or blank. |
| `ai_read` | `yes`, `no`, blank. |
| `ai_clarity` | 1–5 or blank. |
| `ai_source_checked` | `yes`, `partly`, `no`, blank. |
| `trust` | 1–5 or blank. |
| `privacy_known_codes` | Semicolon list of `KNOW-INTENT`, `KNOW-SMALL`, `KNOW-PROXY`, `KNOW-NAME`, `KNOW-AI`, `KNOW-NONE`. |
| `privacy_clarity` | `very`, `fairly`, `little`, `not_read`, blank. |
| `blocker_code` | `niciunul`, `timp`, `agenda`, `autentificare`, `procura`, `notificari`, `altceva`, blank. |
| `nps` | 0–10 or blank. |
| `theme_codes` | Semicolon list from the codebook in [`interview-synthesis.md`](./interview-synthesis.md). |
| `quote_ref` | Blank unless separate quote consent was given; points to the quote bank, never stores the quote here. |
| `recording_consent` | `yes`, `no`, blank. Interviews only. |
| `quote_consent` | `yes`, `no`, blank. Separate from the in-app name checkbox. |
| `analyst` | Initials of the coder. |
| `notes` | Short analytic note, no personal data, no vote choice. |

### Analysis rules

- Report counts, distributions and themes. A quote needs separate, specific
  consent and a pseudonym; the in-app "show my name" checkbox is not quote
  consent.
- Suppress every count below 3, including zeros, in any published table. An
  average is shown only with at least 3 responses.
- Segment only by funnel path (`opened_full` / `opened_no_items`) and by the
  proxy/guide branch. No cross-tabs by society, age, gender, region, device or
  any other dimension.
- Do not compare societies. A comparison is only with the previous assembly of
  the same society, and it says "date insuficiente" when either side is
  suppressed.
- Do not claim that a survey answer caused a change. The survey is descriptive
  and respondents are self-selected.
- Store the raw export and the analysis file separately. The raw export follows
  the admin access rules and is deleted when the analysis is archived.

## 7. What the instrument still needs (PENDING)

This document does not change code. The card remains the v1 card until these
items are implemented and verified on a phone.

| Item | Status | Notes |
| --- | --- | --- |
| Q2 understanding, Q3 time, Q4 documents, Q5 proxy/guide, Q6 AI, Q7 trust, Q8 privacy, Q10 NPS | PENDING | Needs schema columns, API validation, admin payload and CSV columns. |
| Explicit consent checkbox with version | PENDING | Card currently shows a privacy sentence only. |
| English card | PENDING | The instrument and consent are translated; the card is Romanian-only. |
| `assembly_feedback` in the privacy table and retention sweep | PENDING | Not listed in `docs/privacy.md` and not handled by `src/server/retention.ts`. Add a dated decision before real data. |
| Single-response delete / withdraw button | PENDING | Account deletion cascades; a per-row delete is not exposed. |
| Admin CSV without `nume_afisat` for analysis | PENDING | The current export is a raw internal file; pseudonymise before analysis. |
| Real responses | PENDING | No assembly has been surveyed yet. |
| Real averages, distributions, NPS | PENDING | Must come from the real export, never from a demo or a placeholder. |

## 8. Current status

| Item | Status |
| --- | --- |
| Instrument drafted (RO + EN) | Done, v1.0 |
| Consent text drafted (RO + EN) | Done, v1.0 |
| Branching defined | Done, v1.0 |
| Card implements all ten questions | PENDING |
| Real assembly completed | PENDING |
| Survey responses collected | PENDING |
| Analysis export frozen with a date | PENDING |
| Results published | PENDING |
