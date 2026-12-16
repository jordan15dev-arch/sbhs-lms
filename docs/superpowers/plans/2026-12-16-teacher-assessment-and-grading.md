# Teacher Assessment and Grading — As-Built Verification Plan

> **As-built plan (written 2026-12-16, after implementation).** Records
> how the behavior in
> `../specs/2026-12-16-teacher-assessment-and-grading-design.md` was
> verified. Not a historical execution record; outcomes cite evidence
> actually gathered during the 2026-12-16 alignment work.

## Global Constraints

- Documentation only; submission/grading/finalization *rules* remain single-sourced as `SUB-*` / `GRD-*` in `academic-workflows.md`.
- Grading writes must remain refused server-side for oversight/impersonated sessions regardless of UI rendering (ACC-05) — verification must check the action path, not only hidden controls.

## Review Focus

- Assessment-form locking (type/max-score) and the `expectedUpdatedAt` pass-through.
- Overview-count derivations in `getTeacherAssessmentPage` (notably Not-started semantics for drafts).
- Submissions-table row behavior per stored status; FinalizeForm guards mapped to GRD-03.

### Task 1: Form and table evidence

- Read `assessment-form.tsx`, `grade-form.tsx`, `submissions-table.tsx`, `finalize-form.tsx`, and the assessment/term route actions; confirm TERM forcing, lock condition (`submissions.length > 0`), stale-form token, draft rows ungradeable, and finalized/oversight grades-as-text branches.

### Task 2: Count and guard evidence

- Trace `counts` in `getTeacherAssessmentPage` (enrolled = APPROVED enrollments; pending = SUBMITTED; notStarted excludes IN_PROGRESS, floored at 0).
- Map FinalizeForm alerts/disabled state to GRD-03 prerequisites (pending, missing categories, future-due confirmation) and confirm the write stays in the GRD-04 transaction.

### Task 3: Browser/unit verification (recorded outcomes) + open item

- `tests/integration/submission-integrity.test.ts` and PostgreSQL cases cover grading bounds, re-grade windows, cutoff instants, and finalization races (workflows §8).
- `teacher.spec.ts` covers oversight/impersonation refusals server-side; `teacher-visual.spec.ts` captures the restyled assessment page.
- **Open verification gap (honest):** no browser case yet submits a real student answer and grades it end-to-end in the UI; grading is covered at action/integration/PostgreSQL level plus the impersonated-teacher browser refusal. Closing this gap is future test work, not a documentation claim.
