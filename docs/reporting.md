# Reporting and sharing

Quorum shows the movement around an assembly without exposing who moved. This
document defines the numbers on `/members/report`, how they are suppressed, and
what a share link may contain. The pre-registered version of the definitions,
exclusions, comparison rules and causal limits is
[`reporting-methodology.md`](./reporting-methodology.md) (v1.1, 2026-12-12);
change both together.

## Definitions

All counts are per assembly. There are no per-society cross-tabs, because a
cross-tab of a small society with a second dimension can identify a person.

| Number | Definition |
| --- | --- |
| **Membri informați** | Distinct members who opened **at least 2 distinct approved agenda items** of that assembly. |
| **Intenții înregistrate** | Distinct members with at least one private vote intention on an approved item of the assembly. An intention is not a vote and is never sent to the society. |
| **Procuri pregătite** | Proxy forms prepared in Quorum for the assembly. Quorum never receives or stores signed proxies. |
| **Procuri trimise** | Members who marked „Am trimis procura” themselves. A self-report: Quorum does not see the signed proxy or its delivery. |
| **Confirmări de la mandatar** | Proxies where the holder used a one-time link to confirm being designated. Self-reported and not identity-verified by Quorum. |
| **Ghiduri pregătite** | Distinct members who prepared a proxy **or** printed the personal guide for the assembly. |
| **Ghiduri tipărite** | Distinct members who clicked **„Printează ghidul”**. We do not measure whether the sheet was read. |
| **Susțineri de propuneri** | Distinct members of the society who backed at least one open proposal of that society. Backing is a public signal, not an official vote. |

### Activation funnel

`/api/report` also returns one product-level funnel: member home opened → account
created → society selected → assembly opened → 2 agenda items opened → intention
recorded → proxy or guide prepared → proposal backed. Each step is an independent
distinct-member count, not a cohort, and the payload says so. There is no invite
system yet, so "invited" is not measured. Anonymous visitors are not tracked:
the funnel starts at the signed-in home screen.

The `home_visit`, `assembly_open` and `guide_print` signals live in
`member_event`: one row per `(member, kind, assembly)`, no IP, device, referrer
or re-open timestamp. The table cascades when an account is deleted.

### Why "informed" is two agenda items

We deliberately avoid a time threshold such as "spent 30 seconds". Timing needs
page-visibility or heartbeat tracking, which turns a participation counter into
a reading log. Opening two distinct items is the smallest signal that someone
looked past the first card, it needs no timer, and the server stores one
idempotent row per `(member, agenda item)` instead of a session replay.

`agenda_view` has no vote column, no timestamp history beyond the first view and
no browser or device identifier. The client sends a view once per item per page
session, fire-and-forget, and only for signed-in members.

## Small-count suppression

Every value below **3** is returned as `null` and rendered as **„prea puține
date”**. This applies to zeros as well, so a page cannot distinguish "nobody"
from "one or two people". Comparisons use the same rule: if either the current
or the previous value is suppressed, the comparison says "date insuficiente"
instead of leaking the difference.

The minimum lives in one place (`minimumReportedCount` in
`src/server/report-api.ts`) and follows the existing vote-intention rule in
`src/server/member-api.ts` and `src/server/public-api.ts`.

## Public data

`GET /api/report` returns only aggregate counts:

- assembly id, title, date, status and sample flag;
- the society id and name;
- the eight counts above, already suppressed;
- the previous assembly of the same society, when it exists, plus one
  comparison line per metric and an explicit `n/a` when there is no earlier
  public assembly;
- the activation funnel, already suppressed;
- a methodology block with version, date, definitions, exclusions and causal
  limits, linking to `/reporting-methodology.md`.

It contains no member ids, names, phone numbers, membership numbers, vote
choices, proxy instructions, holder names, token hashes or per-item breakdown.
The report page also says explicitly that the numbers are a prototype and that
no individual data is published.

Comparison with the previous assembly appears once the same society has an
earlier assembly with data. The comparison is a per-assembly line, never a
table that joins societies. Backing is a society-level signal, so it is marked
"nu se compară între adunări" rather than shown as a difference.

## Post-assembly feedback

The public report never reads `assembly_feedback`. Feedback is member-private
and admin-only: one row per member and assembly, editable, cascading on account
deletion. The admin view shows suppressed totals, average rating, top blockers
with at least 3 responses, and recent comments labelled "Anonim" unless the
member explicitly allowed their name. CSV export is admin-only, contains no
member id, and is a raw working file: it is not a publishable artefact and its
free text must be pseudonymised before any external use. The survey and
interview plan, ranking method and deliberately-not-fixed list are in
[`feedback-triage.md`](./feedback-triage.md).

## Sharing a decision

The share menu (`src/app/members/share.tsx`) is used on the assembly and proposal
detail pages. It offers:

1. **Web Share API** (`navigator.share`) when the browser has it.
2. **WhatsApp** via `https://wa.me/?text=…` as the fallback.
3. **Copiază linkul** for any other app.
4. **Instagram**: Instagram has no public web-share endpoint, so a link cannot
   be handed to it directly. The menu copies the text and then opens
   `instagram.com`; the person pastes the text into a story or a message.

### Share text rules

- What it is: the assembly or proposal name and the society.
- Why it matters: one concrete sentence (the agenda explains what is decided for
  your rights; a proposal can reach the society if enough members back it).
- One call to action: "Deschide agenda" or "Vezi de ce contează și susține ideea".
- Never include a vote intention, a member name, a member id or any query
  parameter. `shareUrl()` drops the query string and the hash.
- Never say or imply that a vote was cast. Backing and intentions are not votes.

### Server-rendered Open Graph

`src/server/share-meta.ts` renders `og:title`, `og:description`, `og:url`,
`og:type`, `og:image`, the description and the Twitter tags for
`/members/assemblies/:id` and `/members/proposals/:id`. Values are HTML-escaped
and read only public columns (title, summary, society, date, place). The existing
PWA metadata from EDI-6 is left untouched; the share image stays the existing
`/icons/icon-512.png`.

## No tracking in share links

There is no UTM parameter, referral code or per-member token in a share URL. A
referral code tied to a member would let the shared link be joined with that
member's intentions, which is exactly the leak this feature must avoid. The
trade-off is that we cannot attribute sign-ups to a sharer; we accept it. If
attribution is needed later, it must use a code that is not connected to a
member record and must be documented before shipping.
