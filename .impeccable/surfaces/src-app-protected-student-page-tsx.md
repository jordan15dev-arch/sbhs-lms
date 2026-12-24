---
version: 1
slug: "src-app-protected-student-page-tsx"
primary_target: "src/app/(protected)/student/page.tsx"
related_targets: []
---

# Student dashboard surface brief — category-standard LMS home (impeccable overhaul, 2026-12-23)

Status: Owner chose the canon standing exit ("The usual") on the direction decision page after a full concept roll. Craft bar: Canvas + Google Classroom; layout adapted from `ui-prototype/student-dashboard-prototype.png`. Supersedes the Yellow Signs direction contract below on this route.
Mode: **Operate** (phone-first task completion; world lends type, palette, density, one signature move only).

## Scope and boundaries
- In: every student learning page — `/student` dashboard, `/student/subjects` catalogue, subject detail, module, lesson, assessment, `/student/calendar` deadlines, `/student/sections`, `/student/help` — plus the student shell chrome (top bar, phone bottom tabs, desktop rail; same destinations, account menu, theme toggle), the student-only components under `src/components/lms/student/*`, and every state (continue / caught-up / no-enrollments / search no-results / empty / pending / finalized), light+dark, phone+desktop. Owner expanded scope 2026-12-23: "design every page the student has."
- Out: data/queries, authorization, Teacher/Admin shells and pages, grading/progress computation, shared `Markdown`/`AssessmentStatusBadge` internals, and `/settings/*` bodies (account pages keep their current treatment under the new shell chrome; follow-up).
- Tokens: `--ov-*` student-overhaul tokens are scoped to the student shell root (account/exam dialogs re-declare them in their portals). Legacy `--sign-*` tokens stay declared on the shell root untouched so Teacher sign surfaces and student Settings bodies keep rendering as before. The catalogue declares base `--ov-*` on its `<main>` for Teacher/Admin viewers whose shells define no `--ov-*` tokens (accent default blue there).

## Job and audience
Junior High student (Grades 7–10, mostly phone) opening the dashboard between classes, one-handed. Headline job: resume the next lesson in seconds, visible in the first viewport without scrolling (owner-confirmed). Secondary: see due count, scan subjects and progress.

## Proof targets
Unit/SSR tests for bands/cards/states; tsc+ESLint clean; production build; captures at phone and desktop widths in light and dark into `.impeccable/review/`; impeccable detect on changed files; finish review against the chosen canon sketch (`.impeccable/mocks/decision/canon.html`).

## Constraints (builder must not re-decide)
- Real data only: `continueItem`, `subjects[]` (percent/status/next), aggregate `dueSoon` count — no invented hints, descriptions, or per-subject due dates.
- No buttons or links removed or added: the href inventory is verified identical to the pre-overhaul page; destinations, account menu, theme toggle, search, and every CTA keep their labels and targets.
- Grade colours (7 green / 8 yellow / 9 red / 10 blue, default green) stay categorical identity, always paired with grade text. Owner twist (2026-12-23): the student's own grade colour also themes the surface accent (shell active states, hero, buttons); derived from the most frequent approved-enrollment grade, blue default when none. Per-grade shade pairs keep AA both modes — Grade 8 yellow inverts (black-on-yellow fills, dark-amber text).
- Progress is never a grade: percents stay labeled, tabular, and paired with text status.
- WCAG 2.2 AA both modes; text carries meaning (never color/number alone); 44px+ targets; visible focus rings.
- Exactly one continue state (next / caught-up / no-enrollments).
- Canon executed straight at full fidelity: standard navigation, standard controls, no novelty-world costume, no smuggled quirk.

## Open decisions
- `/settings/*` bodies under the student shell keep their current treatment; aligning them is a follow-up.
- Finalized-term wording limitation unchanged (percent-derived status).

## Direction contract

- **THESIS:** The familiar LMS home played straight — resume first, progress always visible, nothing new to relearn. It refuses novelty worlds, tool costumes, and disguised standard screens alike.
- **OWN-WORLD:** Paper-white cards on a pale neutral ground in light, charcoal cards on near-black in dark; the accent is the student's grade colour (blue default) for action and selection, in per-mode shade pairs; Inter throughout, 12px cards, 10px buttons, tabular numerals, sentence case.
- **STORY:** The student opens the dashboard between classes, reads the greeting and term, resumes the exact next lesson, notices what is due, scans subject progress, and leaves — having learned no new vocabulary.
- **FIRST VIEWPORT:** Phone: slim top bar, quiet greeting line, next-lesson banner with Resume visible without scrolling, due row, stats, then subjects; bottom tab bar with active destination. Desktop: left rail with the same destinations and account footer, content column with the banner action at the right edge.
- **FORM:** Category-standard LMS dashboard (canon standing exit, owner-chosen on the decision page; craft bar Canvas + Google Classroom, layout adapted from the repo prototype; seed:29f18eecbddb303f was the roll reference — canon carries no roll assignment)
- **FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
