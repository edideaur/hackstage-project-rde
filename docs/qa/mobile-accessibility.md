# Mobile accessibility QA checklist

Repeat after any change to the member screens. Record the browser, date and
viewport in the table. Do not check an item without looking at the result.

## Setup

- [ ] `bunx tsc --noEmit`
- [ ] `bun run build`
- [ ] `bunx astryx doctor --built .` → 0 fail, 0 warn
- [ ] `bun test src/app/members/accessibility.test.ts`
- [ ] Start the build on a non-3000 port, e.g. `PORT=3100 PGLITE_DATA_DIR=/tmp/opencode/g30-db ./dist/gallery`
- [ ] Open a private tab; never reuse the main checkout dev server on port 3000

## 360 × 640 and 390 × 844, touch emulation

- [ ] `/members` — no horizontal scroll; top cards wrap to at most two rows
- [ ] `/members/assemblies/upfr-aga-2026` — no horizontal scroll; vote radios fit
- [ ] `/members/proposals/youtube-monitoring` — no horizontal scroll
- [ ] `/members/join` — no horizontal scroll; name field is at least 44 px high;
      focused input text is at least 16 px (no iOS zoom)
- [ ] `/members/privacy` — long paragraphs wrap, no clipped text
- [ ] `/members/societies` — cards wrap to at most two rows
- [ ] `/members/earnings` — the three stat cards wrap to at most two rows
- [ ] Tap “Salt la conținut”, every nav item and every primary button; each
      reaches its target without hitting a neighbour

## Desktop keyboard pass (794 and 1208 px)

- [ ] First Tab reaches “Salt la conținut”
- [ ] Focus ring is visible on links, buttons, radios, inputs and the checkbox
- [ ] `aria-current="page"` is present on the selected sidebar item
- [ ] Assembly vote controls work with arrow keys and save on change
- [ ] Proposal backing and withdrawal announce success/error
- [ ] No focus trap outside dialogs/drawers

## Modes and motion

- [ ] Theme is dark-only; confirm no light-mode selector claims otherwise
- [ ] Emulate `prefers-reduced-motion: reduce`; transitions are 0 s
- [ ] Emulate 320 px width (200% zoom pressure); no horizontal scroll

## Printing

- [ ] Assembly “Printează ghidul” hides the app and lays out only the A4 sheet
- [ ] Print sheet keeps black text on white paper

## Visual evidence

- [ ] `docs/qa/screenshots/home-390.png`
- [ ] `docs/qa/screenshots/assembly-390.png`
- [ ] `docs/qa/screenshots/proposal-390.png`
- [ ] `docs/qa/screenshots/join-390.png`

## Sign-off table

| Date | Browser | Viewports | Doctor | Notes |
| --- | --- | --- | --- | --- |
| 2026-12-12 | Chromium-family via browse automation | 360×640, 390×844, 320×568, 794×900, 1208×900 | 28 pass / 0 warn / 0 fail | EDI-30 |
