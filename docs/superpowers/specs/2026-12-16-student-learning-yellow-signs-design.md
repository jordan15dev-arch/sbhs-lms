# Student lesson, module & assessment pages — Yellow Signs (design)

Status: Approved by extension 2026-12-16 (owner: "lets do the
remaining which lesson and assessement pages", following the
established per-page Yellow Signs pattern). The module page is
included: it sits on the same subject → module → lesson → assessment
journey, is the lesson page's breadcrumb target, and shares the same
components. The Help page is explicitly out of scope (noted as the
one remaining shared-grammar student page).

## Intent

The module, lesson, and assessment-taking pages still render in the
shared grammar (small `text-lg` titles, generic Cards, indigo badges
and buttons) inside the sign shell. Redesign all three into Yellow
Signs, consistent with dashboard/catalogue/detail/deadlines:
monumental headers with grade pictogram tiles, sign panels, sign
rows/nav, and sign form controls. Presentation only — queries
(except additive `gradeLevel` selects), authorization, eligibility
and submission logic, form actions/state, hrefs, and copy preserved
verbatim.

## Design contract

Shared grammar (same constants as the subject detail page):
`panelClass` (`border-2 --sign-line`, card bg), Fira extrabold
section titles, `--sign-muted` descriptions, `signLinkClass` with
inset `--sign-focus` rings.

- **Headers (all three pages):** grade-color pictogram tile
  (Grade + numeral, `aria-hidden`; grade also in text) beside a
  monumental Fira title; term/provisional chips become sign chips
  (bordered; `finalized` = black panel fill); muted meta line
  (subject · grade · term). Breadcrumbs keep their hrefs/labels and
  `aria-current`, restyled in sign muted/bold type with inset focus.
- **Lesson page (`lessons/[lessonId]`):** Material panel (title,
  existing read-state description, progress note, Markdown, then
  `MarkReadButton` in a hairline footer row); Lesson assessments
  panel reusing `AssessmentList`; prev/next lesson nav as sign
  links with arrows and the tabular "Lesson N of M · Module P"
  count. `MarkReadButton` restyles to a sign toggle (Lucide `Check`
  + sr-only "(completed)" replacing the ✓ glyph; visible words and
  `aria-pressed` unchanged).
- **Module page (`modules/[moduleId]`):** Lessons panel — each
  lesson a sign row (position + title link, read Check icon +
  sr-only "(completed)", slot meta, `MarkReadButton`, nested
  `AssessmentList`); Module assessments panel; prev/next module nav
  mirroring the lesson nav. `NoticeBanner` (already sign-styled)
  unchanged.
- **Assessment page (`assessments/[assessmentId]`):** Exam
  readiness / Instructions / Your work as sign panels (the
  eligibility panel component is already sign-styled). Type/scope/
  slot meta become sign chips; status keeps
  `AssessmentStatusBadge` (shared with Teacher — untouched). Graded
  state: monumental tabular score + feedback, sign links back.
  Submitted/closed/finalized states: read-only content + sign
  status copy + sign links. `SubmissionForm` (student-only):
  sign-styled inputs (2px `--sign-line` border, `--sign-focus`
  ring), labels/hints in sign muted, Save draft = bordered sign
  button, Submit/Confirm = black sign button (≥44px); review box
  becomes a sign panel; drafts/submitted status boxes get 2px
  sign borders. All form state, ids, `aria-describedby`, focus
  management, and actions untouched. `StartExamForm`: trigger and
  dialog actions sign-styled; the portal dialog re-declares the
  `--sign-*` tokens (same pattern as the account menu popup).
- **Data:** add `gradeLevel: true` to the subject select in
  `getStudentModulePage`, `getStudentLessonPage`, and
  `readAssessmentPage`, and to their `subject` view types — the
  only data change (same where/order/rows), so headers can carry
  the grade tile like the subject detail page.
- **Untouched:** shared `Markdown`, `AssessmentStatusBadge`, UI
  primitives (`Card`/`Badge`/`Button`/`Input`…), Teacher/Admin
  pages, eligibility/submission actions and logic.

## Verification

- Screenshots phone/desktop × light/dark at 390/1280 + 320px,
  full-page for lesson/assessment; states covered by demo data:
  lesson unread, module with read/unread lessons, open-submission
  assessment (form), graded or submitted assessment, term-exam
  readiness/start state.
- Axe zero on all three pages light+dark; detector clean;
  `tsc` + ESLint clean; full `npm test` (61 pass / 1 known
  pre-existing failure); keyboard focus spot-check on active
  controls; finish-review verdict.
