# Demo runbook — 3 minutes, two hand-offs

Owner: **TBD** (demo driver A) · Backup driver: **TBD** · Narrator B: **TBD**
Rehearsals: **TBD** and **TBD** (two slots, see §7)

This is the operational companion to `docs/pitch.md` and `docs/demo-mode.md`.
The demo is a laptop run: one Bun process, `DEMO_MODE=1`, no model calls, no
network. The only real artefact on screen is the UPFR policy and its citations;
the assembly, proposal, backers, intentions and money are seeded and labelled
demonstrative.

## 1. Run order (3:00 hard stop)

| Clock | Segment | Owner | Screen / action | Say (short) |
| --- | --- | --- | --- | --- |
| 0:00–0:15 | The moment | A | Slide 1: one real agenda page with a highlighted clause | "O adunare generală, 30 de pagini de limbaj juridic, și un termen de procurare care trece." |
| 0:15–0:40 | The gap + what Quorum does | A | Slide 2–3 | "Agenda apare târziu, e scrisă pentru juriști, iar artistul nu vede ce înseamnă pentru el. Quorum o traduce, citează pagina și strânge intenții private." |
| 0:40–1:28 | Member app | A | `/members` → assembly → item 1 → citation → intention → ballot guide → proxy preview | "Fiecare rezumat are citatul și pagina. Intenția mea rămâne privată; contează doar numărul agregat. Quorum nu ține voturi și nu primește procuri." |
| 1:28–1:33 | **Hand-off #1** | A → B | A steps back; B takes the keyboard | A: "Aici intervine întrebarea: ce se întâmplă cu banii care nu apar în raportări? B?" B: "Da — o piesă, toate upload-urile, o singură întrebare." |
| 1:33–2:32 | Tracking engine | B | Engine slide / grouped uploads → official vs copies → total → uncounted estimate → earnings card | "Oficial, reîncărcări, versuri, versiuni accelerate. Numerele sunt ilustrative; estimarea nu e o sumă confirmată de societate. Nu persistăm câștigurile." |
| 2:32–2:37 | **Hand-off #2** | B → A | B steps back; A closes the laptop lid or returns to the home screen | B: "Înapoi la întrebarea de la început." A: "Mulțumim." |
| 2:37–3:00 | Close + ask | A | Slide 8 | "Un pilot cu o societate și 50–100 de artiști. Dacă un artist înțelege agenda cu o săptămână înainte, decizia se schimbă." |

Rules for the clock:

- A visible timer counts **up** from 0:00 and is stopped at 3:00. Do not rely on
  the phone clock.
- At 2:45 the narrator says the closing sentence even if the engine screen is
  still open. The ask is the only thing that must be said.
- No new tab, no typing a question that is not in `data/demo/qa.json`, no live
  model call.

## 2. Device and network checklist

Before leaving for the venue:

- [ ] Laptop charged; charger in the bag; battery saver off.
- [ ] Bun 1.4+ installed; `bun --version` works offline.
- [ ] Repo on the demo commit; `git status` clean.
- [ ] Fresh database: `rm -rf /tmp/quorum-demo` before the first start.
- [ ] `bun run build` was run after the last content change (only needed for the
  compiled-binary path; the source path below is enough for the demo).
- [ ] One browser window, one profile, no extensions that cover forms.
- [ ] Tabs closed except the demo tab; notifications off; OS updates paused.
- [ ] Zoom 100–110%; window 1440×900 or larger; cursor highlight on if available.
- [ ] Screen recording tested (QuickTime/OBS), audio muted for the recording.
- [ ] Phone hotspot tested; laptop can also run fully offline.
- [ ] Backup screenshots in `docs/demo-evidence/2026-12-12/` open in a file
  manager, sorted by name, one keypress away.
- [ ] Backup slideshow `docs/demo-evidence/backup-demo.mp4` on the desktop, not
  only in the cloud; the narrated `backup-3min.mp4` is added once recorded at
  rehearsal (`docs/demo-video.md`).
- [ ] Presentation clicker paired (or use arrow keys).

At the venue, 10 minutes before:

- [ ] Start the server (§3) and leave it running.
- [ ] Open `/members` and hard-refresh once.
- [ ] Open the assembly and confirm the demo banner and three items.
- [ ] Turn Wi-Fi off, repeat the first three clicks, turn Wi-Fi back on.
- [ ] Confirm the timer is visible and reset to 0:00.

## 3. Offline `DEMO_MODE=1` run

```bash
cd <repo>
rm -rf /tmp/quorum-demo
PGLITE_DATA_DIR=/tmp/quorum-demo PORT=3000 NODE_ENV=development DEMO_MODE=1 \
  SENTRY_DSN= bun ./server.ts
```

Why source mode: the compiled binary cannot load PGlite's wasm assets, so the
binary needs `DATABASE_URL`. The demo laptop has no Postgres; `bun ./server.ts`
uses PGlite and the same code. See `docs/deploy.md`.

Verify before the audience arrives:

```bash
curl -s http://127.0.0.1:3000/api/health
# {"status":"ok","database":"pglite","demo":{"mode":true,...}}
```

- [ ] `demo.mode` is `true`.
- [ ] The assembly shows "Mod demo: conținut pre-generat".
- [ ] Each agenda card shows "Pre-generat pentru demo".
- [ ] Ask one cached question, e.g. "Cum se împarte suma pentru copie privată?";
  the answer has the "Pre-generat pentru demo" badge.
- [ ] Ask a question that is not cached; the demo-mode message appears, not a
  network error.
- [ ] Turn Wi-Fi off and repeat the click path; everything except external PDF
  links still works.

Do **not** set `LLM_*`, `ENGINE_API_URL`, `YOUTUBE_API_KEY` or `SENTRY_DSN` in the
demo shell. `DEMO_MODE=1` ignores the model anyway; unset variables make the
offline claim easy to defend.

## 4. Backup screenshots (shot list)

The generated set is in `docs/demo-evidence/2026-12-12/`. It was captured from
the source server with `DEMO_MODE=1` on 2026-12-12 at 1854×995, signed out and
signed in as a demo member ("Ana Demo"), plus the local demo operator. These are
desktop shots; a phone shot still needs a human (§9).

| File | Route / state | Use if… |
| --- | --- | --- |
| `00-home-signed-out.jpg` | `/members`, signed out | the live home screen does not load |
| `01-home-signed-in.jpg` | `/members`, joined as "Ana Demo" | the join flow fails or the session is lost |
| `02-assembly.jpg` | `/members/assemblies/upfr-aga-2026`, top | the assembly route fails |
| `03-citation.jpg` | same page, item 1, citation + intention | the PDF link or the item view fails — this is the key shot |
| `04-proposals.jpg` | `/members/proposals` | the proposals list fails |
| `05-proposal-detail.jpg` | `/members/proposals/youtube-monitoring` | backing/support interaction fails |
| `06-earnings.jpg` | `/members/earnings`, signed in | the engine/earnings card fails |
| `07-admin-overview.jpg` | `/admin`, operator signed in | someone asks "who approves this?" |
| `08-admin-review.jpg` | `/admin/review` | same, for the human-review story |
| `09-privacy.jpg` | `/members/privacy` | a privacy question comes up |

Screens still to capture on a phone (390×844) and at the venue:

1. `/members` signed out — banner + assembly card.
2. Assembly item 1 — citation block and "Vezi pagina 11 în PDF".
3. Earnings card — estimate badge + as-of date.
4. Admin review — the "Rezumat verificat" state.

Do not show a screenshot as if it were live. If you fall back, say "ecran de
rezervă" and keep the cursor off the browser chrome.

## 5. "If X fails → show Y"

| If this fails | Do this instead | Never do this |
| --- | --- | --- |
| Server does not start | Show `00-home-signed-out.jpg`, then `02-assembly.jpg`, then `03-citation.jpg`; narrate the path | Do not open the main checkout's dev server or a random localhost tab |
| `/members` is blank | Hard-refresh once; if still blank, use `00-home-signed-out.jpg` | Do not debug in front of the audience |
| Assembly route 404s | Use `02-assembly.jpg`; if asked, say the demo database was reset | Do not type a different assembly id |
| PDF citation link fails | Keep `03-citation.jpg` on screen; the quote and page number are visible | Do not open the live upfr.ro site and scroll |
| Join/session fails | Use `01-home-signed-in.jpg` and say "cont demonstrativ" | Do not claim a real account was created |
| Vote intention fails | Use `03-citation.jpg`; explain the private intention verbally | Do not say the vote was recorded |
| Proposals fail | Use `04-proposals.jpg` + `05-proposal-detail.jpg` | Do not claim real backers |
| Earnings/engine fails | Use `06-earnings.jpg`; say the numbers are illustrative | Do not present the estimate as confirmed money |
| Wi-Fi dies | Nothing changes: `DEMO_MODE=1` is offline. Continue | Do not restart the server to "fix" the network |
| Laptop dies | Play `docs/demo-evidence/backup-demo.mp4` (silent slideshow); if the narrated `backup-3min.mp4` exists, play that instead | Do not improvise the demo from slides alone |
| Timer runs past 2:45 | Skip to the close and the ask | Do not drop the ask |

## 6. Backing claims

Use `docs/demo-pack.md` for the source of every sentence. The short version:

- Policy claims: p. 11 §3.5.2, p. 12 §3.5.13/§3.5.15, p. 13 §4.1.1.
- The demo assembly is **not** the 27.04.2026 UPFR convocare.
- "Visele" permission is **to confirm in writing with Global Records**.
- Engine numbers are **illustrative**; earnings are estimates, not confirmed.

## 7. Two rehearsal slots

Both slots are on the demo laptop, with the real clicker, timer and recording.
Names/dates are placeholders until the team decides.

| Slot | When | Length | Who | What must happen | Evidence |
| --- | --- | --- | --- | --- | --- |
| Rehearsal 1 — full run | **TBD** — integration checkpoint 2, 15:30–16:00 on the hackathon day (`docs/hackathon-plan.md` §2) | 30 min | A, B, narrator, one reviewer | Two full 3:00 runs on the integrated build, one offline; reviewer writes down every stumble | `docs/demo-evidence/rehearsal-1.md`, screen recording |
| Rehearsal 2 — timed, recorded | **TBD** — after freeze, 17:00–17:30 on the hackathon day | 30 min | A, B | Two clean runs under 3:00 on the frozen build; record the backup video; capture the missing phone screenshots | `docs/demo-evidence/rehearsal-2.md`, `backup-3min.mp4` |

Timer protocol for each run:

1. Start the visible timer at 0:00 when A says the first sentence.
2. The reviewer calls the segment boundaries at 0:40, 1:28, 2:32, 2:37.
3. Stop at 3:00. If the ask is not said, the run fails even if the screens were
   perfect.
4. Run it twice back to back. The second run must be better; if not, cut a
   sentence, not a screen.

Rehearsal log (fill in; do not claim a rehearsal that did not happen):

| Date | Slot | Run | Duration | Hand-off 1 clean? | Hand-off 2 clean? | Ask said? | Offline? | Recording path | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| TBD | 1 | 1 | | | | | | | |
| TBD | 1 | 2 | | | | | | | |
| TBD | 2 | 1 | | | | | | | |
| TBD | 2 | 2 | | | | | | | |

## 8. Evidence checklist

Collect in `docs/demo-evidence/` (screenshots are already there for 2026-12-12):

- [ ] `2026-12-12/*.jpg` — desktop screenshot set, sha256 in `README.md`.
- [ ] Phone screenshots (4 shots listed in §4) — path `2026-12-12/phone/`.
- [ ] `rehearsal-1.md` — date, who, two run times, what broke, what changed.
- [ ] `rehearsal-2.md` — same, plus confirmation that the recorded run is under
  3:00.
- [ ] `backup-demo.mp4` — silent 27.4 s slideshow built from the screenshots;
  sha256 and regeneration in `docs/demo-video.md`. This is a static fallback,
  not a rehearsal recording.
- [ ] `backup-3min.mp4` — full recorded run, audio muted or clean; stored locally
  and in the team drive.
- [ ] `handoff-1.mp4` / `handoff-2.mp4` — optional 10-second clips of each
  hand-off for timing review.
- [ ] Timer screenshot from each rehearsal.
- [ ] Permission status note from `docs/demo-pack.md` pasted into the pitch
  notes, so nobody claims approval.

Screenshots and video are evidence, not decoration: if the file is not in the
folder, the rehearsal/recording did not happen for the purposes of EDI-28.

## 9. What still needs a human

- Two rehearsals with a timer and a reviewer (dates above are placeholders).
- Recording the narrated backup video and the phone screenshot set.
- Written permission from Global Records for "Visele".
- Confirming the real ISRC (or accepting the illustrative one on stage).
- One person assigned as demo driver and one as narrator.
