# Student subjects pages — Yellow Signs (design)

Status: Approved by owner 2026-12-16 (scope: catalogue + full subject
detail). Extends the Yellow Signs world from dashboard + shell to the
two remaining student subject surfaces whose shared-grammar content
clashed with it.

## Intent

`/student/subjects` (catalogue) and `/student/subjects/[subjectId]`
(detail) still render in the old shared grammar — indigo buttons,
generic cards — inside the sign shell. Redesign both into the pinned
Yellow Signs world so the whole student journey reads as one system.
Lesson and assessment *taking* pages are a later phase (noted, not
hidden); shared components restyled here (assessment rows, exam
panel) will incidentally harmonize there too.

## Goals

- Catalogue: monumental title, sign filter chips, grade-tile subject
  cards, sign status chips, black sign enroll button.
- Detail: monumental header with grade tile, sign term tabs, sign
  panels for Modules / Term examination / Term grade / Score history,
  sign rows for modules, lessons, assessments, scores.
- Every text, status label, count, href, and eligibility/verdict
  wording preserved verbatim — presentation only. No data, query, or
  authorization changes (one type plumb already landed: `gradeLevel`
  on `StudentSubjectPage`).
- Unicode ✓ glyphs in module/lesson rows replaced with Lucide icons
  (craft floor), sr-only text retained.

## Non-goals

- Lesson page, module page, assessment-taking page redesigns.
- Teacher/Admin pages (shared `AssessmentStatusBadge` contrast fix
  from polish already lands there via the shared component — accepted).
- Global `ui/progress` and `ui/card`/`ui/badge` restyling — sign bars
  are local markup replicating progressbar semantics where needed.

## Design contract

- **Panels:** `border-2 border-[var(--sign-line)] bg-[var(--sign-card)]`
  square, no shadow, `p-4 sm:p-5`; headings Fira Sans extrabold
  (`text-xl` sections, `text-3xl` page titles), descriptions/meta in
  `--sign-muted`. Rows separated by `border-[var(--sign-line)]`
  hairlines inside panels (no nested cards).
- **Chips (filters/tabs):** `min-h-11`, border-2; inactive card/fg,
  active black panel/paper — except grade filter chips, whose active
  state fills with the grade color (`gradeColor()`); swatch dot only
  when inactive. Focus: inset ring in `--sign-focus`.
- **Grade tiles:** dashboard vocabulary reused — catalogue tile shows
  the grade numeral, detail header tile shows the grade numeral;
  `aria-hidden`, grade always adjacent as text.
- **Buttons/links:** primary action = black panel, paper text, arrow
  icon (`EnrollButton`, catalogue-only component). Text links bold
  with sign focus rings (`ring-[var(--sign-focus)]`, offset ground),
  `min-h-11` targets everywhere (replacing `min-h-7 pointer-coarse`
  pattern in touched files).
- **Progress bars:** local sign markup (`role="progressbar"`,
  `aria-valuenow/min/max`, ground track, `--sign-fg` fill) in
  `CategoryBreakdown` and `ExamEligibilityPanel`; shared `Progress`
  untouched.
- **Status chips:** AssessmentStatusBadge unchanged (contrast-fixed);
  catalogue enrollment states become sign chips (Enrolled = panel,
  Awaiting = bordered, Rejected = red-700/red-300-dark text+border).

## Files

- Catalogue: `src/app/(protected)/student/subjects/page.tsx`,
  `src/components/lms/student/enroll-button.tsx`
- Detail: `src/app/(protected)/student/subjects/[subjectId]/page.tsx`,
  `term-tabs.tsx`, `assessment-list.tsx`, `assessment-row.tsx`,
  `grade-card.tsx`, `category-breakdown.tsx`,
  `exam-eligibility-panel.tsx`, `notice-banner.tsx` (shared by both)

## Verification

- Screenshots: catalogue + detail × phone/desktop × light/dark;
  axe zero violations on both pages (light+dark); keyboard focus
  spot-checks on chips/tabs/links; detector clean; tsc/ESLint;
  unit tests (gradeColor suite) + full `npm test` (61/1 known);
  finish-review subagent verdict pass; Windows Playwright still owed.
