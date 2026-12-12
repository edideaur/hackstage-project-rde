# Participation report — pre-registered methodology

**Version:** 1.1
**Pre-registered:** 2026-12-12
**Owner:** Quorum team
**Applies to:** `GET /api/report`, `/members/report`, the public reporting page
**Status:** pre-registered before the first real assembly; real-assembly numbers
are still pending. The prototype report includes sample rows and says so.

This document is the pre-registration. Definitions, sources, thresholds,
exclusions and comparison rules below are fixed for v1.0 and were written
before the first real assembly, so the numbers cannot be chosen after the fact
to fit a story. A definition may only change with a new version, a dated note
and a link to the version it replaces. The report payload carries the same
version string (`methodology.version`).

## 1. What we measure

All counts are per assembly. There are no cross-tabs by society, age, gender,
region, plan, device or any other dimension. Counts are distinct members, not
events, unless the metric says otherwise.

| Metric | Exact definition | Source |
| --- | --- | --- |
| **Membri informați** | Distinct members who opened **at least 2 distinct approved agenda items** of that assembly. Opening the same item twice counts once. | `agenda_view` joined to `agenda_item` where `status = 'approved'` |
| **Intenții înregistrate** | Distinct members with at least one private vote intention on an approved item of the assembly. An intention is not a vote and is never sent to the society. | `vote_intention` |
| **Procuri pregătite** | Members with a proxy form prepared in Quorum for the assembly. Quorum never receives or stores a signed proxy. | `proxy_form` |
| **Procuri trimise** | Members who self-reported „Am trimis procura” to their holder. This is a member self-report: Quorum does not see the signed document or its delivery. | `proxy_delivery` where `sent_at IS NOT NULL` |
| **Confirmări de la mandatar** | Proxies where the holder used the one-time link and confirmed being designated. The confirmation is self-reported and not identity-verified. | `proxy_delivery` where `confirmed_at IS NOT NULL` |
| **Ghiduri pregătite** | Distinct members who prepared a proxy **or** printed the personal guide for the assembly. | union of `proxy_form` and `member_event` with `kind = 'guide_print'` |
| **Ghiduri tipărite** | Distinct members who clicked **„Printează ghidul”** for the assembly. We do not measure whether the sheet was read. | `member_event` with `kind = 'guide_print'` |
| **Susțineri de propuneri** | Distinct members of the society who backed at least one open proposal of that society. Backing is a public signal, not an official vote. | `backing` joined to `proposal` where `status = 'open'` |

### Activation funnel

The funnel is shown once for the whole product, not per assembly. Each step is
an **independent distinct-member count**: it counts every member who performed
that action, not only the members who also completed the previous step. It is
not a cohort and steps are not forced to be nested.

1. **Au deschis spațiul membrilor** — signed-in members who loaded the member
   home page (`member_event.kind = 'home_visit'`). Anonymous visitors are not
   counted.
2. **Conturi create** — member accounts in Quorum.
3. **Au ales o societate** — members with at least one declared membership.
4. **Au deschis o adunare** — members who opened the page of a non-cancelled
   assembly (`member_event.kind = 'assembly_open'`).
5. **Au deschis 2 puncte de agendă** — the "informed" definition above.
6. **Au notat o intenție** — at least one private intention on an approved item.
7. **Au pregătit procură sau ghid** — proxy form or explicit guide print.
8. **Au susținut o propunere** — at least one backing of an open proposal.

There is no invite system in v1.0, so an "invited" step cannot be measured and
is not shown. The funnel starts at the member home screen. We deliberately do
not count anonymous page views, sessions, IP addresses, devices or referrers,
because that would turn a participation counter into visitor tracking.

## 2. Small-count suppression

Every value below **3** is returned as `null` and rendered as **„prea puține
date”**. This applies to zeros too, so a page cannot distinguish "nobody" from
"one or two people". Suppression is applied to:

- every count and every funnel step;
- rating distributions and blocker frequencies in the admin feedback view;
- averages: an average is shown only when at least 3 responses exist.

The minimum lives in one place: `minimumReportedCount` in
`src/server/report-api.ts`. The same threshold is used for vote-intention
counts. Comparisons use the same rule: if either side is suppressed, the line
says "date insuficiente" instead of leaking the difference.

## 3. Exclusions

- Cancelled assemblies are excluded from the report entirely. Draft or
  in-review agenda items never count as informed.
- Only signed-in members are counted. Anonymous visits and anonymous actions
  are not recorded.
- There is no time threshold ("30 seconds") and no heartbeat or scroll
  tracking. "Informed" is two distinct item opens, which needs no timer and
  stores one idempotent row per `(member, agenda item)`.
- Demo rows (`isSample = true`) are labelled as demonstrative. They are included
  in the prototype numbers so the page can be tested, not presented as real
  participation.
- Members who never enter Quorum are invisible. The report does not measure
  attendance, official votes or the society's total membership.

## 4. Comparison rules

- Comparison is only with the **previous assembly of the same society**, never
  across societies.
- If the society has no earlier public assembly, the report says
  **"n/a — nu există o adunare publică anterioară"**.
- If either value is below 3, the comparison says "date insuficiente".
- Backing is a society-level signal attached to proposals, not an assembly
  event, so it is marked "nu se compară între adunări" instead of producing a
  misleading difference.
- The difference is arithmetic on published numbers. It is not a growth rate
  and not a causal effect.

## 5. What cannot be claimed causally

The report is descriptive. It cannot show that Quorum, a summary, a citation or
a proxy guide changed a vote or increased attendance.

- Quorum does not hold official votes and does not know who attended in person.
- A difference between two assemblies can come from seasonality, an external
  mobilisation, a change in membership, a product change or random variation.
  None of these are controlled for.
- Members who use Quorum are self-selected. They are not a random sample of the
  society.
- Backing and intentions are expressions of interest, not outcomes.
- With small societies, a few people can move a number by a lot. Suppression
  limits identification, not volatility.

Any causal claim would require a design with a comparison group or an
intervention assigned before the assembly. That is out of scope for v1.0.

## 6. Collection window and refresh

- The collection window is **all records present in Quorum up to `generatedAt`**.
  The payload includes the window and the generation time.
- The report is recomputed on every request and served with `Cache-Control:
  no-store`. There is no nightly snapshot and no historical revision of old
  numbers.
- A published report should be archived (PDF or exported JSON) together with
  its `methodology.version` and `generatedAt`, so a later definition change
  cannot rewrite history.

## 7. Data handling

- The public payload contains assembly id, title, date, status, sample flag,
  society id and name, suppressed counts, funnel counts, comparison fields and
  this methodology block.
- It never contains member ids, names, phone numbers, emails, membership
  numbers, vote choices, proxy instructions, feedback text or per-item counts.
- `member_event` stores one row per `(member, kind, assembly)` with no IP,
  device, referrer or re-open timestamp. It is member-scoped and cascades on
  account deletion.
- Post-assembly feedback is stored separately in `assembly_feedback`, is
  admin-only, and is never read by the public report. Its free text is not
  published.

## 8. Revision log

| Version | Date | Change |
| --- | --- | --- |
| 1.0 | 2026-12-12 | Pre-registration before the first real assembly. Adds guide print events, activation funnel, explicit `n/a` comparisons and the causal-limits block. |
| 1.1 | 2026-12-12 | Adds self-reported proxy delivery counts: „Procuri trimise” and „Confirmări de la mandatar”. Both remain below-3 suppressed and identify no member or holder. |
