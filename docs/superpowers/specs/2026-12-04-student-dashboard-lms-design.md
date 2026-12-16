# SBHS LMS — Terms, Assessments & Grading

> **Historical document — archived 2026-12-09.**
>
> This is the approved 2026-12-04 milestone design, preserved unchanged for rationale and history. Several rules were later hardened, especially verified email and administrative approval, `acceptUntil` cutoffs, Philippine-time deadline entry, `READ COMMITTED` row locking, Grade 10 component slots, readiness revisions and the durable exam-start marker.
>
> **Do not use this document to infer current behavior.** Use the [current academic workflow specification](../../specifications/academic-workflows.md), [architecture](../../architecture/overview.md), [progress](../../../PROGRESS.md) and [roadmap](../../../ROADMAP.md).
>
> **Addendum (2026-12-16):** routes below written as `/dashboard/teacher/…` now live under `/teacher/…` (student under `/student/…`), and §13's "Finalization: owner or admin only" is superseded — finalization and all teacher writes are owner-teacher only; administrators are read-only Academic Oversight (Option C). Current behavior: [academic-workflows.md](../../specifications/academic-workflows.md) ACC-05/GRD-03…05 and the as-built Teacher specs in this directory.

- **Status:** Approved (historical)
- **Date:** 2026-12-04
- **Scope:** Milestone 1 — Science 10 vertical slice
- **Implementation plan:** [2026-12-04-student-dashboard-lms-plan.md](../plans/2026-12-04-student-dashboard-lms-plan.md)

## 1. Intent

SBHS LMS supports Grade 10. There are eight fixed subjects — English, Filipino, Mathematics, Science, Araling Panlipunan, MAPEH, TLE and Values Education — and each subject runs through three academic terms: Preliminary, Midterm and Finals.

Teachers upload up to 18 modules per term. A module contains lessons and learning materials and carries assessments at two levels: lesson-level and module-level. Each term ends with one term examination. Students read the material, submit activities, quizzes and assignments, and see their status, scores and teacher feedback. Teachers author content, grade submissions and finalize the term. The weighted term grade stays provisional until the teacher finalizes it.

**Milestone 1 proves the complete loop on Science 10.** Once student submission, teacher grading and term-grade computation work together, the same structure carries the other seven Grade 10 subjects with data only, not new code.

### Why now

The current student dashboard only shows enrollment stats and lesson completion. It cannot express terms, graded coursework, deadlines, feedback or a term grade. The SBHS academic workflow needs those before the LMS can be used for a real class.

## 2. Goals

- Subject → term → module → lesson → assessment drill-down for students.
- Lesson-level and module-level assessments, each with a due date, maximum score, submission, stored status, score and feedback.
- One term examination per subject-term.
- Grading weights configured per subject-term, not hard-coded, editable by the subject's teacher or an admin.
- A live provisional weighted term grade with a per-category breakdown.
- A final grade that is frozen when the teacher finalizes the term.
- Teacher authoring and grading pages sufficient to run the loop end to end.
- A generic model so other subjects and terms need seed data only.

## 3. Non-goals

The following are explicitly out of scope for this milestone:

- File uploads. Submissions are text plus an optional link.
- An auto-graded quiz engine. Every assessment is graded by the teacher.
- Email or in-app notifications.
- Separate Progress, Help/FAQ or Student ID profile screens.
- Multiple teachers per subject, class sections, schedules, attendance or report cards.
- Reopening a finalized term or grade appeals.
- Grades 7–9 and 11–12.
- Deletion UI for modules, lessons or assessments.

## 4. Anti-goals

These are failure modes, not features:

- Hard-coded weights or term names inside grade math.
- Storing `overdue` or `missed` as a row status. They must be derived from the clock.
- Any change to a finalized term grade.
- A teacher editing or grading a subject they do not own, or a student reading another student's submission.
- Deleting module/lesson rows and cascading away student progress.
- Freezing zeros for work that was never due.

## 5. Constraints

- Next.js 16 App Router, React 19, Prisma 7 with PostgreSQL.
- Better Auth roles (`teacher`, `student`, `admin`) already gate `/dashboard`.
- Existing models: `Subject`, `Module`, `Lesson`, `Enrollment`, `LessonProgress`.
- Existing browse/enroll flow stays. No roster import this milestone.
- No object storage is configured.
- No test framework is installed. Pure-function tests use `tsx --test` (Node's test runner), not a new dependency.
- Follow the existing Next.js 16 conventions in the repo: dynamic `params` are Promises, session-gated routes set `export const instant = false` and call `await connection()`, server actions re-check auth and call `revalidatePath`.

## 6. Approaches considered

**A — Text/link submissions, one assessment table, compute grades on read, snapshot on finalize. (Chosen)**

The smallest complete loop: author → submit → grade → weighted grade → finalize. No storage service, no auto-scoring, and the term/assessment spine is reusable when other capabilities arrive.

**B — File uploads through object storage.**

Same spine, but materials and submitted work are PDFs/images via Cloudinary (chosen; `next-cloudinary` is already installed). Uploads are signed server-side and scoped per user/assessment, with a MIME allowlist and size cap. Truer to school paperwork, but adds storage config, upload permissions and size limits before anything is testable. Deferred; additive.

**C — Interactive quiz engine with question/choice/attempt tables and auto-scoring.**

Closest to "take a test" literally, but the largest piece and it changes what a submission means. Deferred; additive.

A was chosen because it proves the request → submit → grade → weighted grade → finalize loop with the least infrastructure, and B and C can be added later without changing the term/assessment structure.

## 7. Hierarchy

```
Subject (Grade 10 subject, one owning teacher)
└── Term (Preliminary | Midterm | Finals)
    ├── SubjectTerm config (weights, finalized state)
    ├── Module 1..18 (per subject-term)
    │   ├── Lesson (markdown material)
    │   │   └── Assessment (scope = LESSON)
    │   └── Assessment (scope = MODULE)
    └── Term Examination (Assessment, scope = TERM, type = EXAM)
```

`Term` is a fixed enum of three values. `SubjectTerm` is the configuration row that holds weights and the finalized state for one subject in one term.

## 8. Data model

### 8.1 New enums

```prisma
enum Term {
  PRELIM
  MIDTERM
  FINALS
}

enum AssessmentScope {
  LESSON
  MODULE
  TERM
}

enum AssessmentType {
  ACTIVITY
  QUIZ
  ASSIGNMENT
  EXAM
}

enum StoredSubmissionStatus {
  IN_PROGRESS
  SUBMITTED
  GRADED
}
```

### 8.2 SubjectTerm

| Field | Type | Notes |
| --- | --- | --- |
| `id` | String cuid | |
| `subjectId` | String | FK to Subject, cascade delete |
| `term` | Term | |
| `activitiesWeight` | Int | default 20 |
| `quizzesWeight` | Int | default 20 |
| `assignmentsWeight` | Int | default 30 |
| `examWeight` | Int | default 30 |
| `finalizedAt` | DateTime? | null = provisional |
| `finalizedById` | String? | audit only |
| `createdAt` / `updatedAt` | DateTime | |

Constraints: `@@unique([subjectId, term])`; weights are non-negative and must sum to 100 (enforced in app and a database check constraint).

### 8.3 Module changes

Add `term Term @default(PRELIM)`. Change the unique constraint from `(subjectId, position)` to `(subjectId, term, position)`. Existing rows default to `PRELIM`. Maximum 18 modules per subject-term is enforced in the create action, not by a database constraint.

### 8.4 Assessment

| Field | Type | Notes |
| --- | --- | --- |
| `id` | String cuid | |
| `subjectTermId` | String | FK to SubjectTerm |
| `moduleId` | String? | required for MODULE and LESSON scope |
| `lessonId` | String? | required for LESSON scope |
| `scope` | AssessmentScope | |
| `type` | AssessmentType | |
| `title` | String | |
| `instructions` | String? | markdown |
| `dueAt` | DateTime? | null = always open |
| `maxScore` | Decimal(6,2) | > 0 |
| `position` | Int | ordering inside its parent |
| `createdAt` / `updatedAt` | DateTime | |

Rules:

- LESSON requires `lessonId` and `moduleId`.
- MODULE requires `moduleId`, no `lessonId`.
- TERM requires neither and `type` must be `EXAM`.
- `EXAM` is only allowed with `TERM` scope; `LESSON` and `MODULE` use `ACTIVITY`, `QUIZ` or `ASSIGNMENT`.
- At most one TERM assessment per `subjectTermId` (partial unique index).
- `maxScore > 0`.
- A submission score must be between 0 and `maxScore`.

### 8.5 Submission

| Field | Type | Notes |
| --- | --- | --- |
| `id` | String cuid | |
| `assessmentId` | String | FK to Assessment |
| `studentId` | String | FK to User |
| `content` | String? | text answer |
| `linkUrl` | String? | optional external link |
| `status` | StoredSubmissionStatus | default `IN_PROGRESS` |
| `submittedAt` | DateTime? | set on submit |
| `score` | Decimal(6,2)? | set on grade |
| `feedback` | String? | teacher feedback |
| `gradedAt` | DateTime? | |
| `gradedById` | String? | audit only |
| `createdAt` / `updatedAt` | DateTime | |

Constraints: `@@unique([assessmentId, studentId])`. A row is created only when the student saves a draft or submits; absence means "Not started". At least one of `content` or `linkUrl` is required to submit.

### 8.6 TermGrade

| Field | Type | Notes |
| --- | --- | --- |
| `id` | String cuid | |
| `subjectTermId` | String | FK to SubjectTerm |
| `studentId` | String | FK to User |
| `activitiesPct` | Decimal(5,2)? | null only if the category has no assessments and zero weight |
| `quizzesPct` | Decimal(5,2)? | |
| `assignmentsPct` | Decimal(5,2)? | |
| `examPct` | Decimal(5,2)? | |
| `finalGrade` | Decimal(5,2) | |
| `weights` | Json | snapshot of the four weights used |
| `finalizedAt` | DateTime | |
| `finalizedById` | String? | |

Constraint: `@@unique([subjectTermId, studentId])`. The snapshot is what makes a finalized grade immutable after later content or weight edits.

### 8.7 LessonProgress

Reused unchanged for "Mark as read". It feeds the existing streak and completion stats. Marking read is idempotent (`@@unique([enrollmentId, lessonId])` already exists).

## 9. Status rules

Stored status: `IN_PROGRESS`, `SUBMITTED`, `GRADED`.

Display status is derived from the stored status, `dueAt`, `submittedAt` and the current time:

| Condition | Display |
| --- | --- |
| No row, no due date or before due | Not started |
| No row, past due | Missed |
| `IN_PROGRESS`, before due | In progress |
| `IN_PROGRESS`, past due | Overdue |
| `SUBMITTED`, `submittedAt <= dueAt` | Pending grading |
| `SUBMITTED`, `submittedAt > dueAt` | Submitted late |
| `GRADED` | Graded |

A null `dueAt` means the item is always open and can never be missed, overdue or late.

The derivation lives in a pure function in `src/lib/lms/assessment-status.ts`.

## 10. Grade rules

### 10.1 Categories

| Assessment type | Weight category |
| --- | --- |
| `ACTIVITY` | activities |
| `QUIZ` | quizzes |
| `ASSIGNMENT` | assignments |
| `EXAM` | exam |

Lesson-level and module-level assessments both count in the category of their type.

### 10.2 Category percentage

For a category, using only `GRADED` submissions:

```
categoryPct = sum(score) / sum(maxScore) * 100
```

### 10.3 Provisional term grade

```
provisional = sum(categoryPct * weight for categories with >= 1 graded item)
            / sum(weight for those categories)
```

Weights are renormalized over categories that have graded work. If no category has graded work, the provisional grade is **null** and the UI shows "—" and "No grade yet", never `0`.

The UI labels this "Provisional — subject to completion and grading" and shows each category's percentage, weight, and earned/possible points.

### 10.4 Finalization

A teacher finalizes a subject-term for the whole class at once.

Preconditions:

1. No submission in the term has `status = SUBMITTED` (ungraded submitted work blocks finalization).
2. Every category with a nonzero weight has at least one assessment in the term. Return a specific error telling the teacher to add an assessment or set that weight to 0.
3. Weights sum to 100.
4. The term is not already finalized.

Final computation uses **every assessment in the term**. Missing submissions and drafts count as 0:

```
final = sum(categoryPct * weight) / 100
```

Write one `TermGrade` row per student enrolled in the subject, snapshotting the four category percentages, the final grade and the weights used. Set `SubjectTerm.finalizedAt` and `finalizedById` in the same transaction.

If an assessment is still in the future, finalization is allowed only after an explicit confirmation that future work will count as zero.

After finalization:

- No authoring, editing, grading, submission or weight changes in that subject-term.
- Editing an already-graded score is blocked.
- The check is atomic with the write: every such mutation runs through the same `Serializable` finalization lock as `finalizeTerm`, so a change cannot commit after finalization.

### 10.5 Editing before finalization

- Title, instructions and due date stay editable until finalization.
- Type, scope, parent (`moduleId`/`lessonId`) and `maxScore` lock once the assessment has any submissions or grades.
- Re-grading is allowed until finalization.
- Two decimals are stored; one decimal is displayed. No DepEd transmutation table in this milestone.

## 11. Student experience

| Route | Content |
| --- | --- |
| `/dashboard/student` | Existing stats, "continue learning" and subject cards; each subject card shows its current term and provisional/final grade. |
| `/dashboard/student/subjects` | Existing catalogue, seeded with the eight Grade 10 subjects; enroll action unchanged. |
| `/dashboard/student/subjects/[subjectId]` | Enrolled only. Term tabs, term grade card with breakdown, modules with completion, score/status list, term examination card. |
| `/dashboard/student/subjects/[subjectId]/modules/[moduleId]` | Module lessons and module-level assessments with display status. |
| `/dashboard/student/subjects/[subjectId]/modules/[moduleId]/lessons/[lessonId]` | Markdown material, "Mark as read", and the lesson's assessments. |
| `/dashboard/student/assessments/[assessmentId]` | Instructions, due date, max score, display status, submit/edit form (text + optional link), and score/feedback after grading. |

Student guards:

- Must be signed in and enrolled in the subject.
- May read and write only their own submission.
- Cannot submit to a finalized term.
- Cannot edit after the submission is graded.
- A finalized term enrolled after finalization is read-only and shows "No grade recorded (enrolled after finalization)".

Empty states: not enrolled, term with no modules, module with no assessments, term with nothing graded, finalized with no grade.

## 12. Teacher experience

| Route | Content |
| --- | --- |
| `/dashboard/teacher` | Owned subjects, per-term status, grading and finalize entry points. |
| `/dashboard/teacher/subjects/[subjectId]/terms/[term]` | Modules (create up to 18), weights form, term examination, finalize action. |
| `/dashboard/teacher/modules/[moduleId]` | Edit module; create/edit lessons; create/edit module assessments. |
| `/dashboard/teacher/lessons/[lessonId]` | Edit markdown material; create/edit lesson assessments. |
| `/dashboard/teacher/assessments/[assessmentId]` | Edit assessment; submissions table with derived status; per-student score and feedback. |
| `/dashboard/teacher/subjects/[subjectId]` | Optional redirect to the current term. |

Admin can open any subject. Teachers can open only subjects where `subject.teacherId` is their user id. Every server action repeats the check; form ids are never trusted.

## 13. Authorization

- Session required on every route and action.
- Student: enrolled only; own submissions only.
- Teacher: owns the subject, or holds the `admin` role.
- Finalization: owner or admin only.
- `src/lib/lms/access.ts` centralizes `requireSession`, `requireSubjectManager(subjectId)` and `requireStudentEnrollment(subjectId)`. They return typed results; routes translate failures into `notFound()` or `redirect()`.

## 14. Current-term rule

There is no school-calendar table this milestone. The current term is the first non-finalized term in the order `PRELIM → MIDTERM → FINALS`. A missing `SubjectTerm` row counts as non-finalized, so the UI synthesizes all three terms and defaults a missing row to 20/20/30/30. If all three are finalized, the current term is `FINALS`. Term tabs always expose all three terms.

## 15. Seed and sample data

Seed the eight Grade 10 subjects. Preserve existing sample data by mapping the old titles in place, as the current seed already does:

| Old title | New title |
| --- | --- |
| Mathematics | Mathematics 10 |
| Science | Science 10 |
| English | English 10 |

Create Filipino 10, Araling Panlipunan 10, MAPEH 10, TLE 10 and Values Education 10. Leave the unpublished draft subject untouched.

Science 10 content for Milestone 1:

- **Preliminary:** 3 demo modules (of the 18 allowed). Each has 2–3 lessons and:
  - one lesson-level activity, one quiz and one assignment across its lessons;
  - one module-level assessment;
  - due dates relative to seed time so statuses are visible.
  - One Preliminary term exam.
- **Midterm:** one module and its term exam.
- **Finals:** one module and its term exam.
- Every subject × term gets a `SubjectTerm` row with the default 20/20/30/30 weights.
- The existing optional `student@example.com` progress seeding stays, and additionally seeds a few graded submissions so the grade card renders immediately.
- The seed is idempotent: re-running must not duplicate subjects, modules, lessons, assessments or grades.

## 16. Validation and edge cases

- Maximum 18 modules per subject-term; reject the nineteenth.
- Exactly one term exam per subject-term; reject a second.
- Weights: four non-negative integers summing to 100.
- `maxScore > 0`; `score` between 0 and `maxScore`.
- Submission requires `content` or `linkUrl`.
- Cannot submit if not enrolled, if the assessment belongs to another subject, or if the term is finalized.
- Cannot grade if not the subject manager, if the score is out of range, or if the term is finalized.
- Finalize blocks on ungraded submitted work, on a weighted category with no assessments, and on already-finalized terms.
- Drafts do not block finalization; they count as zero.
- Enrollment is idempotent through the existing unique constraint.
- No delete UI; no soft-delete columns.
- Dates are stored in UTC and displayed in local time.

## 17. Decisions made

These were resolved with the design reviewer and are final for this milestone:

1. A category with a nonzero weight but no assessments blocks finalization. No silent renormalization of a final grade.
2. Current term = first non-finalized term; Finals if all are finalized.
3. A submission row appears only on save draft or submit. Drafts count as zero but do not block finalization. Submitted-but-ungraded blocks it. Future-due assessments require explicit confirmation at finalization.
4. No deletion UI. Edit only.
5. Type, scope, parent and max score lock once submissions or grades exist; everything locks at finalization.
6. A null due date means always open.
7. Late enrollment after finalization is read-only with "No grade recorded (enrolled after finalization)"; no backfill.

## 18. Verification

- `tsx --test` unit tests for status derivation, current term and grade computation:
  - every display status, including null due dates;
  - current term with missing rows, unsorted input, and all three finalized;
  - provisional grade with partial categories and renormalization;
  - no graded work returns null;
  - final grade with missing/draft items as zero;
  - weighted math and rounding.
- Migration applied and seed run twice identically.
- `npm run lint` and `npm run build`.
- Manual walkthrough: teacher creates module/lesson/assessment and sets weights; student enrolls, reads, drafts, submits; teacher grades; provisional grade updates; finalization blocks until clean, then freezes; student sees the final grade and breakdown.
