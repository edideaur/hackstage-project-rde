# Accessibility and mobile QA — member space

Issue: **EDI-30 — Mobile accessibility and design QA (Astryx doctor)**

Scope: the member screens in `src/app/members` plus the shared `Grid` layouts in
`src/app/quorum`. Login card, gallery-gothic theme sources and `plan.md` are out of
scope and were not modified.

## How this was checked

- Astryx 0.7.23, React 19, Bun 1.4.5, TypeScript 6.
- Theme: `gallery-gothic` — **dark mode only** (`themeModes` is `dark`). A light
  mode is not supported by this theme, so there is no light-mode pair to test.
- The app was built with `bun run build` and served from this worktree on port
  3100 (never the main checkout on port 3000).
- A real Chromium-family browser, connected through the browse automation, was
  used at 360×640, 390×844, 320×568 (reflow/zoom check) and 794/1208 desktop
  widths. No screenshot was fabricated.

## Viewports used

| Viewport | Purpose |
| --- | --- |
| 390 × 844 | iPhone-class portrait; screenshots for the issue |
| 360 × 640 | Small Android-class portrait |
| 320 × 568 | Reflow at narrow CSS width, equivalent to the layout pressure of 200% zoom |
| 794 × 900 | Desktop with side navigation; top card grids must not stack |
| 1208 × 900 | Wide desktop; 900 px content width |

## Checklist and result

| Check | Result | Evidence |
| --- | --- | --- |
| No horizontal scroll at 360 and 390 | Pass | `scrollWidth === clientWidth` on home, assembly, proposal, join, privacy, societies, assemblies and proposals |
| No horizontal scroll at 320 CSS px | Pass | Same eight screens; one proposal card paints 3 px past the viewport but the document does not scroll |
| Text readable at 200% zoom | Pass | All screen widths use rem-based tokens; tested at 320 CSS px with no clipped text or fixed-height containers |
| Tap targets ≥ 44 px | Pass | Astryx Core writes coarse-pointer hit insets; measured 6 px per side on a 32 px button → 44 px effective target. Text inputs get `controlStyle` min height of `var(--spacing-11)` (44 px) |
| Inputs have labels | Pass | Every `TextInput`, `TextArea`, `Selector`, `RadioList` and `CheckboxInput` has a visible `label`; placeholders are supplemental |
| Vote choices are not colour-only | Pass | Assembly choices are a native `RadioList` (radio dot + text), and the saved choice is repeated as text: “Alegerea ta: …” |
| Keyboard navigation | Pass | Skip link is first; side navigation items are links; `aria-current="page"` is set on the selected item; focus ring is 2 px solid and visible on every tab stop |
| Async results/errors announced | Pass | Error banners use `role="alert"`; success/notice banners, loading text, vote confirmation, counts and proxy preview use `role="status"` |
| Connected controls do not rely on colour | Pass | Status badges show text, not only a tone; selected side-nav item also has `aria-current`; vote selection is textual |
| `prefers-reduced-motion` | Pass | Emulated `reduce`: button `transitionDuration` and `animationDuration` resolve to `0s`; Astryx Core owns this |
| Contrast | Pass | Secondary text on card surface 7.79:1, secondary on muted surface 6.75:1, body text 16.3:1, status badge pairs 5.69:1 and 6.56:1, focus outline 16.3:1 |
| Sticky bars do not cover content | Pass | No sticky action bar was added; primary actions stay in normal flow at the top of each page |

### Layout corrections from the design review

The three-stat row and the card grids were measured in the browser after the
build. Computed `grid-template-columns`:

| Screen / grid | Config | At 486 px content | At 900 px content |
| --- | --- | --- | --- |
| Earnings stats | `columns={{minWidth: 140, max: 3, repeat: 'fit'}}` + `width="100%"`, `gap={4}`, compact `padding={4}` cards | `151.328px 151.328px 151.328px` (3 tracks) | `289.328px 289.328px 289.344px` (3 tracks) |
| Societies cards | `columns={{minWidth: 220, max: 3, repeat: 'fit'}}` + `width="100%"`, `gap={5}` | `233px 233px` (2 tracks) | `286.656px 286.672px 286.656px` (3 tracks) |
| Home top cards | `columns={{minWidth: 220, max: 2, repeat: 'fit'}}` + `width="100%"`, `gap={5}` | `233px 233px` (2 tracks) | `440px 440px` (2 tracks) |

`minWidth: 220` is used for the home pair instead of 240 because two 240 px tracks
plus the 20 px gap need 500 px, which does not fit the measured 486 px content
width. At 220 px the two cards share the row without becoming narrow strips.

Every other `<Grid>` in `src/app` (admin overview, admin review, quorum content,
quorum landing) also has `width="100%"`; quorum grids use `minWidth: 240` so they
reflow at 320 px. Earnings value text is `xl` with `padding={4}` cards, not `3xl`.

## Keyboard walkthrough

1. Load `/members` and press **Tab**. The first stop is “Salt la conținut”; the
   AppShell skip link moves focus into the main content.
2. Continue tabbing: the sidebar heading, then each navigation link. The current
   page is marked `aria-current="page"` and has `isSelected` styling.
3. Assembly vote controls are a single `RadioList`; arrow keys move between
   “Pentru”, “Împotrivă” and “Abținere”. The choice is saved on change and the
   confirmation is announced through `role="status"`.
4. Proposal backing uses a checkbox plus a button. The error and success banners
   are live regions.
5. Focus is never removed: the shared focus token draws a 2 px solid outline with
   a 3 px offset; measured outline colour `rgb(232, 241, 246)` on the dark page.

## What was fixed

- `ballot-guide.tsx`: removed the four raw `className` hooks; print-only CSS now
  targets `data-*` hooks. Astryx has no print stylesheet surface, so the physical
  print rules stay isolated in one documented block. The print sheet is still
  `aria-hidden` and hidden on screen.
- `pages/assembly.tsx`: vote choices are now a labelled, horizontal `RadioList`
  with native radio semantics and a text confirmation; counts and loading use
  live regions; error banners use `role="alert"`.
- `pages/proposal.tsx`, `pages/proposals.tsx`, `pages/home.tsx`, `pages/join.tsx`,
  `pages/earnings.tsx`, `pages/assemblies.tsx`, `ask-documents.tsx`,
  `proxy-form.tsx`: live regions for errors, notices, loading and async results.
- All `TextInput` controls on member screens get a 44 px minimum control height
  via `var(--spacing-11)`; the theme already keeps mobile input text at 16 px.
- `app.tsx`: join and privacy footer items now set `isSelected` so they also get
  `aria-current="page"`.
- Grids: earnings, societies, home, quorum content and quorum landing now fill
  their container and use the column configs in the table above.

## Known limitations

- `gallery-gothic` supports dark mode only; there is no light theme token pair to
  review. A future light theme must re-run the contrast rows above.
- Astryx Core's 44 px target on compact buttons is an invisible coarse-pointer hit
  layer. It is correct for touch, but a screenshot shows only the 32 px visual box.
- No automated axe/Lighthouse pass was run (no axe dependency is installed and no
  new dependencies were allowed). The checks above are browser measurements plus
  source guardrails.
- The ballot-guide print sheet uses physical print units (`mm`, `pt`) and black
  ink (`#000`/`#fff`) deliberately. Those values are not theme colours and cannot
  be expressed with screen tokens.
- Screenshots are 390 × 844 full-page captures. A 360 × 640 pass was measured for
  overflow but is not attached separately.

## Manual test steps

1. `cd /tmp/opencode/wt/g30 && bun run build`
2. Start the built app on a non-3000 port with a temporary database, for example:
   `PORT=3100 PGLITE_DATA_DIR=/tmp/opencode/g30-db ./dist/gallery`
   (in this worktree the compiled binary needed the source runner:
   `PORT=3100 PGLITE_DATA_DIR=/tmp/opencode/g30-db NODE_ENV=production bun ./server.ts`).
3. Open `/members`, `/members/assemblies/upfr-aga-2026`,
   `/members/proposals/youtube-monitoring`, `/members/join`.
4. In DevTools set a 360 × 640 and a 390 × 844 mobile viewport with touch
   emulation. Confirm no horizontal scrollbar and that each 2–4 card group wraps
   to at most two rows.
5. Tab through the page with the keyboard only. Confirm the skip link, visible
   focus ring, `aria-current` on the selected nav item, and that the assembly vote
   radios respond to arrow keys.
6. Emulate `prefers-reduced-motion: reduce`; confirm transitions are 0 s.
7. Print the assembly guide: the app is hidden on paper and only the guide sheet
   is laid out on A4.
8. Run `bunx tsc --noEmit`, `bun test src/app/members/accessibility.test.ts`,
   `bunx astryx doctor --built .`.

## Four main screens for screenshots

| Screen | URL | Screenshot |
| --- | --- | --- |
| Home | `/members` | `docs/qa/screenshots/home-390.png` |
| Assembly | `/members/assemblies/upfr-aga-2026` | `docs/qa/screenshots/assembly-390.png` |
| Proposal | `/members/proposals/youtube-monitoring` | `docs/qa/screenshots/proposal-390.png` |
| Join / privacy | `/members/join` (privacy link from the same screen) | `docs/qa/screenshots/join-390.png` |

## Automated checks

```
$ bunx tsc --noEmit
(no output, exit 0)

$ bun test src/app/members/accessibility.test.ts
5 pass, 0 fail

$ bunx astryx doctor --built .
summary
pass: 28, warn: 0, fail: 0, info: 10
All checks passed. Your Astryx setup looks healthy.
```
