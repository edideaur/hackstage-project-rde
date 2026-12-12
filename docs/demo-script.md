# Demo script (about 5 minutes)

Everything on this path is sample data and says so. Say it out loud once at the start: "The assembly, the proposal, the backers and the amounts are demonstrative. The policy text and its citations are real."

## Before you start

```bash
PGLITE_DATA_DIR=/tmp/quorum-demo PORT=3000 NODE_ENV=development bun ./server.ts
```

- Use a fresh `PGLITE_DATA_DIR` (or delete the old one) so the sample assembly date is computed from today. It is always about 90 days away, with the proxy deadline 7 days and the proposal deadline 28 days before it. A database that is already running keeps its dates until the proxy deadline passes, then they move forward on the next start.
- Optional: `bun run ingest:upfr` (server stopped first) replaces the built-in policy excerpts with the full PDF, page by page. The citations stay valid.
- Open `/members` signed out.

## Click path

| # | Screen | Do | The audience should see | Point out |
|---|--------|----|-------------------------|-----------|
| 1 | Home `/members` (signed out) | Scroll once. | Banner "Prototip pentru hackathon", an upcoming assembly card, an open proposal card, three societies, the earnings teaser. Nothing is empty. | Banner says the assembly, proposal, backings, intentions and amounts are demonstrative. Badge **Demonstrativ** on the assembly and proposal cards. "Poți citi totul și fără cont." |
| 2 | "Deschide agenda" → `/members/assemblies/upfr-aga-2026` | Scroll through the three points. | Title "…(demonstrativă)", yellow banner "Agendă demonstrativă", date, place, proxy and proposal deadlines, three items each with a short summary, "Ce înseamnă pentru tine", and a quoted sentence with a link to the PDF page. | Place says "Loc demonstrativ … de confirmat". Date is sample, not an official notice. Quote links open the real UPFR policy on the cited page. |
| 3 | Agenda item | Switch "Perspectiva" (performer / songwriter / producer). Click "Explică mai mult". | The impact text changes per member type. The long explanation appears. Wording is descriptive ("Politica prevede…"), never advice. | "Rezumat verificat": every quote is checked word for word against the page. |
| 4 | "Intră în cont" → `/members/join` | Type any name, tick UPFR, accept, "Intră în cont". | Back on home, now "Salut, <name>" and "Societățile tale". | Prototype account, no SMS or password. Quorum does not vote and holds no proxies. |
| 5 | Back on the assembly, an item | Press "Pentru" / "Împotrivă" / "Abținere". | Your choice is highlighted. Under it: "Numărătoare anonimă: 5 pentru · 3 împotrivă · sub 3 abținere … Cifrele sunt demonstrative." | Counts under 3 are hidden. Your own choice stays private. The sentence "nu este un vot oficial". Counts are labelled demonstrative. |
| 6 | Same page, bottom | Optional: "Printează ghidul". | A one-page A4 guide with the three items, your choices and note space. | Guide header says "agendă demonstrativă". |
| 7 | `/members/proposals` | Open it from the menu. | One open proposal "Adoptă monitorizarea independentă pe YouTube", 8 backers, a threshold of 20. | Badge **Demonstrativ**. Label "prag demonstrativ". The note says the real UPFR statute threshold is still to be confirmed. |
| 8 | "Citește propunerea" → `/members/proposals/youtube-monitoring` | Read "De ce" and "Surse". | Rationale, the policy as source, "Propusă de Echipa Quorum (demonstrativ)", threshold status. | Banner "Propunere demonstrativă". Backing is a public signal, not an official vote. |
| 9 | Same page | Tick or leave "Vreau să apar ca susținător", press "Susțin propunerea". | Counter goes from 8 to 9 and the button becomes "Retrage susținerea". | Anonymous by default. Your name appears only if you tick the box. Demo backers are not people and cannot sign in. |
| 10 | `/members/earnings` | Open it from the home teaser. | Warning banner "Date demonstrative", total 2.510 RON, three rows "Piesa demonstrativă", badge **Demonstrativ**, "Ultima actualizare" is today. | Figures are a mock until the tracking engine is connected. Not confirmed by any society. |
| 11 | `/members/privacy` | Optional close. | What is stored and what Quorum never does. | Account can be deleted at any time. |

## The "demonstrativ" labels, in one list

- Home: banner text and badges on the assembly and proposal cards.
- Assemblies list and assembly page: title suffix "(demonstrativă)", badge, banner, place.
- Counts under each agenda item: "Cifrele sunt demonstrative."
- Ballot guide: "agendă demonstrativă".
- Proposals list and detail: badge, banner, "prag demonstrativ", proposer "Echipa Quorum (demonstrativ)".
- Earnings: banner, badge and song names "Piesa demonstrativă".

## What is real and what is not

- Real: the UPFR distribution policy (PDF from upfr.ro) and the quoted sentences with their page numbers.
- Sample: the assembly (date, place, deadlines), the proposal and its threshold, the 12 demo members and their backings and vote intentions, the earnings figures.
- Not claimed anywhere: that UPFR has convened this assembly, or what the statute threshold is.
