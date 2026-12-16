# Student Dashboard — “Yellow Signs” Wayfinding Redesign

**Date:** 2026-12-16
**Status:** Approved by owner choice (impeccable decision page, bolder round, challenger-airport)
**Scope:** `/student` only. Supersedes the visual direction of
`2026-12-16-student-dashboard-day-planner-design.md`.

## Intent

The owner picked a fresh visual world from the Impeccable catalog after
two re-rolls: airport terminal wayfinding (Schiphol yellow sign system).
Direction contract lives in `.impeccable/surfaces/src-app-protected-student-page-tsx.md`
(seed:86a1d0ff9b1ac390). Quality bar: Impeccable world boards for
`wayfinding-cartography-signage-terminal-yellow-wayfinding` (downloaded to
`.impeccable/reference/yellow-signs-{board,hero}.webp`).

## Design

- **Palette (committed):** Schiphol yellow `#FFCC00` reserved for
  wayfinding only (next band, due band); sign black `#0B0B0B`; panel
  frame `#1A1A1A`; surface gray ground; white sign rows. Dark mode:
  charcoal ground, yellow bands unchanged, rows `#1C1C1C`.
- **Type:** Fira Sans (humanist, Frutiger-adjacent) 700/800/900 for sign
  display via `--font-display`; Inter body. Sentence case; monumental
  numerals for gate numbers and summary counts (tabular).
- **Signature move:** edge-locked arrow on the next band — its arrow
  sits in a black pictogram square flush to the panel edge it points
  past. The due band deliberately differs: black clock chip at left,
  inline arrow at right, no edge strip. One message per band.
- **Layout (phone):** greeting with the date integrated into its sub-line (term chip beside the greeting when uniform) → yellow NEXT band
  (“Next:” in the heading, monumental subject, module/segment line, black
  Resume pill) → yellow DUE band (only when `dueSoon > 0`; wayfinding to the calendar) → black
  Summary band (three labeled counts) → subject sign rows: black square
  with monumental gate number (index), subject name, teacher · term,
  right-aligned percent + text status, progress hairline.
  Desktop: bands full content width; sign rows two columns at `xl`.
- **States:** continue / caught-up black band / no-enrollments;
  search matches / no-results panel; percent 0/partial/100;
  `dueSoon` 0 hides the due band. Finalized-term wording limitation
  unchanged (percent-derived status).
- **Data truth:** no per-subject due dates (sketch invention, not built);
  aggregate due count only. Gate numbers are row sequence (data order),
  never scores. Progress percents always paired with text status.

## Implementation notes

- Tokens as arbitrary properties on `<main>` (Turbopack drops
  variable-only CSS rules — verified on Day Planner build).
- `subject-theme.ts` (Day Planner per-subject colors) is removed;
  `subject-status.ts` reused.
- Files: `student/page.tsx`, `continue-card.tsx` (bands),
  `subject-card.tsx` (sign rows), `no-enrollments.tsx`, `layout.tsx`
  (font), `globals.css` (comment), unit tests, browser spec, DESIGN.md
  exception note. No data/auth/schema changes.

## Verification

tsc + ESLint touched files; unit/SSR tests; compiled-CSS token check;
demo-stack sign-in preview (light/dark, phone width); impeccable
`detect` on changed files; finish review. Windows Playwright run owed.
