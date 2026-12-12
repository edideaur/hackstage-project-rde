# Hackathon plan — roles, blocks, checkpoints, freeze

Owner of this plan: **TBD** (role D). The role holders' names are a team decision
and stay `TBD` here. The Linear assignees that already exist are shown only as
context, not as the role assignment.

- Role A (app screens): **TBD**
- Role B (data + AI): **TBD**
- Role C (tracking engine + runtime): **TBD**
- Role D (pitch + content + seed + demo ops): **TBD**
- Demo driver: **TBD** · Narrator: **TBD** · Q&A handler: **TBD**

The schedule below is a single hackathon day. Shift the clock, keep the order.
Dates are **TBD** until the team blocks them.

## 1. Role charters

### A — app screens

**Owns** the member-facing React app: shell/routing, home, society directory,
assembly calendar and detail, agenda cards, vote intention, ballot guide, proxy
explainer, proposal board and detail, earnings card, PWA/offline shell, privacy
screen, mobile/accessibility polish.

**Must produce by freeze**

- The click path in `docs/demo-runbook.md` §1 works signed out and signed in.
- Every demo screen has the "demonstrativ" / "ilustrativ" label the script
  expects; no screen promises a real vote, proxy or payment.
- `bunx tsc --noEmit`, `bun test`, and `bun run build` pass.
- The fallback screenshots in `docs/demo-evidence/2026-12-12/` match the build.

**Interfaces** B for summary/citation data; C for the earnings/uncounted payload;
D for copy and the demo script.

**Done when** the demo driver can run the member-app half without touching code.

### B — data + AI

**Owns** the database schema and seed contract, UPFR policy ingestion, chunks,
structured summaries, member-type impact, the citation verifier, the review
screen/API, document Q&A, the demo pre-cache and the admin audit trail.

**Must produce by freeze**

- `bun run ingest:upfr` passes and every seeded citation is verbatim on its page.
- Only approved summaries are public; the admin approve/edit path works.
- `bun run demo:precache` regenerates `data/demo/*.json`, and `DEMO_MODE=1`
  answers from cache without a network call.
- A rejected citation cannot be approved (test evidence).
- The seed remains idempotent and does not overwrite admin edits.

**Interfaces** A for the summary/impact shape; D for source hashes and claims;
C for the earnings estimate boundary.

**Done when** the "rezumat verificat" badge is true, not decorative, and the
offline Q&A answer is the cached one.

### C — tracking engine + runtime

**Owns** the YouTube demo pipeline (search, grouping, deterministic rules), the
illustrative cache, `/api/uncounted-views`, token auth/privacy, the server-side
uncounted attach for `/api/earnings`, and the deployment/runtime path (build,
env, Postgres, TLS, smoke).

**Must produce by freeze**

- `bun run engine:demo -- --offline --print` works with no key.
- The five groups are always present; `illustrative: true` and `source: cache`
  are visible; no secret or email reaches the JSON.
- `/api/uncounted-views` returns 401 without a token and never exposes label
  contracts or member data.
- The production smoke passes on the real host (or the failure is written down
  with the exact error).
- No new dependency, no key committed.

**Interfaces** A for the earnings card; D for the "uncounted" narrative; B for
the document/earnings boundary (the app never persists amounts).

**Done when** the engine half of the pitch runs offline and the deployed URL
passes `bun run smoke`.

### D — pitch + content + seed + demo ops

**Owns** the narrative, slides and Q&A, the demo song and permission status, the
public document pack/hashes, the demo seed content choice, the demo runbook,
rehearsals, backup video/screens and the role/schedule artefacts.

**Must produce by freeze**

- `docs/pitch.md` and `docs/demo-pack.md` agree; every number has a source or
  "ilustrativ".
- Permission status for "Visele" is accurate (currently: to confirm in writing).
- The demo seed tells one coherent story (one assembly, three items, one
  proposal) and every fictional element is labelled.
- Two timed rehearsals are recorded; the backup video plays offline.
- Roles A–D, driver and narrator are named and visible to the team.

**Interfaces** everyone. D is the only role allowed to change the spoken script
after freeze.

**Done when** a judge can ask "where does this number come from?" and the answer
is in the pack, and the team can run the demo without the author in the room.

## 2. Five work blocks

| Block | Clock | Owner | Work | Exit criterion |
| --- | --- | --- | --- | --- |
| 1 — Foundations | 09:00–10:15 | A, B, C, D (parallel) | A: shell + routes; B: schema/seed + `ingest:upfr`; C: engine cache + endpoint; D: doc pack + demo song + slide skeleton | App boots, DB seeded, engine returns a grouped payload, doc pack has hashes |
| 2 — Core build | 10:15–12:00 | A (lead), B, C, D | A: assembly/vote/proposal; B: summaries + citations + admin review; C: grouping + uncounted API; D: pitch + seed copy | The 3-minute click path exists end to end |
| **Checkpoint 1** | **12:00–12:30** | All | Integrate branches, run `tsc`, `bun test`, `bun run build`; demo run #0; fix contract breaks only | Green build; one full pass; blockers listed with owners |
| 3 — Depth | 12:30–14:00 | A, B, C, D | A: ballot/proxy/earnings; B: Q&A + precache + review edge cases; C: earnings attach + token auth; D: claims audit + permission email | Full demo path + offline `DEMO_MODE=1` |
| 4 — Hardening | 14:00–15:30 | A, B, C, D | A: mobile/a11y; B: audit log + rejected citations; C: deploy + TLS + smoke; D: screenshots + rehearsal plan | Build green; deployed URL up; fallback screenshots saved |
| **Checkpoint 2** | **15:30–16:00** | All | Full rehearsal #1 with timer; run smoke on the deployed URL; freeze the demo script | Under 3:00; every failure has a fallback; no P0 without an owner |
| 5 — Freeze and demo prep | 16:00–17:00 | A, B, C, D | Fix only checkpoint P0s; tag the build; record the backup video; finalise roles | Freeze at 17:00; backup video and screenshots play offline |

After freeze: 17:00–17:30 rehearsal #2 with the frozen build; 18:00 demo (times
TBD). Rehearsal #2 does not change code, only delivery.

## 3. Integration checkpoints (30 minutes each)

Both checkpoints use the same agenda so they do not turn into a status meeting:

1. **0–5 min — build truth.** One person runs `bunx tsc --noEmit`, `bun test`,
   `bun run build`, and `bun run smoke`; paste the result. No "it works on my
   machine".
2. **5–15 min — one full demo pass.** The driver runs the 3:00 path on the
   integrated build. Everyone else watches without helping.
3. **15–25 min — break the contracts.** Each role reports one thing that broke
   at the hand-off (shape, label, missing citation, 401/403, etc.). Assign one
   owner and a 15-minute fix window.
4. **25–30 min — freeze the delta.** Write the P0 list. Anything not P0 waits
   until after the demo.

Checkpoint exit criteria:

- Checkpoint 1: a full pass exists; the demo script is frozen for wording.
- Checkpoint 2: the pass is under 3:00, offline works, the deployed smoke passes
  (or the deploy blocker is written down with an owner), and the backup video
  plan is real.

## 4. Freeze and backup plan

**Freeze: 17:00** on the hackathon day. Before that:

- [ ] Merge every role branch; no unmerged work after 16:45.
- [ ] `bunx tsc --noEmit`, `bun test`, `bun run build` pass on the merge commit.
- [ ] `bun run smoke` passes (compiled binary + `DATABASE_URL`).
- [ ] Tag the commit `hackathon-freeze`; keep a local backup branch
  `backup/hackathon-freeze`.
- [ ] `pg_dump` the database and back up `quorum-auth.sqlite` + `/etc/quorum.env`.
- [ ] Export the demo JSON (`data/demo/*.json`) and record its sha256.
- [ ] Freeze content: no new claims, no new screenshots, no new song.
- [ ] Record the 3-minute backup video from the frozen build; store it locally
  and in the team drive.
- [ ] Copy the screenshot set to the demo laptop and the shared drive.

After 17:00, only **P0** fixes are allowed: the demo path is blocked, a claim is
false, or a privacy/security leak is visible. Each fix needs the driver's
agreement, a commit, and a re-run of `bun test` + `bun run smoke`.

Backup ladder:

1. Live deployed URL.
2. Local source server with `DEMO_MODE=1` + fresh PGlite directory.
3. Screenshot set (`docs/demo-evidence/2026-12-12/`).
4. Recorded 3-minute video.

If the deployed URL fails during the pitch, switch to the local server without
mentioning infrastructure; if the laptop fails, play the video. Never debug on
stage.

## 5. Ownership matrix — every Hackathon-milestone issue

Milestone `Hackathon` in the Quorum project. One primary owner per issue; support
is explicitly secondary. Names are `TBD`; the "Linear assignee today" column is
data, not the role decision.

| Issue | Title | Owner | Support | Status | Note |
| --- | --- | --- | --- | --- | --- |
| EDI-2 | App foundation: Bun + React 19 + Astryx shell with member routing | A | B | Done | Freeze the route map; no new routes after checkpoint 2 |
| EDI-3 | Postgres schema, migrations, RLS policies and seed data | B | C | Done | Schema is additive; deploy runs it on boot |
| EDI-4 | Member session without phone OTP (hackathon) | A | B | Done | No OTP on stage; session cookie only |
| EDI-5 | Admin sign-in, role guard and 2FA plan | A | B | Done | 2FA is a plan, not implemented; say so |
| EDI-6 | PWA shell, installability, share metadata and offline fallback | A | C | Done | Service worker version must match the build |
| EDI-7 | Member home | A | D | Done | Banner is the first thing on screen |
| EDI-8 | Society directory: UCMR-ADA, UPFR, CREDIDAM | A | D | Done | Links come from `docs/demo-pack.md` |
| EDI-9 | Assembly calendar | A | D | Done | Demo date is seeded, not official |
| EDI-10 | Assembly detail with plain-Romanian agenda cards and citation links | A | B | Done | Citation page numbers must match the ingested PDF |
| EDI-11 | Document Q&A: answers only from indexed society documents | B | A | Done | Demo answers come from cache |
| EDI-12 | Vote intention flow (private, changeable, anonymous counts) | A | B | Done | Counts under 3 stay hidden |
| EDI-13 | Printable personal ballot guide | A | D | Done | Header must say "agendă demonstrativă" |
| EDI-14 | Proxy explainer and proxy form preview screen | A | D | Done | Quorum does not receive proxies |
| EDI-15 | Proposal board with a live counter | A | B | Done | Threshold is demonstrative |
| EDI-16 | Proposal detail, backing and named support | A | B | Done | Backers are seeded, not people |
| EDI-17 | Earnings card: earned but not paid (tracking engine mock) | A | C | Done | Must keep the estimate label |
| EDI-18 | Admin summary review screen (approve, edit, publish) | B | A | Done | Human review is the pitch's trust claim |
| EDI-19 | UPFR policy ingestion: download, page-extract, chunk and index | B | C | Done | Re-run before freeze; hash in `demo-pack.md` |
| EDI-20 | AI summaries: structured JSON, member-type impact, citations | B | D | Done | No new wording after freeze |
| EDI-21 | Citation verifier and neutrality checker | B | D | Done | Rejected citation cannot be approved |
| EDI-22 | Pre-generate and cache demo summaries for an offline-safe demo | B | D | Done | Rebuild after precache |
| EDI-23 | Tracking engine demo: YouTube search and upload grouping | C | B | Done | Offline cache is the demo source |
| EDI-24 | Tracking engine demo: uncounted views API for the earnings card | C | A | Done | 401 without a token; no secrets in cache |
| EDI-25 | Pick demo song and assemble the public document pack | D | B | In Progress | Song permission still external |
| EDI-26 | Pitch, slide outline and Q&A (including conflict of interest) | D | A | Done | Rehearse the Q&A answers |
| EDI-27 | Seed demo content: one UPFR assembly, three agenda items, one proposal | D | B | Done | Every fictional element labelled |
| EDI-28 | Rehearse the demo twice and record backup video/screens | D | A, B, C | In Progress | Rehearsals/video need humans |
| EDI-29 | Deploy the hackathon build and run a production smoke test | C | D | In Progress | Host/credentials external |
| EDI-30 | Mobile accessibility and design QA (Astryx doctor) | A | D | Done | Re-run `astryx doctor` before freeze |
| EDI-31 | Assign hackathon roles A–D and block the schedule | D | All | In Progress | Names are a team decision |
| EDI-47 | Basic privacy notice, consent and delete-my-data in the hackathon app | A | D | Done | Do not promise 2FA or e-signature |

### Issues outside the Hackathon milestone that feed it

| Issue | Why it matters | Owner | Status |
| --- | --- | --- | --- |
| EDI-42 | Brand decision (keep Quorum) | D | Done; use "Quorum" everywhere |
| EDI-41 | Tests, docs, CI, error handling | B | Done; `bun test` is the gate |
| EDI-49 / EDI-50 / EDI-48 | Email, push, membership proof | A/B | Done; do not demo unconfigured providers as live |

## 6. Open decisions (team, before block 1)

- [ ] Put names next to A–D and in the Linear issue (EDI-31).
- [ ] Name the demo driver and narrator.
- [ ] Confirm the demo date/time and the two rehearsal slots.
- [ ] Confirm whether the demo instance uses `DEMO_MODE=1` in production or only
  the laptop (the deploy runbook supports both; the laptop is the safe default).
- [ ] Decide whether to chase written Global Records permission or keep the song
  labelled illustrative.
- [ ] Decide whether a Docker/Compose artefact is required for EDI-29; this repo
  currently has no `Dockerfile`, and `docs/deploy.md` uses systemd.
