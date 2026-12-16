---
version: 1
slug: "src-app-protected-student-page-tsx"
primary_target: "src/app/(protected)/student/page.tsx"
related_targets: []
---

# Student dashboard surface brief — Yellow Signs wayfinding (impeccable, 2026-12-16)

Status: Direction chosen by owner via impeccable decision page (bolder round, challenger-airport). Building.
Mode: **Operate** (phone-first task completion; world lends type, palette, density, one signature move only).

## Scope and boundaries
- In: `/student` page (header, next-lesson band, due band, summary band, subject sign rows, search/no-enrollments states) PLUS the student shell chrome around all `/student/*` routes and student Settings (2026-12-16 shell spec: black sign bar, always-visible destinations, tokens on shell root) PLUS the subjects catalogue and subject detail pages (2026-12-16 subjects spec: grade tiles, sign panels/rows/chips), the deadlines page (2026-12-16 deadlines spec: day-group sign panels, grade-tile rows), the module, lesson, and assessment-taking pages (2026-12-16 learning spec: grade-tile headers, sign panels, sign form controls), and the help page (2026-12-16 help spec: monumental title, sign section panels), light+dark.
- Out: data/queries (except additive `gradeLevel` selects), authorization, Teacher/Admin shells and pages, grading/progress computation.
- Replaces the Day Planner scoped look on this page; DESIGN.md exception note updated to match.

## Job and audience
Junior High student (Grades 7–10, mostly phone) opening the dashboard between classes. Headline job: resume the next lesson in seconds. Secondary: see due count, scan subjects and progress.

## Proof targets
Unit/SSR tests for bands/rows/states; tsc+ESLint clean; compiled-CSS token verification (Turbopack drops variable-only rules — tokens live as arbitrary properties on the shell root since the 2026-12-16 shell build); demo-stack sign-in render check + Chrome screenshots (phone/desktop × light/dark); impeccable detect on changed files; Windows Playwright run still owed (harness is Windows-only).

## Constraints (builder must not re-decide)
- Real data only: `continueItem`, `subjects[]` (percent/status/next), aggregate `dueSoon` count — NO per-subject due dates (sketch-only invention, not built).
- Yellow (`#FFCC00`) means wayfinding only: next band + due band + current destination sign — plus the Grade 8 pictogram tile/swatch, categorical identity always paired with grade text (owner-directed grade colors 7 green / 8 yellow / 9 red / 10 blue, default green). Progress/summary stay black/white.
- Progress is never a grade: percents stay labeled, tabular, secondary to status text.
- WCAG 2.2 AA both modes; text carries meaning (never color/number alone); 44px targets; visible focus.
- Exactly one continue state (next band / caught-up band / no-enrollments).

## Open decisions
- Per-subject due items remain phase 2 (needs data change).
- Finalized-term wording limitation unchanged (percent-derived status).

## Direction contract

- **THESIS:** The dashboard as airport wayfinding: every band carries one message, and the next lesson is the sign you follow now. It refuses the LMS stat-card/course-card grid and the gamified planner.
- **OWN-WORLD:** Schiphol yellow reserved for wayfinding, sign black, surface gray, black pictogram squares, monumental humanist type and numerals, sentence-case labels, hairline-framed bands.
- **STORY:** The student lands, reads the date and greeting, follows the yellow NEXT band to resume, checks the yellow due band, then scans the numbered subject signs.
- **FIRST VIEWPORT:** Phone width: greeting with the date integrated into its sub-line, full-bleed yellow NEXT band with edge-locked arrow square, monumental lesson title and black Resume pill; yellow due band and white subject sign-rows below.
- **FORM:** Airport terminal wayfinding sign bands (winning challenger, bolder round; seed:86a1d0ff9b1ac390)
- **FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
