# Teacher authoring and curriculum management (design)

Status: As-built specification, written 2026-12-16 from the current
implementation (paired plan:
`docs/superpowers/plans/2026-12-16-teacher-authoring-and-curriculum.md`).
Visual contract: `2026-12-16-teacher-yellow-signs-design.md`.
Functional rules stay single-sourced in
[academic-workflows.md](../../specifications/academic-workflows.md)
(`CUR-*`, `GRD-01`, `EXM-*`, `ACC-05`); this spec describes the
authoring surfaces and workflow order only.

## Intent

Describe how a teacher builds a subject-term: opening a subject lands
on its current term; the term page composes weights, finalization,
curriculum, examination, and modules; module and lesson pages author
content; the Junior High curriculum panel maps six slots per module
and confirms readiness — all under the viewer/writer gates.

## Goals

- Term-page composition and the read-only derivation used by every section.
- Module/lesson authoring surfaces, forms, and list semantics.
- Curriculum-panel behavior: designation, slot mapping, published/required, scheduling, readiness, frozen and synthesized-term states.

## Non-goals

- Rule definitions (CUR/EXM IDs own them; cross-referenced, not restated).
- Subject creation/assignment/publication (admin-owned, ACC-03).
- Deletion UI — none exists for modules, lessons, or assessments (known limitation, workflows §7).

## Design contract (as built)

- **Subject entry** (`/teacher/subjects/:id`): manager-gated (ACC-05),
  then redirects to the current term — first non-finalized in
  PRELIM → MIDTERM → FINALS order, or FINALS when all three are
  finalized. There is no separate subject dashboard.
- **Term page** (`…/terms/:term`, `getTeacherTermPage`): grade-tile
  header (grade level is a catalog label + tile, CUR-08), sign term
  tabs, then panels in order: Grading weights (`WeightsForm`; GRD-01 —
  percentages must total 100, invalid saves rejected server-side),
  Finalize term (specified in the assessment/grading spec),
  Junior High curriculum panel, Term examination, Modules.
  `readOnly = finalized || isAdminViewer` disables/hides every write
  control; oversight copy states the assigned-teacher limit.
- **Term examination panel:** zero or one exam (EXM-01). Existing exam
  shows title, points chip, due line, and a Manage-submissions link;
  the edit form locks type/max-score once submissions exist (SUB-07).
  Absent exam renders the create form (TERM scope forces EXAM) unless
  finalized (explicit empty copy) or oversight (read-only copy).
- **Modules panel:** “N of 18 modules” (CUR-01 — creation fills the
  lowest free position, a 19th is refused). Jump-to-module links
  render only with more than one module. Each row shows lesson and
  assessment counts plus a pending-grading chip (sum of its
  assessments' pending counts). Create form (`ModuleForm`) hidden
  when read-only.
- **Module page:** details form (title rename), Add-a-lesson form,
  lessons list (position + title; right-hand label reads “open to
  edit” or “read-only”), module assessments list (type · points · due,
  pending chip) and create form (max defaults to 20). Oversight sees
  the title as text and creation panels replaced by assigned-teacher notes.
- **Lesson page:** details form (title + Markdown content), add
  lesson-assessment form, lesson assessments list. Oversight renders
  the raw stored content as plain pre-wrapped text (not the `Markdown`
  renderer) — an as-built asymmetry retained deliberately: oversight
  is a preview of stored material, the teacher form is the editor.
- **Curriculum panel** (`CurriculumPanel`, server component):
  - Undesignated subject (CUR-04): oversight/finalized viewers see a
    one-line not-designated note; otherwise a single designate action.
    No inference from title or grade level (CUR-08).
  - Designated: one `<details>` per position 1–18 ("Module N: title ·
    x/6 mapped"; missing positions print “Module N — missing”), each
    listing the six kinds (CUR-02 compatibility: Learning Material →
    lesson; Term Activity → ACTIVITY; Evaluation → QUIZ; Assignment →
    ASSIGNMENT; Analysis & Application / Generalization → lesson or
    ACTIVITY). Slot editors offer `Save slot` with Published and
    Required checkboxes (Required defaults checked for new mappings).
  - Readiness (CUR-05/06): confirm/withdraw actions carry the term
    revision; any mapping/publication/schedule/exam edit clears
    readiness and bumps the revision, so stale forms are rejected.
    Exam opening is schedulable (EXM-03) from the same panel.
  - Frozen states: the panel is read-only when the viewer is oversight,
    the term is finalized, a student has started the exam
    (`examStartedAt`, EXM-05), or any term-exam submission exists —
    slot values then render as text with published/required suffixes.
  - Synthesized terms: oversight of a legacy subject with no persisted
    `SubjectTerm` row renders schema-default weights and read-only
    panel defaults from subject/term parameters and persists nothing
    (browser-verified; a refresh still writes no row).
- **Writes** all flow through route `actions.ts` files that re-check
  `requireSubjectTeacher` inside `term-write.ts` transactions
  (ACC-05); forms never supply trusted identity, ownership, or term ids.

## File attachments (proposed — not yet implemented)

Teacher file attachments are designed in
`2026-12-16-teacher-file-attachments-design.md` (owner-approved
provider direction: Cloudinary, subject to its verification gates;
**no migration or code authorized yet**). Placement decided there:
attachments hang off lessons and assessments (multiple per owner,
ordered) — never off modules or slots — so the six component types
and CUR-02 mapping are unchanged. Formats for phase 1: PDF, DOCX,
PPTX, XLSX, PNG, JPEG, WebP (10 MB/file, 10/owner proposed);
private, server-authorized, expiring delivery; finalized-term and
exam-start freezes apply; oversight is download-only. Student
submission uploads and video remain out of scope. Until that design
passes its gates and is implemented, the limitation stands: lesson
content and assessment instructions are Markdown text only, and
student submissions are text plus an optional HTTP(S) link
(workflows §7).

## Behaviour preserved (checklist)

- [ ] Subject entry lands on the first non-finalized term (FINALS if all finalized)
- [ ] Every term-page write control disappears/disables under finalized or oversight
- [ ] Module creation fills the lowest free position; 19th refused (CUR-01)
- [ ] Slot mapping enforces same-module/same-term and compatibility (CUR-02)
- [ ] Readiness cannot confirm on an incomplete curriculum; stale revision refused (CUR-05)
- [ ] Oversight legacy term renders defaults and persists nothing on refresh

## Verification

- PostgreSQL workflow cases for CUR rules (workflows §8);
  `tests/browser/teacher.spec.ts` (term navigation, oversight
  read-only term incl. legacy synthesized FINALS, impersonated-teacher
  weights refusal), `tests/browser/teacher-visual.spec.ts` (term /
  module / lesson / curriculum captures).
