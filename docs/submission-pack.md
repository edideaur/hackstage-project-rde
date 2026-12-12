# Proposal submission pack (EDI-68)

When a member proposal reaches the statutory backing threshold, the proposer can download a pack to send to the society. Quorum prepares the documents; the member sends them. The app records **"prepared"**, never "submitted", and never claims the society received or accepted the proposal.

## Threshold per society, with a citation

The threshold is a statutory value per society, kept in `src/server/society-requirements.ts`. It is **not** read from `proposal.threshold`: that column exists for sample data only.

`getSocietyRequirements(societyId)` returns one entry per society (UPFR, UCMR-ADA, CREDIDAM, and an all-placeholder fallback). Each entry carries:

- `threshold` — `null` until copied from the statute;
- `thresholdCitation` — `{document: <document.id>, page, quote}`, the quote copied verbatim from that page;
- `submissionChecklist` — one item per requirement, each with `required` and `confirmed`;
- `deadlineNote` and `coverLetterFormat`, both with a `confirmed` flag.

**Nothing in the registry is official today.** Every society is `threshold: null`, has no citation, and every checklist item, deadline and cover-letter format is marked "de confirmat din statut" (`PLACEHOLDER`). A number is only shown to a member as statutory when `resolveThreshold` returns `confirmed`, which requires the quote to appear on the cited page of an ingested document (`verifyCitation`, same normalisation as the admin summary review). Missing citation or an unverifiable quote yields `unverified`: the number is then labelled a working assumption, not an official value.

The seeded demo proposal has `threshold = 20` and `is_sample = true`. Its page labels that number "prag demonstrativ" and states that the real UPFR statutory threshold is to be confirmed; the pack ignores it entirely, so the demo can only ever produce a preview.

### Sources to fill in

Per society, the source is its statute (or internal regulation) ingested as a `document` of type `statute` with page-anchored `chunk` rows, the same way the UPFR policy is ingested in `docs/ingestion.md`. The ingest script is UPFR-policy specific today; a statute needs the same treatment. Do not put a number, quote or checklist in the registry from memory, a press article or a template: only from the ingested statute page, with the quote copied verbatim, and only then set `confirmed: true`.

## What is in the pack

`GET /api/member/proposals/pack?id=<proposalId>` (proposer only, member session) returns a ZIP (stored, not compressed) **only when the pack is ready**:

| File | Content |
| --- | --- |
| `00-CITESTE-MAI-INTAI.txt` | Status (ready or preview), pack version, contents, reminder that Quorum does not submit |
| `01-scrisoare-de-insotire.pdf` | Cover letter in the society's format (generic model until confirmed), also available alone with `&format=cover` |
| `02-propunere.pdf` / `.md` | Title, requested action, summary, rationale, sources |
| `03-sustinatori.pdf` / `.md` | Backers who opted in by name (`backing.named = true`) plus the anonymous total |
| `04-lista-de-verificare.pdf` / `.md` | Checklist of what the society requires, threshold, deadline |

`&format=json` returns the status the UI shows: pack version, readiness, threshold state and citation, counts, checklist, deadline note, cover-letter confirmation and the last "prepared" record.

Anonymous backers are only counted. Their names are never selected from the database, so they cannot appear in any file. Quorum does not verify that backers are members of the society; the cover letter and the backers list say so. The cover letter names no backer at all; only Annex 2 lists opted-in names.

## Ready vs preview, and the download gate

A pack is **ready** only if the society's threshold is a number, its citation is found verbatim on the cited page of an ingested document, and the proposal has at least that many backers. In every other case (threshold unknown, citation missing or unverifiable, below threshold) the pack is a **preview**:

- `GET ...&format=zip|cover` answers **409** with the readiness and the reasons — no file is served;
- `POST .../pack/prepared` answers **409** and writes nothing;
- the page still shows progress, the checklist, the deadline and the unverified-threshold disclaimer, so the proposer can see what is missing.

The UI's "Descarcă pachetul" and "Marchează ca pregătit" buttons are enabled only for a ready pack.

## Pack versioning

`PACK_VERSION` in `src/server/submission-pack.ts` is written into every "prepared" row (`proposal_pack.pack_version`), the audit detail, the status JSON and `00-CITESTE-MAI-INTAI.txt`. Bump it when the pack layout or the wording of a prepared document changes, so a record points to the exact pack the member downloaded. The current version is **1**.

## Recording "prepared", not "submitted"

`POST /api/member/proposals/pack/prepared` with `{"proposalId": "..."}` inserts a `proposal_pack` row (`prepared_by`, `prepared_at`, `pack_version`, `backers_total`, `named_backer_ids`: ids only, no names) and an `audit_log` row (`proposal.pack.prepared`, detail lists the named backer ids and the pack version) in one statement. Every ZIP download also writes `proposal.pack.downloaded` with the same id list, because the ZIP contains the names.

There is no "submitted" status anywhere in the app or the schema. A prepared record means the proposer generated and marked the pack; it does **not** mean the society received, registered or accepted it. Only the society can confirm that, and Quorum does not model it.

## What is never stored

- **The PDF/ZIP files.** They are built per request in memory and returned as a download; nothing is written to disk or object storage.
- **Backer names in pack records.** `proposal_pack.named_backer_ids` and the audit detail hold member ids only; names are joined from `member` when a pack is generated. Deleting a member account stops future packs from naming them; an id may remain in earlier snapshots.
- **Anonymous backers' identities.** They are counted, never joined.
- **A submission or acceptance receipt.** The app has no field, status or audit action for it.

## PDF font

PDFs embed DejaVu Sans (`assets/fonts/DejaVuSans.ttf`, `DejaVuSans-Bold.ttf`, licence in `assets/fonts/DejaVu-LICENSE.txt`) through `pdf-lib` and `@pdf-lib/fontkit`, so Romanian diacritics (ă â î ș ț) render. Pages are A4; long words and URLs break across lines. The files come from the `dejavu-fonts-ttf` npm package (2.37.3, free licence allowing redistribution) and are imported with `with {type: 'file'}` so `bun build --compile` embeds them.

## Local testing: the proposer

The seeded demo proposal has `proposer_id` set to the sample member `demo-proposer`, which cannot sign in. To try it locally, create a member session (`POST /api/member/session`), stop the server, point `proposal.proposer_id` at that member with a one-off SQL update on your local database, restart, and call the endpoints with that session cookie. The tests do the same with an in-memory database and never relax the proposer-only rule.
