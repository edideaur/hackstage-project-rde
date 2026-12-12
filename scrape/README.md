# Members-list PDF → CSV scraper

`scrape-pdf-to-csv.ts` downloads a PDF table from a URL and converts it to
CSV. It handles the CREDIDAM "Membri Activi" list
(<https://credidam.ro/wp/wp-content/uploads/2026/08/Membri-Activi-1.pdf>)
and the UCMR-ADA members list
(<https://ucmr-ada.ro/wp-content/uploads/2026/10/Lista-membri-UCMR-ADA-la-01.10.2026.pdf>).
The column layout is auto-detected geometrically (sequential first column +
repeated header block), so re-issued lists — and lists with a different
column layout — work without code changes.

## Usage

```sh
cd scrape
bun install          # or: npm install

bun run scrape-pdf-to-csv.ts <pdf-url> [-o output.csv] [--delimiter ,] [--no-bom] [--quiet]
```

Example:

```sh
bun run scrape-pdf-to-csv.ts https://credidam.ro/wp/wp-content/uploads/2026/08/Membri-Activi-1.pdf
# -> ./Membri-Activi-1.csv  (16967 rows from the 2026-08 list)

bun run scrape-pdf-to-csv.ts https://ucmr-ada.ro/wp-content/uploads/2026/10/Lista-membri-UCMR-ADA-la-01.10.2026.pdf
# -> ./Lista-membri-UCMR-ADA-la-01.10.2026.csv  (10745 rows)
```

For HTML members pages (WordPress/Elementor loop grids), use
`scrape-webpage-to-csv.ts` instead:

```sh
bun run scrape-webpage-to-csv.ts https://upfr.ro/membrii-upfr/
# -> ./membrii-upfr.csv  (327 rows: Nr | Nume / Denumire | Statut | Link | Logo)
# Options: --post-type <slug>  --rest-base <url>   (see --help)
```

It discovers the loop post type from the page HTML, then pulls every post
from the WP REST API (`/wp/v2/<type>?orderby=title&order=asc&_embed=1` — the
order the page renders), mapping the category slugs to the displayed
status (`membri` → Membru, `producator-independent` → Nemembru for UPFR)
and taking the logo URL from the featured media.

## Merged cross-referenced CSV

`merge-members-csv.ts` unions the three lists into `membri-unificati.csv`
(one row per person, sorted by folded name):

```sh
bun run merge-members-csv.ts   # inputs default to the three CSVs next to the script
# -> ./membri-unificati.csv  (24327 rows from 16967 + 10745 + 327 source rows)
```

Columns: `Nr, NumeComplet, Pseudonim, Tip, Surse, CREDIDAM_NrCRD,
CREDIDAM_DataMembru, CREDIDAM_DataRevocare1/2, CREDIDAM_DataRedobandire1/2,
UCMR_Nr, UCMR_AnulMembru, UCMR_Calitate, UPFR_Nr, UPFR_Statut, UPFR_Link,
UPFR_Logo, MetodaPotrivire, Observatii`. Every source row is preserved
exactly once; duplicates within a source are joined with `;` and flagged
in `Observatii`.

Matching is by folded name (diacritic-stripped, upper-case) in stages —
exact, compact, token-reordered, legal-form-stripped (`SRL`, `SA`, …),
guarded pseudonym, then two strict unique-candidate partial rules
(surname-prefix + given-name subsequence for persons; subsequence for
company names) — recorded per row in `MetodaPotrivire` (partial matches
are marked `Parțial — …` for review). Current result: 3,474 people appear
in more than one source (2,898 by exact name), 20,761 in a single source
only. `Tip` (Persoană fizică / Companie) is a documented heuristic, not
source data.

The script also runs under Node ≥ 24 (`node scrape-pdf-to-csv.ts <url>`),
and accepts a local `.pdf` path instead of a URL for offline testing.

| Option | Meaning |
| --- | --- |
| `-o, --out <file>` | Output path (default: `<pdf-basename>.csv` in the current directory) |
| `--delimiter <char>` | Field delimiter, default `,` (use `;` for ro-RO Excel) |
| `--no-bom` | Don't write a UTF-8 BOM (default: BOM written, so Excel shows ș/ț/ă correctly) |
| `--quiet` | Suppress progress output |

## Output columns

Detected from the repeated header row of the PDF. For the two lists above:

CREDIDAM (`Membri-Activi-1.csv`):

1. `NrCRD`
2. `Nume`
3. `Prenume`
4. `Pseudonim/Nume de scena`
5. `Data la care a devenit membru`
6. `Data cerere revocare mandat acordat CREDIDAM`
7. `Data solicitare redobandire calitate membru CREDIDAM`
8. `Data cerere revocare mandat acordat CREDIDAM - 2`
9. `Data solicitare redobandire calitate membru CREDIDAM - 2`

UCMR-ADA (`Lista-membri-UCMR-ADA-la-01.10.2026.csv`):

1. `Nr. Crt`
2. `Anul la care a devenit membru`
3. `Nume / Denumire`
4. `Calitate`

Dates/years are kept verbatim (`dd.mm.yyyy` / `yyyy`); empty cells stay
empty. Fields containing the delimiter, quotes or newlines are quoted per
RFC 4180.

## How it works

- Text and positions are extracted with [pdfjs-dist](https://www.npmjs.com/package/pdfjs-dist)
  (legacy Node/Bun build) — the source PDFs have an embedded text layer, so
  no OCR is involved and Romanian diacritics are preserved.
- The first column is found geometrically (leftmost column of integers
  increasing by exactly 1 per row), and the header is the block of
  contiguous lines above the first row; its lines are clustered by
  horizontal centre into columns. Boundaries next to a left-aligned
  column are anchored to that column's exact text-start x, so short
  values (CREDIDAM prenume `Al`, `Ion`, …) and wide values (UCMR-ADA
  names whose centres pass the midpoint) are not misassigned. If
  detection fails, a fallback layout measured from `Membri-Activi-1.pdf`
  is used.
- Each page's rows are anchored on the integer values in the first
  column below that page's header block; items on the same baseline (or
  a wrapped line just below it) are grouped into that row and assigned
  to columns by centre x. The repeated header, page title and footer
  are excluded this way.
- The script warns if first-column numbers are missing/duplicated, a
  header cannot be found, or the input is not a PDF.

Assumptions: a sequential row-number first column, header repeated on
every page, one text line per row (wrapped lines are handled, multi-line
overflow beyond one extra line is not).

## Type check

```sh
bun run typecheck   # tsc --noEmit
```
