# Post-assembly feedback and triage plan

**Version:** 1.0
**Created:** 2026-12-12
**Owner:** Quorum team
**Status:** plan and templates only. No survey responses and no interviews have
been collected yet. Every result cell below is marked **PENDING** and must be
filled with real data; do not ship invented numbers or quotes.

This is the EDI-65 loop: turn the first real assembly into the next release.
The in-app card and the admin view live in `src/app/members/assembly-feedback.tsx`
and `src/app/admin/feedback.tsx`; this document defines how the team uses them.

The instrument itself is in [`survey-instrument.md`](./survey-instrument.md)
(ten questions in Romanian and English, consent text, branching, "never ask for
a vote choice"), the coding and synthesis method is in
[`interview-synthesis.md`](./interview-synthesis.md), and the anonymised
worksheet is
[`survey-analysis-template.csv`](./survey-analysis-template.csv). These artefacts
are drafts: no survey responses and no interviews exist yet.

## 1. Two-week plan

| Day | Action | Output |
| --- | --- | --- |
| 0 | Assembly ends. Feedback card appears on the assembly page for `past`/`today`. | First responses in `assembly_feedback` |
| 1 | Send one email to members who opted in, linking to the assembly page. No second reminder to non-responders. | Survey reach |
| 1–5 | Run 10 interviews, 25–30 minutes each. | Interview notes, pseudonymised |
| 5 | Export CSV from `/admin/feedback`; freeze the response set with a date. | Analysis file |
| 6–8 | Rank issues (section 3), write the top 10 and the deliberately-not-fixed list. | Triage table |
| 9–10 | Ship the fixes that fit the release; update privacy and AI copy (section 6). | Release + copy changes |
| 10 | Publish a short "what we changed and what we did not" note. | Transparency page or report note |

Survey responses arrive through the assembly card, starting from the v1 three
questions (rating, what helped, what blocked, free text) and extending to the
ten-question instrument in [`survey-instrument.md`](./survey-instrument.md). One
row per member and assembly; do not add a second survey tool with a different
definition of "response".

## 2. Interviews (10)

Recruit for variation, not for agreement:

- 3 members who opened at least 2 agenda items but recorded no intention;
- 3 members who recorded an intention or prepared a proxy;
- 2 members who opened the assembly and stopped;
- 2 members who did not open the assembly after the notification.

Rules:

- Ask for explicit consent before recording. Without consent, take notes only.
- Use a pseudonym in notes. Never copy a member id, phone number or email into
  the triage file.
- Do not quote a person in public material without a second, specific consent.
- Do not ask how the member voted or will vote, and do not ask for proxy
  instructions. The script is about the process. If a vote choice is volunteered,
  redact it and code only the process concern
  ([`interview-synthesis.md`](./interview-synthesis.md) section 2).
- Interviews are not a representative sample. Say so when reporting.

Interview script (Romanian, short):

1. Cum ai aflat de adunare și ce ai făcut prima dată în Quorum?
2. Ce te-a ajutat să înțelegi un punct de agendă? Arată-mi, dacă poți.
3. Unde ai ezitat sau te-ai oprit? Ce ai fi vrut să găsești acolo?
4. Ai pregătit procură sau ghid? Ce a mers și ce nu?
5. Ce ai crezut că se întâmplă cu intenția ta? Ce te-a îngrijorat?
6. Dacă ai putea schimba un singur lucru înainte de următoarea adunare, care ar fi?
7. Ce ar trebui să nu schimbăm?

## 3. Ranking: frequency × impact

The codebook, coding rules and working tables are in
[`interview-synthesis.md`](./interview-synthesis.md) sections 4–5. The scoring
rule below is canonical.

Each distinct issue gets:

- **Frequency** = number of independent sources that raised it (unique
  respondents + unique interviewees), capped at 10. One person mentioning it
  three times counts once.
- **Impact** = team rating 1–5 for how much the issue blocks *informed
  participation* (understanding the agenda, forming an intention, preparing a
  proxy or guide, or acting on a proposal). Anchors: 1 = cosmetic, 3 = causes
  drop-off for some members, 5 = blocks the core task.
- **Score** = frequency × impact (0–50).

Tie-breakers, in order: higher impact, issue affects a step earlier in the
funnel, lower implementation cost, already promised in public copy.

Do not count a feature request as an issue unless it names the participation
step it unblocks. A vague "make it nicer" is recorded once, with impact 1.

## 4. Top 10 fixes — template

Fill after the real assembly. `PENDING` means no data yet. The working table,
with the evidence code, owner, effort and phone verification, is in
[`interview-synthesis.md`](./interview-synthesis.md) section 6.

| # | Issue | Frequency | Impact | Score | Step in funnel | Fix | Owner | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | PENDING | PENDING | PENDING | PENDING | PENDING | PENDING | PENDING | PENDING |
| 2 | PENDING | | | | | | | |
| 3 | PENDING | | | | | | | |
| 4 | PENDING | | | | | | | |
| 5 | PENDING | | | | | | | |
| 6 | PENDING | | | | | | | |
| 7 | PENDING | | | | | | | |
| 8 | PENDING | | | | | | | |
| 9 | PENDING | | | | | | | |
| 10 | PENDING | | | | | | | |

For each shipped fix, write one sentence a member can understand. "Fixed" means
deployed and verified on a phone, not "in review".

## 5. Deliberately not fixed

Record every issue that was ranked but not shipped, and why. Silence reads as
neglect; a named trade-off reads as a decision. The full template, including the
member-facing sentence, is in
[`interview-synthesis.md`](./interview-synthesis.md) section 7.

| Issue | Score | Why not now | Revisit when |
| --- | --- | --- | --- |
| PENDING | PENDING | PENDING | PENDING |

Typical reasons that are valid: it needs a legal decision, it would add
tracking, it only affects a one-off demo artefact, it needs a society's data we
do not have, or it costs more than the next two ranked items combined.

## 6. Trust concerns → privacy and AI copy

Every trust concern from feedback or interviews gets one of three actions:
copy change, product change, or documented non-change. Add rows as they appear.
The routing table, the AI-specific rule and the re-test are in
[`interview-synthesis.md`](./interview-synthesis.md) section 8.

| Concern (member's words, pseudonymised) | Where it shows up | Action | Copy or code changed | Status |
| --- | --- | --- | --- | --- |
| PENDING | PENDING | PENDING | PENDING | PENDING |

Copy rules already in force:

- Intentions are private, are not votes and are never sent to the society.
- Aggregate counts below 3 are hidden; no individual intention is ever shown.
- Backing is public only when the member chooses it; otherwise it is anonymous.
- Quorum does not receive or store signed proxies.
- AI summaries are drafts until reviewed; the review status is visible; the
  source citation is always one click away.
- Feedback is private to the team; a name appears only with explicit consent.
- No anonymous visitor tracking, no reading history, no UTM or referral codes.

When a trust concern is about AI, update the summary badges and the privacy
page together. When it is about visibility of intentions, check the assembly,
proposal and report pages together, because one page saying "private" while
another leaks a count is worse than either alone.

## 7. Publishing the result

- Publish counts and themes, not raw comments. A quote needs separate consent.
- Apply the same suppression rule as the participation report: no count below
  3, no cross-tabs that could identify a person.
- State the response count, the recruitment method, the interview count and the
  fact that respondents are self-selected.
- Separate "shipped" from "planned" and "not doing". Never imply that a survey
  response caused an outcome.
- Link the release note from `/members/report` only after the real numbers
  exist; until then the report keeps its prototype banner.

## 8. Current status

| Item | Status |
| --- | --- |
| Survey instrument (RO + EN) | Drafted, v1.0; real responses PENDING |
| Interview coding scheme | Drafted, v1.0; interviews PENDING |
| Anonymised analysis worksheet | Empty template; real data PENDING |
| Real assembly completed | PENDING |
| Survey responses | PENDING |
| 10 interviews | PENDING |
| Top 10 ranked and shipped | PENDING |
| Deliberately-not-fixed list published | PENDING |
| Trust-concern copy updates | PENDING |
