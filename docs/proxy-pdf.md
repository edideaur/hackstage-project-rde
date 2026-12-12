# Proxy PDFs (EDI-52)

A member can download a filled, printable proxy for an assembly, sign it and send it to their holder
(mandatar) themselves. Quorum never receives the signed file.

## Status of the templates

The societies' official proxy forms have **not** been obtained or confirmed. Until they are, every
society uses an orientative layout that is clearly marked as such:

- `isOfficialTemplate: false` on each template in `src/server/proxy-templates.ts`.
- A footer on every page: "Model orientativ, verifică formularul oficial al societății", followed
  by the template id and `templateVersion`.
- The page copy and the PDF both tell the member to check the society's official form.

Do not remove the footer or flip `isOfficialTemplate` for wording we wrote ourselves.

### Per-society layouts

Each society has its own entry and version. The field list is what we believe the society asks for;
it has not been checked against an official form, so the PDF prints the extra fields as blanks.

| Society | Template id | Version | Fields specific to the layout | Official status |
| --- | --- | --- | --- | --- |
| UPFR | `upfr` | `2026-12-orientativ-2` | Producer capacity, producer registration number, administered phonograms, producer declaration | Not obtained, not confirmed |
| UCMR-ADA | `ucmr-ada` | `2026-12-orientativ-2` | Author/composer/lyricist capacity, administered repertoire, stage name, repertoire declaration | Not obtained, not confirmed |
| CREDIDAM | `credidam` | `2026-12-orientativ-2` | Performer capacity, artist category/instrument, administered recordings, performer declaration | Not obtained, not confirmed |

All three share: society name and full name, member name and number (when present), assembly title,
date, place and proxy deadline, holder name, mandate scope (all agenda points, with per-point vote
instructions), signature/date line and the "what to do next" instructions. A society without its own
entry falls back to `genericProxyTemplate` (`generic`).

## Endpoint

`POST /api/member/proxy/pdf` (member session cookie, `Content-Type: application/json`)

```json
{
  "assemblyId": "upfr-aga-2026",
  "society": "UPFR",
  "holderName": "Ioana Popescu",
  "instructions": {"<agendaItemId>": "for | against | abstain | none"},
  "keepCopy": false
}
```

- Returns `application/pdf` with `Content-Disposition: attachment`, `Cache-Control: no-store` and
  `X-Proxy-Template-Version` / `X-Proxy-Template-Official` headers.
- `society` is optional (id or name); when sent it must match the assembly's society.
- The member must belong to the assembly's society (`membership` row); otherwise the endpoint returns
  `403`. An unknown assembly is `404`, a cancelled assembly is `409`.
- Holder name: 2 to 100 characters. Agenda points must belong to the assembly (approved items only).
  At most 30 points; titles longer than 140 characters are clipped on the PDF.
- Errors are JSON `{message}` in Romanian. Nothing from the request is logged.
- At most 20 proxy-PDF requests per member per hour (in memory, per process). Over the limit returns
  `429` with `Retry-After`; malformed requests count too, because the gate runs before validation.
- The PDF is built in memory and streamed back. It is not written to disk or the database.
- `keepCopy: true` only upserts the existing unsigned prepared record (`proxy_form`: holder name and
  vote choices), exactly like the "Pregătește formularul" button. The default is `false`.

## Layout

A4 (595.28 x 841.89 pt), 50 pt margins, one page for a normal agenda. If the content overflows, the
renderer retries at smaller type sizes and never produces more than 2 pages. Missing profile values
(no member number, no name) print as dotted lines to fill in by hand. The member's ID number is never
collected; the form always leaves it to be written by hand.

The "what to do next" steps (verify, sign, send to the holder by the deadline, keep a copy) live in
`src/shared/proxy-instructions.ts` and are used both on the page and in the PDF.

## What is stored

- Stored, and only when the member ticks "Păstrează în contul meu o copie nesemnată": one
  `proxy_form` row per member and assembly with the holder name and the unsigned vote choices
  (`for`, `against`, `abstain`). This is the same record the "Pregătește formularul" button writes.
- Never stored: the generated PDF bytes, a signed proxy, a scan/photo of the signature, the member's
  ID number/CNP, or any log line containing the member's or holder's name. The response is
  `Cache-Control: no-store` and the endpoint does not write the document to disk.
- The member's name and member number come from the signed-in account; the request cannot supply
  another member's identity.

## Delivery tracking (EDI-46)

After the form is prepared, the member can mark **„Am trimis procura”** and create a one-time
link for the holder to confirm being designated. This adds a small `proxy_delivery` row (state,
timestamps and a token hash), never the signed PDF. See [`proxy-delivery.md`](./proxy-delivery.md)
for the states, token rules, retention and the exact claims Quorum does and does not make.

## Tests

`src/server/proxy-pdf.test.ts` (no network): a PDF per society (A4, one page, embedded font, the
society's own field labels), diacritics read back with `pdfjs-dist`, long names and agenda titles
wrap inside the margins, a maximal agenda stays within 2 pages, request validation, member-only
access, the membership/society check, rate limiting, and the endpoint storing nothing unless
`keepCopy` is set.

## Adding or replacing a layout

A layout is data, not code. See `ProxyTemplate` in `src/server/proxy-templates.ts`.

1. Obtain the society's official form and note where it came from and the date you confirmed it is
   current.
2. Add or edit an entry in `proxyTemplates` (keyed by the society id). Describe the page as `blocks`:
   `title`, `subtitle`, `heading`, `facts` (label/value rows), `paragraph`, `votes`, `signature`,
   `instructions`.
3. Text may use placeholders: `{{memberName}}`, `{{memberNumber}}`, `{{holderName}}`,
   `{{societyName}}`, `{{societyFullName}}`, `{{assemblyTitle}}`, `{{assemblyDate}}`,
   `{{assemblyPlace}}`, `{{proxyDeadline}}`, `{{holderLimitNote}}`. `{{}}` prints a line to fill in.
   A missing value prints a dotted line.
4. Set `officialSource: {url, confirmedOn}` and `isOfficialTemplate: true`, set `footerNote: null`,
   and bump `templateVersion` (any wording change needs a new version).
5. If the official form needs a block the renderer does not have, add a block kind in
   `TemplateBlock` and a `case` in `drawBlock` in `src/server/proxy-pdf.ts`.
6. Run `bun test src/server/proxy-pdf.test.ts`. If the official form is a fillable PDF instead,
   fill it with `pdf-lib` in a new function next to `renderProxyPdf` and select it by template id;
   keep the same endpoint and the same no-storage rule.

## Fonts

The PDF embeds DejaVu Sans and DejaVu Sans Bold (subsets) through `@pdf-lib/fontkit`, so Romanian
letters render in both forms, comma-below (ș ț) and cedilla (ş ţ), with ă â î. The TTF files are
vendored in `assets/fonts/` and loaded with `import ... with {type: 'file'}`, so builds, including
`bun build --compile`, do not depend on `node_modules`.

DejaVu Fonts are derived from Bitstream Vera. Copyright (c) 2003 Bitstream, Inc.; DejaVu changes
are public domain. The license permits free use, copying and redistribution with the notice;
see `assets/fonts/DejaVu-LICENSE.txt`. Source: the `dejavu-fonts-ttf` npm package, version 2.37.3.
Characters missing from the font are printed as `?` rather than breaking the PDF.

## Tests

`src/server/proxy-pdf.test.ts` (no network): a PDF per society (A4, one page, embedded font),
diacritics read back with `pdfjs-dist`, long names wrap inside the margins, a maximal agenda stays
within 2 pages, request validation, and the endpoint stores nothing unless `keepCopy` is set.
