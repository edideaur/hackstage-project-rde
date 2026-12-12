# Proposal submission pack (EDI-68)

When a member proposal reaches the statutory backing threshold, the proposer can download a pack to send to the society. Quorum prepares the documents; the member sends them. The app records **"prepared"**, never "submitted".

## What is in the pack

`GET /api/member/proposals/pack?id=<proposalId>` (proposer only, member session) returns a ZIP (stored, not compressed):

| File | Content |
| --- | --- |
| `00-CITESTE-MAI-INTAI.txt` | Status (ready or preview), contents, reminder that Quorum does not submit |
| `01-scrisoare-de-insotire.pdf` | Cover letter (Romanian), also available alone with `&format=cover` |
| `02-propunere.pdf` / `.md` | Title, summary, rationale, sources |
| `03-sustinatori.pdf` / `.md` | Backers who opted in by name (`backing.named = true`) plus the anonymous total |
| `04-lista-de-verificare.pdf` / `.md` | Checklist, threshold, deadline |

`&format=json` returns the status the UI shows (readiness, threshold, checklist, deadline, counts, last "prepared").

Anonymous backers are only counted. Their names are never selected from the database, so they cannot appear in any file. Quorum does not verify that backers are members of the society; the cover letter and the backers list say so.

## Ready vs preview

A pack is **ready** only if the society's threshold is a number, its citation is found verbatim on the cited page of an ingested document, and the proposal has at least that many backers. In every other case (threshold unknown, citation missing or unverifiable, below threshold) the pack is a **preview**: every file name starts with `PREVIZUALIZARE-`, every document carries a warning banner, `X-Pack-Status: preview` is sent, and `POST .../pack/prepared` answers 409.

`proposal.threshold` (the per-proposal column) is deliberately ignored for readiness: the threshold is a statutory value per society, kept in `src/server/society-requirements.ts`.

## Recording "prepared"

`POST /api/member/proposals/pack/prepared` with `{"proposalId": "..."}` inserts a `proposal_pack` row (`prepared_by`, `prepared_at`, `backers_total`, `named_backer_ids`: ids only, no names) and an `audit_log` row (`proposal_pack.prepared`, detail lists the named backer ids) in one statement. Every ZIP download also writes `proposal_pack.downloaded` with the same id list, because the ZIP contains the names. Names are resolved from `member` when the pack is generated, not copied into either table. Deleting a member account removes the member row; the id may remain in earlier snapshots.

## Filling in a society's real requirements

`src/server/society-requirements.ts` currently holds placeholders only: `threshold: null`, no citation, checklist items marked `confirmed: false`, deadline and cover-letter text marked "de confirmat din statut". Nothing there is official. To fill a society in:

1. Ingest the statute as a `document` (type `statute`) with page-anchored `chunk` rows, the way `docs/ingestion.md` describes for the UPFR policy (the ingest script is UPFR-policy specific today; the statute needs the same treatment).
2. Set `threshold` and `thresholdCitation: {document: <document.id>, page, quote}`; copy the quote verbatim from that page. `verifyCitation` uses the same normalisation as the admin summary review.
3. Replace checklist items, `deadlineNote` and `coverLetterFormat` with the statute's wording and set `confirmed: true` per item. The per-assembly proposal deadline (`assembly.proposal_deadline`) is shown next to the note when present.

## PDF font

PDFs embed DejaVu Sans (`assets/fonts/DejaVuSans.ttf`, `DejaVuSans-Bold.ttf`, licence in `assets/fonts/DejaVu-LICENSE.txt`) through `pdf-lib` and `@pdf-lib/fontkit`, so Romanian diacritics (ă â î ș ț) render. The files come from the `dejavu-fonts-ttf` npm package (2.37.3, free licence allowing redistribution) and are imported with `with {type: 'file'}` so `bun build --compile` embeds them.

## Local testing: the proposer

The seeded demo proposal has `proposer_id NULL`, so nobody can open its pack (the proposer-only rule is not relaxed). To try it locally, create a member session (`POST /api/member/session`), stop the server, set `proposal.proposer_id` to that member id with a one-off SQL update on your local database, restart, and call the endpoints with that session cookie. The tests do the same with an in-memory database and never touch the endpoint rules.
