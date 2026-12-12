# Interview synthesis and triage

**Version:** 1.0
**Created:** 2026-12-12
**Owner:** Quorum team
**Status:** method and templates only. No interviews have been run and no
responses have been collected. Every score, theme, quote and fix is marked
**PENDING** and must come from real notes.

This is the operational companion to
[`feedback-triage.md`](./feedback-triage.md) and the survey instrument in
[`survey-instrument.md`](./survey-instrument.md). It defines how interview notes
and survey free text become a ranked list, a top-10 fix list, a
deliberately-not-fixed list and concrete privacy/AI copy actions.

The scoring rule in `feedback-triage.md` section 3 is canonical. This document
adds the codebook, the coding rules and the working templates. If the two
disagree, fix this document; do not invent a second scoring rule.

## 1. Inputs

| Input | Source | Rule |
| --- | --- | --- |
| Survey responses | `/admin/feedback` / `GET /api/admin/feedback` | One row per member and assembly. Free text is private and is never published raw. |
| Survey analysis file | [`survey-analysis-template.csv`](./survey-analysis-template.csv) | Anonymised; no member id, name, email, phone or exact timestamp. |
| Interview notes | 10 interviews, 25–30 minutes each | Pseudonym per person; no member id, phone or email in the file. |
| Interview recording | Only with explicit recording consent | Without consent, notes only. Delete the recording after transcription and coding. |
| Public report | `/members/report` | Used only to check that the numbers quoted in the synthesis match the published definitions. |

Recruitment strata (from `feedback-triage.md` section 2, repeated here so the
codebook can be checked against the sample):

- 3 members who opened at least 2 agenda items but recorded no intention;
- 3 members who recorded an intention or prepared a proxy;
- 2 members who opened the assembly and stopped;
- 2 members who did not open the assembly after the notification.

The sample is purposive, not representative. Say so whenever reporting.

## 2. Note-taking and anonymisation

- Ask for consent before recording. Without consent, take notes only.
- Use a pseudonym such as `I-01` in notes. Keep the mapping from pseudonym to
  person in a separate access-controlled file, not in the synthesis file.
- Never copy a member id, phone number, email, membership number, holder name or
  exact address into the synthesis file.
- Do not write a vote choice, a voting intention or a proxy instruction in the
  notes. If the interviewee volunteers one, do not transcribe it; write only the
  process issue it raises, for example "uncertain whether the intention is
  private".
- Do not quote a person in public material without a second, specific consent.
  The consent must name the quote and the place where it will appear.
- Store notes in one folder with access limited to the team. Delete raw
  recordings after transcription and coding.

## 3. Unit of analysis

The unit is an **issue**, not a sentence and not a person.

An issue is one obstacle or uncertainty that sits at a named participation step:

1. finding the assembly;
2. opening the agenda and the documents;
3. understanding what is being decided;
4. forming an intention;
5. preparing a proxy or a guide;
6. sending the proxy or confirming the holder;
7. acting on a proposal or backing it.

A feature request is not an issue unless it names the step it unblocks. A vague
"make it nicer" is coded once as `OTHER-00` with impact 1.

## 4. Coding scheme

Apply one primary code per distinct issue per source. A second code is allowed
as a note, but the frequency count uses the primary code only. A source is one
respondent or one interviewee; three mentions by the same person count once. The
Include column is an illustrative pattern for coders; it is not a quote from a
real interview.

| Code | Family | Definition | Funnel step | Include (pattern, not a quote) | Exclude |
| --- | --- | --- | --- | --- | --- |
| `NAV-01` | Access | Finding the assembly, agenda or a specific item from home, a link or a notification. | 1 | "I could not find where the assembly was." | Sign-in failures (`AUTH-01`). |
| `AG-01` | Inform | Agenda order, item titles, missing context, too many or too few items. | 2 | "I did not know which item mattered." | Summary quality (`SUM-01`). |
| `SUM-01` | Inform | Summary length, clarity, structure, "what it means for me". | 3 | "The summary was too long to scan." | Trust in AI (`AI-01`). |
| `SRC-01` | Inform | Finding or opening the original document or citation; source missing, unreadable or hard to match to the item. | 2–3 | "The citation opened the wrong page." | Summary wording (`SUM-01`). |
| `AI-01` | Inform | Trust in an AI summary: "is this AI?", draft/review badge, fear of invention, need to verify. | 3 | "I did not know if a person checked it." | Summary clarity (`SUM-01`). |
| `UND-01` | Inform | Understanding what is being decided and what follows; confusion between intention and official vote. | 3–4 | "I understood the topic, not the decision." | Privacy fear (`PRIV-01`, `TRUST-01`). |
| `INT-01` | Decide | Recording, changing or withdrawing an intention; uncertainty about what the intention does. | 4 | "I was not sure saving was enough." | Whether the intention is private (`PRIV-01`). |
| `PRX-01` | Act | Preparing the proxy form: holder name, instructions, printing, deadline. | 5 | "I did not know what to write in the instructions." | Sending or holder confirmation (`DEL-01`). |
| `GD-01` | Act | Printing or using the personal guide. | 5 | "The print sheet was missing the date." | Proxy form fields (`PRX-01`). |
| `DEL-01` | Act | Sending the proxy, the holder's one-time link, confirmation state, "did it arrive?". | 6 | "The holder did not know what to click." | Preparing the proxy (`PRX-01`). |
| `ESIGN-01` | Act | The e-signature hand-off: provider choice, redirect, status, signed copy. | 6 | "I was sent to a provider I did not recognise." | Paper proxy (`PRX-01`). |
| `AUTH-01` | Access | Sign-up, sign-in, session expiry, lost link. | 1 | "The link expired before I returned." | Finding an assembly after sign-in (`NAV-01`). |
| `NOT-01` | Access | Email or push notification timing, content, opt-in, quiet hours. | 1 | "I got the email after the deadline." | Finding the page (`NAV-01`). |
| `TIME-01` | Access | Time or effort: too many steps, deadline pressure, "I ran out of time". | 1–7 | "I needed 40 minutes and had 10." | A specific broken step (`PRX-01`). |
| `PRIV-01` | Trust | Understanding the privacy notice: who sees the intention, retention, small counts, proxy handling. | 3–4 | "I did not know counts under 3 are hidden." | A general fear with no page (`TRUST-01`). |
| `TRUST-01` | Trust | A trust concern not tied to one screen: fear of exposure, society seeing the intention, data misuse, AI. | Any | "I do not trust that the society cannot see it." | A specific copy bug (`PRIV-01`). |
| `ACC-01` | Access | Keyboard, screen reader, contrast, zoom, mobile layout, touch target. | Any | "The selector did not open with the keyboard." | Language (`LANG-01`). |
| `LANG-01` | Access | Romanian or English wording, legal terms, untranslated text. | Any | "The English page mixed Romanian labels." | Content clarity (`SUM-01`). |
| `FEAT-00` | Other | A feature request that names the step it unblocks. | Named step | "Let me compare two summaries side by side." | A vague "make it nicer" (`OTHER-00`). |
| `OTHER-00` | Other | Uncoded, one-off or unclear. Impact 1 unless the team agrees otherwise. | None | A comment that fits no code. | Anything that fits a code above. |

### Coding rules

1. **Code the problem, not the solution.** "Add a PDF button" is `FEAT-00` only
   if the missing download is the obstacle; otherwise code the obstacle.
2. **One source, one vote per code.** Multiple mentions by the same person count
   once. Do not weight by emotional intensity or by how many minutes someone
   talked.
3. **Primary code only for frequency.** If a quote fits two codes, choose the
   step where the person stopped and note the second code. Do not count both.
4. **No vote choice.** Never code a preference, a candidate, a list or a proxy
   instruction. If it is volunteered, redact it and code only the process
   concern.
5. **Do not code a demographic.** No age, gender, region, income, health,
   ethnicity, religion or political affiliation.
6. **Keep the wording.** Store a short paraphrase next to the code, not a public
   quote. The paraphrase must not contain a name, a role that identifies one
   person, or an exact date and place.
7. **Second coder.** Two people independently code the first 3 interviews and
   the first 20 survey free texts. Compare, resolve every disagreement, and
   revise the codebook if agreement is below 80%. Record the decision in the
   log.
8. **Saturation.** Stop adding codes when three consecutive interviews add no
   new code. If saturation is not reached, say so; do not pretend the list is
   complete.
9. **Decision log.** Every new code, merge, split or definition change gets a
   date and a one-line reason. A later reader must be able to see why the
   codebook changed.

### Codebook worksheet

Fill this after the real interviews. The example column stays `PENDING`; do not
invent a quote to fill it.

| Code | Paraphrase from notes (pseudonym) | Source | Date coded | Coder | Note |
| --- | --- | --- | --- | --- | --- |
| PENDING | PENDING | PENDING | PENDING | PENDING | PENDING |

## 5. Frequency × impact scoring

For each issue, build one row:

| Field | Definition |
| --- | --- |
| `issue_id` | Stable id, for example `ISS-01`. |
| `code` | Primary code from section 4. |
| `issue` | One sentence: the obstacle, at a named step. No solution in the sentence. |
| `sources` | Unique respondents and interviewees who raised it. One person once. |
| `frequency` | `min(sources, 10)`. Capped at 10 so one issue cannot dominate by volume. |
| `impact` | Team rating 1–5 for how much it blocks informed participation. |
| `score` | `frequency × impact` (0–50). |
| `step` | The funnel step from section 3. |
| `evidence` | Pseudonymous note ids, no names. |
| `status` | `new`, `ranked`, `top10`, `not-fixed`, `shipped`. |

Survey and interview records are kept separate by design. Do not match them in
order to find the same person. If an interviewee says they also answered the
survey, count that person once and note it; otherwise treat the sources as
independent and state the limitation.

Impact anchors:

| Impact | Meaning | Test |
| --- | --- | --- |
| 5 | Blocks the core task. | The member cannot understand the decision, form an intention, prepare a proxy/guide or act on a proposal. |
| 4 | Forces a workaround or a second attempt. | The member succeeds only by asking someone, retrying or using another device. |
| 3 | Causes drop-off for some members. | A visible share of the sample stops at this step. |
| 2 | Friction, but the task still completes. | Annoying, not blocking. |
| 1 | Cosmetic or one-off. | No effect on the participation task. |

Arithmetic example, not a result: 4 independent sources × impact 3 = score 12.
Label it as an example; do not put it in the published table.

Tie-breakers, in order:

1. higher impact;
2. earlier step in the funnel;
3. lower implementation cost;
4. already promised in public copy.

Guardrails:

- A single person with impact 5 scores 5. Eight people with impact 1 score 8.
  Report both, and do not let the loudest interview win.
- Do not raise impact because a concern is emotionally strong. Use the anchors.
- Do not lower impact because a fix is easy. Cost is a tie-breaker, not impact.
- If a code has zero sources after coding, delete the row; do not keep an empty
  category to look thorough.

### Ranked issue table

| Rank | issue_id | Code | Issue (one sentence) | Sources | Frequency | Impact | Score | Step | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| PENDING | PENDING | PENDING | PENDING | PENDING | PENDING | PENDING | PENDING | PENDING | PENDING |

## 6. Top-10 fixes — template

Fill after the real assembly. `PENDING` means no data yet. The top 10 is the
first 10 ranked issues, not the 10 easiest fixes. A fix enters the list only if
it addresses the issue named in the row.

| # | issue_id | Issue | Freq | Impact | Score | Step | Evidence | Fix (one sentence) | Owner | Effort | Status | Member-facing sentence | Verified on phone |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | PENDING | PENDING | PENDING | PENDING | PENDING | PENDING | PENDING | PENDING | PENDING | PENDING | PENDING | PENDING | PENDING |
| 2 | PENDING | | | | | | | | | | | | |
| 3 | PENDING | | | | | | | | | | | | |
| 4 | PENDING | | | | | | | | | | | | |
| 5 | PENDING | | | | | | | | | | | | |
| 6 | PENDING | | | | | | | | | | | | |
| 7 | PENDING | | | | | | | | | | | | |
| 8 | PENDING | | | | | | | | | | | | |
| 9 | PENDING | | | | | | | | | | | | |
| 10 | PENDING | | | | | | | | | | | | |

Rules for the fix column:

- One sentence a member can understand. No internal jargon, no ticket number.
- "Fixed" means deployed and verified on a phone, not "in review" and not
  "merged".
- If the fix is copy, write the exact RO and EN sentence and link the file.
- If the fix is product, name the page and the test that proves it.
- If the fix changes a count, privacy statement or AI badge, update the
  trust-action table in section 8 in the same change.
- Do not claim a survey response caused the fix. Say "the issue was raised in
  feedback" only when it was.

## 7. Deliberately not fixed

Record every ranked issue that was not shipped, and why. Silence reads as
neglect; a named trade-off reads as a decision. If an issue was ranked but is
missing from both this table and the top 10, the synthesis is incomplete.

| issue_id | Issue | Score | Why not now | Revisit when | What we tell members | Owner |
| --- | --- | --- | --- | --- | --- | --- |
| PENDING | PENDING | PENDING | PENDING | PENDING | PENDING | PENDING |

Valid reasons:

- it needs a legal decision or a lawyer's review;
- it would add tracking, a new identifier or a new data store;
- it only affects a one-off demo artefact;
- it needs a society's data or a convener decision we do not have;
- it costs more than the next two ranked items combined;
- it conflicts with a privacy promise already made.

Invalid reasons:

- "not enough time" without naming what was shipped instead;
- "users did not really mean it";
- "it is only one person" when the impact is 5;
- "it is in the backlog" without a date or a trigger.

Write the member-facing sentence for this table too. "We did not change X because
Y; we will revisit it when Z" is better than a blank.

## 8. Trust concerns → privacy and AI copy actions

Every trust concern from feedback or interviews gets one primary action:
**copy change**, **product change** or **documented non-change**. A copy change
still gets the product check named in the routing table; that check is not a
second action. A concern is not closed by saying "we already say that" without
checking that the member understood it.

### 8.1 Concern routing

| Concern family | First check | Copy action | Product action | Surfaces to check together |
| --- | --- | --- | --- | --- |
| Intention is a vote, or the society sees it | Intention card, privacy notice, report | "Private, not a vote, never sent to the society." | Check that no page leaks a count or a name. | `src/app/members/pages/assembly.tsx`, `privacy.tsx`, `privacy-en.tsx`, `report.tsx` |
| Small counts can identify me | Report and admin feedback | "Counts below 3 are hidden, including zero." | Suppression in one place, not per page. | `src/server/report-api.ts`, `src/app/members/pages/report.tsx`, `docs/reporting-methodology.md` |
| Signed proxy is stored or seen by Quorum | Proxy form, delivery state, privacy notice | "Quorum never receives or stores the signed proxy." | Check the form, the delivery page and the e-sign hand-off. | `proxy-form.tsx`, `proxy-pdf-download.tsx`, `docs/proxy-delivery.md`, `docs/privacy.md` |
| AI summary may be wrong or invented | Summary badge, source link, privacy notice | "AI summaries are drafts until reviewed; the source is one click away." | Show the review status and the citation on the same screen. | `src/app/members/pages/assembly.tsx`, `docs/ai-models.md`, `privacy.tsx`, `privacy-en.tsx` |
| My name may appear | Backing, proposal, feedback | "A name appears only when the member chooses it; otherwise anonymous." | Check every list and every CSV. | `proposal.tsx`, `proposal-new.tsx`, `assembly-feedback.tsx`, `docs/privacy.md` |
| Feedback may be public | Feedback card, privacy notice | "Feedback is private; the public report never reads it." | Check the admin note and the CSV header. | `assembly-feedback.tsx`, `src/server/admin-feedback-api.ts`, `docs/reporting.md` |
| Notifications are too much or too little | Notification settings, email/push copy | "Email and push are separate opt-ins; no second reminder." | Check quiet hours and opt-out. | `notifications.tsx`, `push-settings.tsx`, `docs/email.md` |
| Something else | The screen the member named | Write the smallest accurate sentence. | Only if copy cannot fix it. | The page named in the note. |

### 8.2 Action table

| Concern (paraphrase, pseudonymised) | Code | Where it shows up | Action | Copy or code changed | Owner | Status | Re-test |
| --- | --- | --- | --- | --- | --- | --- | --- |
| PENDING | PENDING | PENDING | copy / product / non-change | PENDING | PENDING | PENDING | PENDING |

### 8.3 Copy invariants

These sentences must stay true on every page. A change to one page is checked
against all the others.

- Intentions are private, are not votes and are never sent to the society.
- Aggregate counts below 3 are hidden; no individual intention is ever shown.
- Backing is public only when the member chooses it; otherwise it is anonymous.
- Quorum does not receive or store signed proxies.
- AI summaries are drafts until reviewed; the review status is visible; the
  source citation is always one click away.
- Feedback is private to the team; a name appears only with explicit consent.
- No anonymous visitor tracking, no reading history, no UTM or referral codes.

### 8.4 AI-specific rule

When a trust concern is about AI, update the summary badge and the privacy page
in the same change. Then check the assembly, proposal and report pages together:
one page saying "draft" while another implies "verified" is worse than either
alone.

If a member still cannot explain the AI handling after the copy change, do not
add more copy. Change the product: show the review status and the source inline,
or remove the summary from that surface. Record the decision in 8.2.

### 8.5 Re-test

After a copy or product change, ask three members (not the interviewees who
raised it) to explain the handling in their own words. Pass if all three
describe the same fact without prompting. This is a comprehension check, not a
satisfaction score. Mark it `PENDING` until it is done.

## 9. Synthesis output

At the end of the two-week loop, produce five artefacts:

1. the ranked issue table (section 5);
2. the top-10 fix table (section 6), with shipped/planned/not-doing separated;
3. the deliberately-not-fixed table (section 7);
4. the trust-action table (section 8.2), with the copy/code change linked;
5. a short public note that states the response count, the recruitment method,
   the interview count, the self-selection caveat and what changed.

Rules for the public note:

- Publish counts and themes, not raw comments.
- A quote needs separate, specific consent.
- Apply the same below-3 suppression as the participation report.
- Say "shipped", "planned" or "not doing"; never imply that a survey response
  caused an outcome.
- Link the note from `/members/report` only after the real numbers exist; until
  then the report keeps its prototype banner.

## 10. Current status

| Item | Status |
| --- | --- |
| Codebook drafted | Done, v1.0 |
| Coding rules drafted | Done, v1.0 |
| Interview script | In [`feedback-triage.md`](./feedback-triage.md) section 2 |
| 10 interviews completed | PENDING |
| Notes pseudonymised and coded | PENDING |
| Survey free text coded | PENDING |
| Ranked issue table filled | PENDING |
| Top 10 fixes selected | PENDING |
| Deliberately-not-fixed list published | PENDING |
| Trust actions completed and re-tested | PENDING |
| Public note published | PENDING |
