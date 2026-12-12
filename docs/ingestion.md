# Document ingestion

## UPFR distribution policy

```bash
bun run ingest:upfr                 # ingest data/documents/upfr-politica-2026.pdf
bun run ingest:upfr --download      # fetch the public PDF from upfr.ro first
bun run ingest:upfr --force         # re-ingest even if the hash is unchanged
bun run ingest:upfr --search youtube  # keyword search (accent-insensitive) with page links
```

What it does:

1. Reads (or downloads) the PDF and computes its sha256.
2. If the `document` row already has that hash and indexed chunks, it stops: re-running never duplicates.
3. Extracts text per page with `pdfjs-dist`, drops the letterhead and "pagina X din N" lines, and splits at numbered clauses (`3.5.2.`). A chunk never crosses a page, so every chunk maps to a PDF page. Chunk ids are `upfr-policy-2026-pNN-cNN`.
4. Upserts the `document` row (public `source_url`, `file_path`, `sha256`) and its chunks, then removes any other chunks of that document (including the hand-written fallback chunks in `seed.ts`, which are not re-added once real chunks exist).
5. Checks that every citation on the seeded agenda items is still found verbatim in the extracted text and exits non-zero if not, because the admin review screen blocks approval of such summaries.

The default local database (PGlite) allows one process at a time, so stop the dev server first. With `DATABASE_URL` set, no such restriction applies.

## Scanned PDFs (OCR path)

The script requires a text layer. If a page has almost no text, it warns; if no page has text, it stops. For a scanned file:

1. Run OCR to add a text layer, for example `ocrmypdf --language ron --deskew input.pdf data/documents/<name>.pdf` (Tesseract with the Romanian language pack).
2. Check the result with `pdftotext` or by opening the PDF and selecting text.
3. Re-run the ingest script on the OCR'd file. Page numbers are preserved, so citation links (`#page=N`) still point at the original document's pages.
4. Spot-check OCR errors in any quote before approving a summary: the verbatim check compares against the OCR text, not the original image.
