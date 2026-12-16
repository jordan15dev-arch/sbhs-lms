# Teacher assessment management and grading (design)

Status: As-built specification, written 2026-12-16 from the current
implementation (paired plan:
`docs/superpowers/plans/2026-12-16-teacher-assessment-and-grading.md`).
Visual contract: `2026-12-16-teacher-yellow-signs-design.md`.
Functional rules stay single-sourced in
[academic-workflows.md](../../specifications/academic-workflows.md)
(`SUB-*`, `GRD-*`, `EXM-*`, `ACC-05`); this spec describes the
teacher-facing assessment surface, grading table, and finalize panel.

## Intent

Describe how assessment work is authored and graded by a teacher:
assessment forms by scope, deadline controls, the submissions table
and grade form, the overview counts, and the finalize panel’s guards —
without restating the submission/grading rules themselves.

## Goals

- Assessment page composition and form locking behavior.
- Submissions-table semantics: what each column shows per stored status.
- Finalize-panel guards and their mapping to GRD-03 prerequisites.

## Non-goals

- Submission lifecycle, cutoff, and grade-math rules (SUB/GRD IDs own them).
- Student taking flow (student learning spec) and exam eligibility (EXM-02…06).
- Any bulk grading, file review, or reporting feature — none exists (Priority 5 planned).

## Design contract (as built)

- **Assessment page** (`/teacher/assessments/:id`): grade-tile header
  with type/scope chips and finalized chip, breadcrumb links to the
  term (and module when present), then Details + Overview side by
  side (stacked on narrow screens), then Submissions.
- **Details form** (`AssessmentForm`, used identically for TERM,
  MODULE, and LESSON scopes): TERM scope forces type EXAM via a
  hidden field; other scopes offer ACTIVITY/QUIZ/ASSIGNMENT. When any
  submission exists, type and max-score lock (SUB-07); title,
  instructions (Markdown), due date, and accept-until stay editable
  until finalization. Edits carry `expectedUpdatedAt` when rendered
  from an existing assessment, so a stale form is refused rather than
  overwriting a newer save. Hidden fields (subjectTermId, term, scope,
  module/lesson/assessment ids) are re-authorized server-side (ACC-05).
- **Deadline controls:** due date is advisory, accept-until is the
  hard cutoff (SUB-03); both are entered as Philippine-time wall
  clock and stored as UTC instants (SUB-04) via the shared
  `DateTimeInput`. Helper copy states the blank-cutoff policy
  (“keep accepting late work until the term is finalized”). The
  Details header line always summarizes due · accepting-until · max.
- **Overview band** (counts from `getTeacherAssessmentPage`):
  Enrolled = APPROVED enrollments for the subject; Awaiting grading =
  SUBMITTED submissions; Graded = GRADED submissions; Not started =
  enrolled minus submissions not in-progress, floored at 0 (a draft
  therefore still counts as not started — drafts are private works in
  progress, not turns-in; SUB-01).
- **Submissions table** (`SubmissionsTable`): columns student
  (name/email), derived status badge (SUB-06 — the shared
  `AssessmentStatusBadge`, unchanged by Yellow Signs), submitted
  instant (Manila-formatted), answer preview (text clamped to four
  lines plus optional HTTP(S) link; “—” when empty), score (graded
  only, formatted against the assessment maximum), and Grade.
  Row behavior by state: `IN_PROGRESS` → “Draft” text, ungradeable;
  `SUBMITTED` → inline `GradeForm` (score 0…max with at most two
  decimals, feedback text; SUB-07); `GRADED` → same form prefilled,
  re-grading allowed until finalization. Empty state: “No submissions
  yet…” copy. The table keeps horizontal-scroll containment on
  narrow widths (teacher surfaces are desktop-first).
- **Finalized / oversight rows:** grading controls never render —
  the Grade cell shows stored feedback as text (or “—”), the Details
  form is replaced by the read-only note, and the submissions caption
  switches to “Grades recorded by the assigned teacher.” Server-side,
  `gradeSubmission` still refuses through `requireSubjectTeacher`
  (ACC-05); rendering is not the enforcement.
- **Finalize panel** (`FinalizeForm`, on the term page): renders the
  GRD-03 prerequisites as guards before any write — pending
  submissions block with a destructive alert naming the count;
  nonzero-weight categories with zero assessments block and name the
  categories; future-due assessments require an explicit “Finalize
  anyway” confirmation checkbox; the submit button stays disabled
  while a blocking guard is unmet. Already-finalized terms render
  read-only copy. The write itself is the atomic GRD-04 transaction
  (`term-write.ts`); this panel adds no math of its own. Oversight
  viewers never see the form (assigned-teacher note instead).

## Behaviour preserved (checklist)

- [ ] Type/max-score lock appears exactly when a submission row exists (SUB-07)
- [ ] Draft rows cannot be graded from the UI or the action (SUB-07)
- [ ] Re-grading a submitted/graded row works until finalization, then controls vanish
- [ ] Oversight sees grades/feedback as text and no grading controls anywhere
- [ ] Finalize button blocked by pending/missing-category guards; future-due needs confirmation (GRD-03)
- [ ] Due/accept-until entry round-trips as Manila wall clock (SUB-04)

## Verification

- `tests/integration/submission-integrity.test.ts` + PostgreSQL cases
  (workflows §8); `tests/browser/teacher.spec.ts` (oversight
  read-only assessment rendering is covered via term/weights cases;
  impersonated-teacher refusal), `tests/browser/teacher-visual.spec.ts`
  (assessment capture). Note: no browser case yet grades a real
  submission end-to-end — see the paired plan’s open item.
