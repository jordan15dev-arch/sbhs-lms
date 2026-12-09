# Academic workflow specification

- **Status:** Current
- **Last aligned:** 2026-12-09
- **Scope:** Grade 10 academic access, teaching, submission, grading, curriculum and examination behavior.
- **Supersedes:** [2026-12-04 design](../superpowers/specs/2026-12-04-student-dashboard-lms-design.md) where the two differ.
- **Related:** [architecture](../architecture.md), [operations](../operations.md), [progress](../../PROGRESS.md), [roadmap](../../ROADMAP.md).

## 1. Purpose

This specification describes what the implemented system does, what an automated test verifies, and what remains a known limitation. It is organized by stable requirement domain:

| Domain | Meaning |
| --- | --- |
| `ACC` | Academic access and authorization |
| `SUB` | Assessment submission lifecycle |
| `GRD` | Grade calculation and finalization |
| `CUR` | Curriculum management |
| `EXM` | Examination eligibility and lifecycle |

A requirement marked **Implemented** exists in the code. **Automatically verified** means at least one named automated test exercises it. **Deployed** means the code was promoted at application revision `2274bb9`. None of the labels implies a successful browser or production workflow; see [PROGRESS.md](../../PROGRESS.md).

## 2. Actors

| Actor | Description |
| --- | --- |
| Administrator | Holds the `admin` role, granted only through a trusted administrative path. Reviews teacher requests and enrollments, can manage any subject, and views approval history. |
| Teacher | A verified user with `teacher` role and `teacherReview = APPROVED`. Manages only subjects where `Subject.teacherId` is their user id. |
| Student | A verified user with the `student` role. Reads and submits only for subjects with an `APPROVED` enrollment. |
| System | Server-side checks for email verification, bans, roles, enrollment, deadlines, curriculum readiness, attempts and finalization. |

A missing role has no academic access. A pending or rejected teacher is treated as having no teacher authority. A pending or rejected enrollment grants no subject access.

## 3. Role workflows

### Administrator

1. Sign in with a verified admin account.
2. Open `/dashboard/admin` to view teacher requests, enrollment requests and decision history.
3. Approve or reject a request; an existing decision can be reversed from the same page.
4. Optionally manage users and roles through the Better Auth admin route linked from the page.

### Teacher

1. Request Teacher access at `/onboarding/role`; wait for approval.
2. Open an owned subject and choose a term.
3. Author modules (positions 1–18), lessons and assessments; set weights; create the single term exam.
4. For a Grade 10 subject, map the six component slots in every module, publish and require the intended work, schedule the exam opening, then confirm readiness.
5. Grade submitted work. Finalize the term when the prerequisites pass.

### Student

1. Sign up, verify email and choose Student.
2. Request enrollment in a published subject; wait for approval.
3. Read lessons, save drafts and turn in text or an HTTP(S) link.
4. For a designated Grade 10 subject, complete published and required component work, start the exam, then confirm the attempt.
5. Review scores, feedback and the provisional or final term grade.

## 4. Shared conventions

- **Time:** stored as UTC; teacher deadline entry and student display use Philippine Standard Time (`Asia/Manila`, UTC+8). See SUB-04.
- **Status:** `IN_PROGRESS`, `SUBMITTED` and `GRADED` are stored. Student-facing labels are derived from stored status, `dueAt`, `submittedAt` and the current time; `overdue` and `missed` are never stored.
- **Transactions:** term-scoped academic writes use `lib/lms/term-write.ts`. The term row is locked, authorization is re-read, and finalization is checked in the same transaction. See [architecture §7](../architecture.md#7-transaction-and-locking-guarantees).
- **Authorization:** form identifiers are never trusted. Every page and action re-reads the session, effective role and ownership/enrollment.
- **Policy:** the 20/20/30/30 weights are software defaults. They are not school-approved grading policy, and no DepEd transmutation is applied.

## 5. Requirements

### ACC — Academic access and authorization

| ID | Business rule and acceptance criteria | Status | Sources | Tests and limitations |
| --- | --- | --- | --- | --- |
| **ACC-01** | **Verified identity gates every academic read and write.** Email/password, Google, magic link and passkey sessions pass through the same checks. The account must have a verified email address, must not be actively banned, and must hold an allowed role read from the database. Acceptance: an unverified or banned account cannot open `/dashboard`; provider choice does not change the result. | Implemented · Automatically verified · Deployed | `lib/auth.ts`, `lib/roles.ts`, `lib/lms/access.ts` | `lib/lms/access-review.test.ts` — “teacher access needs a verified account, active role and approval independent of provider”; “migration pauses legacy access; administrator decisions gate reads and persist history”. Live Google OAuth not manually verified. |
| **ACC-02** | **Student is a self-service choice; Teacher is only a request.** Choosing Student grants the role but no subject access. Choosing Teacher records `teacherReview = PENDING` without granting teacher authority. The `admin` role cannot be chosen through onboarding. Acceptance: the stored role/teacher review reflects the choice, and no academic access follows a Teacher request before approval. | Implemented · Automatically verified · Deployed | `app/onboarding/role/actions.ts`, `lib/roles.ts`, `lib/auth.ts` | `lib/lms/access-review.test.ts` — “onboarding cannot grant a privileged role”. Admin role is granted only by `scripts/set-role.ts` or a trusted admin path. |
| **ACC-03** | **Teacher access requires administrator approval.** Approval adds `teacher` to the account and sets `teacherReview = APPROVED`. Rejection or reversal removes effective teacher authority without deleting the account. Each decision appends an immutable `AccessDecision` snapshot. Only an active admin may decide. Acceptance: approval grants teacher access; rejection/revocation denies it; a stale form cannot overwrite a newer decision; history survives later account changes. | Implemented · Automatically verified · Deployed | `lib/lms/access-review.ts`, `app/dashboard/admin/page.tsx`, `app/dashboard/admin/actions.ts`, `lib/lms/access.ts` | `lib/lms/access-review.test.ts` — “migration pauses legacy access…”, “reject invalid review decisions and target types”. History snapshots reviewer and target emails and subject title; no delete/update path exists. |
| **ACC-04** | **Enrollment is requested and must be approved.** A student can request only a published subject. Requests are idempotent by `@@unique([studentId, subjectId])` and never change an existing decision. Only `APPROVED` enrollment grants subject access. Rejection or reversal removes access and is recorded in history. Acceptance: proof of enrollment is required on every subject read and write; repeated enrollment clicks do not create duplicates; approval is required for a student enrolled before or after the review feature. | Implemented · Automatically verified · Deployed | `app/dashboard/student/subjects/actions.ts`, `lib/lms/access.ts`, `lib/lms/access-review.ts` | `lib/lms/access-review.test.ts`; PostgreSQL cases “exam gating…” and “slot constraints…” include pending enrollment. |
| **ACC-05** | **Subject management is limited to the owning teacher or an admin; students act only on their own work.** Every page and server action re-checks the session, effective role and subject ownership. Submission writes verify the student id from the session. Acceptance: a non-owner teacher cannot author, grade or finalize; a student cannot read or write another student’s submission. | Implemented · Automatically verified · Deployed | `lib/lms/access.ts`, `lib/lms/term-write.ts`, `app/dashboard/teacher/**`, `app/dashboard/student/**` | PostgreSQL cases include a non-owner manager. `lockSubjectAccess` repeats the check under `FOR SHARE` in every term transaction. |

### SUB — Assessment submission lifecycle

| ID | Business rule and acceptance criteria | Status | Sources | Tests and limitations |
| --- | --- | --- | --- | --- |
| **SUB-01** | **Drafts are private, editable and subordinate to confirmed work.** A student with approved enrollment may save a draft while the submission is `IN_PROGRESS`, the term is not finalized and the window is open. A draft cannot overwrite `SUBMITTED` or `GRADED` work. A draft row appears only on the first save or submission; absence means “Not started”. Acceptance: draft saves update only the student’s draft; a confirmed submission is unchanged by a later draft save; a finalized term rejects draft saves. | Implemented · Automatically verified · Deployed | `lib/lms/submission-write.ts`, `lib/lms/student-actions.ts`, `app/dashboard/student/assessments/[assessmentId]/` | `lib/lms/submission-integrity.test.ts` — “submission integrity across deadlines, retries, concurrency and finalization”; PostgreSQL withdrawal-vs-draft cases. |
| **SUB-02** | **The first confirmed submission wins.** A confirmation requires non-empty text or a valid HTTP(S) link. Once confirmed, the answers, `submittedAt` and any grade are immutable through the submission flow. A repeated confirmation returns `already-submitted` after re-checking enrollment and acknowledging stored work; it does not re-apply the cutoff or finalization. Acceptance: duplicate or retried requests preserve the first attempt; a revoked student cannot receive a success acknowledgement; a confirmed exam cannot be resubmitted. | Implemented · Automatically verified · Deployed | `lib/lms/submission-write.ts`, `lib/lms/student-actions.ts` | `lib/lms/submission-integrity.test.ts`; PostgreSQL cases for concurrent submissions, finalization retry and withdrawal; `finalization.postgres.test.ts` — “already-submitted”. |
| **SUB-03** | **`dueAt` is advisory; `acceptUntil` is the hard cutoff.** With no cutoff, late work is accepted until the term is finalized. A cutoff requires a due date and cannot be earlier than it. A cutoff equal to the due date is a strict deadline; a later cutoff is a grace period. The window closes strictly after the cutoff instant. Acceptance: work at or before the cutoff is accepted; work after it is rejected with a clear message; no cutoff leaves the existing late policy in force. | Implemented · Automatically verified · Deployed | `lib/lms/deadline.ts`, `lib/lms/assessment-mutations.ts`, `app/dashboard/teacher/assessments/[assessmentId]/` | `lib/lms/submission-integrity.test.ts` — “cutoff validation accepts a strict deadline or grace period”; “window closes strictly after the cutoff and never without one”; PostgreSQL inclusive-instant case. |
| **SUB-04** | **Deadlines are entered in Philippine time and stored in UTC.** Teacher input is interpreted as UTC+8 and converted to an instant. Students see the instant formatted in `Asia/Manila` with the timezone labeled. Enforcement compares a single server `now` with the stored instant. Acceptance: a wall-clock deadline survives a millisecond-precision round trip; midnight in Manila resolves to the correct UTC instant across year boundaries; process timezone does not change behavior. | Implemented · Automatically verified · Deployed | `lib/lms/format.ts`, `lib/lms/deadline.ts` | `lib/lms/submission-integrity.test.ts` — “Manila deadline entry round-trips UTC instants with millisecond precision”; “Manila midnight rolls into the next year while the inclusive cutoff stays in UTC”. Run with `TZ=America/New_York`. |
| **SUB-05** | **Every submission write checks authorization, window and state in one transaction.** The assessment must belong to the term; enrollment must be `APPROVED` and is locked `FOR SHARE` through commit; the term must not be finalized; exam eligibility applies; the cutoff applies. A conflicting insert retries in a fresh transaction with fresh authorization. Acceptance: withdrawal, rejection or finalization cannot commit between the check and the write; a losing concurrent insert does not overwrite the winner. | Implemented · Automatically verified · Deployed | `lib/lms/submission-write.ts`, `lib/lms/term-write.ts` | `lib/lms/submission-integrity.test.ts`; PostgreSQL cases for both commit orders of withdrawal against start, draft, submit and finalization. |
| **SUB-06** | **Display status is derived, never stored.** `GRADED` displays Graded even when late. `SUBMITTED` displays Pending grading when on time or no due date, otherwise Submitted late. `IN_PROGRESS` displays In progress or Overdue. No row displays Not started or Missed. A null `dueAt` can never be missed, overdue or late. Acceptance: all seven labels follow the derivation table. | Implemented · Automatically verified · Deployed | `lib/lms/assessment-status.ts`, `lib/lms/student-queries.ts` | `lib/lms/assessment-status.test.ts` — all five test groups including null due dates. |
| **SUB-07** | **Grading is teacher-only and locked after finalization.** Only `SUBMITTED` work can be graded. Score must be between 0 and the assessment maximum, with at most two decimals. Re-grading is allowed until finalization. Once any submission exists, type and max score cannot change. Title, instructions, due date and cutoff remain editable until finalization. Acceptance: drafts cannot be graded; out-of-range scores are rejected; finalization blocks all grading and editing. | Implemented · Automatically verified · Deployed | `app/dashboard/teacher/assessments/[assessmentId]/actions.ts`, `lib/lms/assessment-mutations.ts`, `lib/lms/term-write.ts` | Submission-integrity and PostgreSQL workflow suites. **Known limitation:** no file uploads (text plus optional link only) and no deletion UI. |

### GRD — Grade calculation and finalization

| ID | Business rule and acceptance criteria | Status | Sources | Tests and limitations |
| --- | --- | --- | --- | --- |
| **GRD-01** | **Assessment types map to four weight categories.** `ACTIVITY` counts toward activities, `QUIZ` toward quizzes, `ASSIGNMENT` toward assignments and `EXAM` toward the exam, regardless of lesson or module scope. Weights are non-negative whole numbers that total 100; the database also enforces non-negativity and the total. Acceptance: invalid weights are rejected in the action and by the database. | Implemented · Automatically verified · Deployed | `lib/lms/grades.ts`, `app/dashboard/teacher/subjects/[subjectId]/terms/[term]/actions.ts`, `prisma/migrations/20261205000000_add_terms_assessments_grading/migration.sql` | `lib/lms/grades.test.ts` — “weights validation”; PostgreSQL legacy/slot fixtures. |
| **GRD-02** | **The provisional grade uses graded work only and renormalizes.** Category percentage is earned ÷ possible × 100 over graded submissions. The provisional grade weights only categories with at least one graded item and divides by their active weight. A graded zero counts; ungraded items do not. If nothing is graded, the result is `null`, never 0. Acceptance: partial categories renormalize; a graded item in a zero-weight category does not create a provisional grade. | Implemented · Automatically verified · Deployed | `lib/lms/grades.ts`, `lib/lms/student-queries.ts` | `lib/lms/grades.test.ts` — “partial categories renormalize”, “nothing graded returns null”, “provisional ignores ungraded items but counts a graded zero”. |
| **GRD-03** | **The final grade counts every assessment.** Missing, draft and unsubmitted work contributes 0 earned while its maximum still counts as possible. Finalization requires: no `SUBMITTED` (ungraded) submission; every category with nonzero weight has at least one assessment; weights total 100; the term is not finalized; and explicit confirmation if any assessment is still due in the future. Acceptance: each unmet condition returns a specific error and writes nothing; a weighted category with no assessment blocks rather than renormalizes. | Implemented · Automatically verified · Deployed | `app/dashboard/teacher/subjects/[subjectId]/terms/[term]/actions.ts`, `lib/lms/grades.ts` | `lib/lms/grades.test.ts` — “final counts missing items as zero”, “final with a zero-weight category and no assessments”, rounding; PostgreSQL competing-finalizer cases. |
| **GRD-04** | **Finalization is atomic and snapshots each approved student separately.** In one transaction the term is locked and claimed, prerequisites are checked against current weights, assessments and scores, every approved enrollment receives one `TermGrade` row, and the term is marked finalized. Each row stores the four category percentages, final grade, weights and finalizer. Acceptance: a failure rolls back the claim and all rows; duplicate inserts fail; an existing snapshot is never overwritten; students enrolled after finalization receive no snapshot. | Implemented · Automatically verified · Deployed | `app/dashboard/teacher/subjects/[subjectId]/terms/[term]/actions.ts`, `lib/lms/term-write.ts`, `lib/lms/grades.ts` | 51/51 PostgreSQL cases; `finalization.postgres.test.ts` — “snapshot failure rolls back term claim and preserves existing history”; “serialization failure during snapshot insert retries the entire finalization”. |
| **GRD-05** | **A finalized term and its snapshots are immutable.** After finalization no authoring, editing, grading, submission, draft, lesson progress or weight change may alter the term, and no roster decision may create or change a snapshot. Writes are rejected by the same term lock used by finalization. A student approved after finalization sees read-only work and “No grade recorded (enrolled after finalization)”. Acceptance: every late write is rejected; a late approval does not backfill a grade. | Implemented · Automatically verified · Deployed | `lib/lms/term-write.ts`, `lib/lms/student-queries.ts`, `components/lms/student/grade-card.tsx`, `lib/lms/access-review.ts` | PostgreSQL cases for post-finalization retries, lesson progress, roster decisions and both withdrawal orderings. **Historical limitation:** grades finalized before the hardening were not audited for stale weights or another student’s score. |
| **GRD-06** | **Display precision and policy boundaries.** Grades are stored with two decimals and displayed with one. Software defaults are 20/20/30/30; they are not school-approved policy. No DepEd transmutation table, report card or weighted-policy approval exists. Acceptance: the UI shows “—” and “No grade yet” when nothing is graded, and the provisional card states that the grade is subject to completion and grading; no UI claims school approval of the weights. | Implemented · Automatically verified · Deployed | `lib/lms/grades.ts`, `lib/lms/format.ts`, `prisma/schema.prisma` | `lib/lms/grades.test.ts` — “rounding to two decimals”, “formatGrade”. **Known limitation:** approved school weights must be supplied operationally; this repository cannot establish them. |

### CUR — Curriculum management

| ID | Business rule and acceptance criteria | Status | Sources | Tests and limitations |
| --- | --- | --- | --- | --- |
| **CUR-01** | **Each term holds numbered modules 1–18.** A module belongs to one subject and one of `PRELIM`, `MIDTERM`, `FINALS`; `(subject, term, position)` is unique. Creation fills the lowest free position and refuses a nineteenth module. New or renumbered positions outside 1–18 are rejected by a database trigger. Legacy rows outside the range are preserved and do not block unrelated edits. Acceptance: valid positions only on write; existing historical outliers survive migration. | Implemented · Automatically verified · Deployed | `prisma/schema.prisma`, `prisma/migrations/20261208020000_grade10_workflow/migration.sql`, `app/dashboard/teacher/subjects/[subjectId]/terms/[term]/actions.ts`, `lib/lms/curriculum.ts` | PostgreSQL cases — “migration preserves legacy outliers and snapshots without inference”; “slot constraints and stale readiness confirmation”. |
| **CUR-02** | **Each module has six typed component slots.** The kinds are Term Activity, Learning Material, Analysis & Application, Generalization, Evaluation and Assignment. A slot maps to a lesson or an assessment from the same module and term. Compatibility is fixed: Learning Material → lesson; Term Activity → ACTIVITY; Evaluation → QUIZ; Assignment → ASSIGNMENT; Analysis & Application and Generalization → lesson or ACTIVITY. A lesson or assessment can occupy at most one slot. Acceptance: cross-module, cross-term, duplicate and incompatible mappings fail. | Implemented · Automatically verified · Deployed | `prisma/schema.prisma`, `lib/lms/curriculum.ts`, `lib/lms/curriculum-actions.ts`, `components/lms/teacher/curriculum-panel.tsx` | PostgreSQL cases — “exam gating, schedule bounds and mapping integrity”; “slot constraints and stale readiness confirmation”. |
| **CUR-03** | **Published and required flags control completion and readiness.** Completion counts only work in a slot that is both published and required. Readiness also requires at least one published and required slot in every module. An unpublished or optional slot remains visible to authors but does not gate the student or the exam. Acceptance: drafts, unpublished work and optional work do not count toward readiness or completion. | Implemented · Automatically verified · Deployed | `lib/lms/curriculum.ts`, `lib/lms/student-queries.ts` | PostgreSQL workflow cases; `lib/lms/grades.test.ts` is not involved. |
| **CUR-04** | **Grade 10 workflow designation is explicit.** `Subject.grade10Workflow` becomes true only through a manager action; no title, position or role inference occurs. Designation is refused if an active term already has term-exam work, because eligibility could change retroactively. When the flag is false, term exams follow ordinary assessment rules. Acceptance: an undesignated subject has no curriculum or exam-eligibility gate; designation is a normal manager write, and no separate curriculum audit record is kept. | Implemented · Automatically verified · Deployed | `lib/lms/curriculum.ts`, `lib/lms/curriculum-actions.ts`, `app/dashboard/teacher/subjects/[subjectId]/terms/[term]/page.tsx` | PostgreSQL cases — “exam gating, schedule bounds and mapping integrity”. |
| **CUR-05** | **Readiness confirmation checks the whole curriculum.** Confirmation requires 18 modules at positions 1–18, all six slots present in each module, at least one published and required slot per module, and a term exam. The action carries a revision token; a stale token is rejected after any readiness-invalidating change. Acceptance: an incomplete curriculum cannot be confirmed; two authors cannot silently confirm different states. | Implemented · Automatically verified · Deployed | `lib/lms/curriculum.ts`, `lib/lms/curriculum-actions.ts` | PostgreSQL cases — “slot constraints and stale readiness confirmation”. |
| **CUR-06** | **Curriculum changes invalidate readiness and start locks freeze it.** Mapping, publication/required changes, exam schedule changes and edits to a Grade 10 term exam clear `curriculumReadyAt` and increment `curriculumRevision`. Once any student has started the exam, `assertNotStarted` blocks mapping, scheduling, confirmation and withdrawal. The start marker also prevents deletion or reset of a draft from reopening the curriculum. Acceptance: a stale readiness form is refused; edits after the first start are refused. | Implemented · Automatically verified · Deployed | `lib/lms/curriculum.ts`, `lib/lms/assessment-mutations.ts`, `lib/lms/term-write.ts` | PostgreSQL cases — “concurrent first starts preserve the first examStartedAt marker”; “failed draft creation rolls back the start marker”; “omitted instructions survive and stale exam forms are refused”. |
| **CUR-07** | **Learning completion is tracked separately from grades.** Completion counts lesson reads and `SUBMITTED`/`GRADED` submissions for published, required slots, keyed per lesson and assessment so duplicate mappings cannot inflate the count. A draft does not count; an ungraded submission does count; an ungraded zero does not reduce completion. Grades never feed the completion count and completion never changes a score. Acceptance: the completion tally changes only on a lesson read or confirmed submission. | Implemented · Automatically verified · Deployed | `lib/lms/curriculum.ts`, `lib/lms/term-write.ts`, `lib/lms/student-queries.ts` | PostgreSQL workflow cases; submission-integrity suite. **Known limitation:** no separate completion record is exposed; it is computed on read. |

### EXM — Examination eligibility and lifecycle

| ID | Business rule and acceptance criteria | Status | Sources | Tests and limitations |
| --- | --- | --- | --- | --- |
| **EXM-01** | **One term exam per subject-term.** A term assessment must have scope `TERM` and type `EXAM`, with no module or lesson parent. A non-term assessment cannot be an exam. A partial unique index enforces one term exam per subject-term. Acceptance: a second exam is rejected in the action and by the database; invalid scope/type combinations are rejected by a database check. | Implemented · Automatically verified · Deployed | `lib/lms/assessment-mutations.ts`, `prisma/migrations/20261205000000_add_terms_assessments_grading/migration.sql` | PostgreSQL cases — “exam gating, schedule bounds and mapping integrity”. |
| **EXM-02** | **Eligibility applies only to designated Grade 10 subjects and is checked on read and write.** The server explains the first failing condition: confirmed attempt used, term finalized, submission window closed, before the opening time, readiness not confirmed, curriculum incomplete, or required components incomplete. For a designated Grade 10 exam, list queries omit the body and instructions are disclosed only after an explicit start while eligible; a non-designated term exam is an ordinary assessment. Acceptance: an ineligible student cannot read or write the designated exam body; each lock has a specific message. | Implemented · Automatically verified · Deployed | `lib/lms/curriculum.ts`, `lib/lms/student-queries.ts`, `app/dashboard/student/assessments/[assessmentId]/page.tsx`, `lib/lms/submission-write.ts` | PostgreSQL cases — “exam gating, schedule bounds and mapping integrity”; “exam opening and cutoff instants are inclusive”. |
| **EXM-03** | **The exam has an opening time, a due date and an optional hard cutoff.** The opening time cannot be later than the due date. Both opening and cutoff instants are inclusive. The window closes strictly after the cutoff; with no cutoff, ordinary late policy applies until finalization. Acceptance: a student may start at the opening instant and submit at the cutoff instant; earlier or later instants are refused. | Implemented · Automatically verified · Deployed | `lib/lms/curriculum.ts`, `lib/lms/assessment-mutations.ts`, `lib/lms/deadline.ts` | PostgreSQL cases — “exam opening and cutoff instants are inclusive”; “exam gating, schedule bounds and mapping integrity”. |
| **EXM-04** | **Starting is explicit and does not consume the attempt.** “Start exam” requires a designated Grade 10 term exam and current eligibility. It creates a draft and records `SubjectTerm.examStartedAt` in the same transaction. Until confirmation, the student may return to the draft; the attempt is consumed only by a confirmed submission. Acceptance: starting shows the exam instructions; a non-Grade-10 exam cannot use this path; after confirmation no restart or resubmission is possible. | Implemented · Automatically verified · Deployed | `lib/lms/submission-write.ts`, `lib/lms/student-actions.ts`, `app/dashboard/student/assessments/[assessmentId]/page.tsx` | PostgreSQL cases — “concurrent first starts…”, “failed draft creation rolls back the start marker”; submission-integrity suite. |
| **EXM-05** | **The start lock is durable.** The marker survives deletion or reset of the draft and concurrent first starts keep the earliest marker. If the draft insert fails, the marker rolls back with the transaction. `assertNotStarted` checks the marker and any term-exam submission row, so curriculum and schedule cannot be changed after a student begins. Acceptance: deleting a draft does not unlock mapping or scheduling; two simultaneous starts leave one unchanged marker. | Implemented · Automatically verified · Deployed | `lib/lms/submission-write.ts`, `lib/lms/curriculum.ts`, `lib/lms/term-write.ts` | PostgreSQL cases — “concurrent first starts…”, “failed draft creation…” and withdrawal/start orderings. |
| **EXM-06** | **Only one confirmed attempt exists.** A confirmed exam submission is final for that assessment; retries are acknowledged as `already-submitted` without changing answers, time or grade. There is no timer, auto-submit, reset, retake or appeal flow. Acceptance: a retry cannot produce a second attempt or replace stored work. | Implemented · Automatically verified · Deployed | `lib/lms/submission-write.ts`, `lib/lms/student-actions.ts` | `lib/lms/submission-integrity.test.ts`; PostgreSQL retry cases. **Known limitation:** no timer or proctoring; no reopening or additional attempt. |

## 6. Cross-cutting error conditions

| Condition | Response |
| --- | --- |
| No session | Redirect to sign-in with a return path where the page supports it. |
| Unverified email, active ban, missing role, or pending/rejected teacher | Denied academic access; redirect to onboarding or role-appropriate dashboard. |
| Not enrolled, pending or rejected enrollment | Subject access denied; no submission or progress write. |
| Item missing or outside the actor’s subject | Not found or forbidden; identifiers from the form are not trusted. |
| Term finalized | Write rejected with a read-only message; UI renders stored work as read-only. |
| Submission window closed | Write rejected with the cutoff message. |
| Confirmed work already exists | Retry acknowledged; stored work is preserved. |
| Draft being graded | Rejected; only confirmed work can be graded. |
| Score outside 0..maximum | Rejected with the permitted range. |
| Stale review, curriculum form or assessment form | Rejected; the user must refresh. |
| Finalization prerequisites unmet | Specific error; no term marker and no snapshots written. |

## 7. Known limitations and deferred requirements

| Area | Limitation |
| --- | --- |
| Files | No uploads; text and HTTP(S) link only. |
| Assessment engine | No auto-graded quizzes; all work is teacher-graded. |
| Notifications | No email or in-app reminders for upcoming, overdue or graded work. |
| Attempts | One confirmed attempt per assessment; no timer, reset, retake or appeal. |
| Reopening | A finalized term cannot be reopened; snapshots are immutable. |
| Reporting | No report cards, transmutation table, guardian view or section-level reporting. |
| Class structure | One teacher per subject; no sections, schedules or attendance. |
| Curriculum content | Only the seeded Science 10 demo has content; the other seven subjects need operational authoring. |
| Deletion | No module, lesson or assessment deletion UI. |
| Policy | 20/20/30/30 are software defaults, not school-approved weights. |
| Historical records | Grades finalized before the hardening were not audited or repaired. |

## 8. Traceability summary

- Pure rules: `lib/lms/assessment-status.test.ts`, `lib/lms/grades.test.ts`, `lib/lms/terms.test.ts`, `lib/auth/reset-password.test.ts`, `lib/lms/access-review.test.ts`, `lib/lms/submission-integrity.test.ts` (34 regression tests).
- Database, concurrency and workflow: `lib/lms/finalization.postgres.test.ts` and `lib/lms/workflow.postgres-cases.ts` (51 PostgreSQL subtests at the last recording).
- Procedures and last recorded results: [operations.md](../operations.md#automated-testing), [PROGRESS.md](../../PROGRESS.md#verification-ledger).
- Original design rationale: archived [design](../superpowers/specs/2026-12-04-student-dashboard-lms-design.md) and [plan](../superpowers/plans/2026-12-04-student-dashboard-lms-plan.md).
