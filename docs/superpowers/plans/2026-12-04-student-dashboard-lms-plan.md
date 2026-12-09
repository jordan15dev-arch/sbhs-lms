# Implementation Plan — SBHS LMS Terms, Assessments & Grading

> **Historical document — archived 2026-12-09.**
>
> This plan guided the December 2026 implementation and is preserved unchanged. The build is complete, but some details were superseded: verified email and administrative approval, `acceptUntil` cutoffs, Philippine-time entry, explicit PostgreSQL row locking at `READ COMMITTED`, six typed curriculum slots, readiness revisions and the exam-start marker. Its manual QA script is not evidence that any walkthrough was executed.
>
> Current behavior: [academic workflow specification](../../specifications/academic-workflows.md). Evidence: [PROGRESS.md](../../../PROGRESS.md). Remaining work: [ROADMAP.md](../../../ROADMAP.md). Two optional paths named below, `scripts/seed-lms.ts` and `src/components/ui/empty`, were never created; the implemented seed entry point is `prisma/seed.ts`.

- **Status:** Historical (implementation complete; plan superseded in part)
- **Date:** 2026-12-04
- **Milestone:** 1 — Science 10 vertical slice
- **Spec:** [2026-12-04-student-dashboard-lms-design.md](../specs/2026-12-04-student-dashboard-lms-design.md)

## 1. Purpose

Build the complete but minimal LMS loop on Science 10:

```
teacher authors term content
  → student enrolls, reads, drafts, submits
    → teacher grades
      → provisional weighted term grade updates
        → teacher finalizes
          → final grade is frozen
```

Once that loop works, the other seven Grade 10 subjects need seed content and a teacher assignment only. No schema or code changes.

## 2. What gets built

**Data layer**

- `Term`, `AssessmentScope`, `AssessmentType`, `StoredSubmissionStatus` enums.
- `SubjectTerm`, `Assessment`, `Submission`, `TermGrade` models.
- `Module.term` and its new unique key.
- Check constraints for weights, scores, assessment scope/parent consistency and the scope/type pairing.

**Domain layer**

- Pure status derivation and grade computation, with unit tests.
- Query helpers for student and teacher pages.
- Authorization helpers shared by pages and server actions.

**Teacher surface**

- Subject list → term page → module/lesson pages → assessment grading page.
- Create/edit modules, lessons, lesson and module assessments.
- Edit weights, finalize a term.

**Student surface**

- Subject → term → module → lesson → assessment.
- Submit text/link work, see status, score and feedback.
- Provisional and final term grade cards with category breakdown.
- "Mark as read" on lessons.

**Seed**

- Eight Grade 10 subjects, Science 10 with three terms of sample content and assessments.
- Default weights for every subject-term.
- Optional demo student submissions so the grade card renders.

## 3. Implementation order

| Phase | Work | Depends on |
| --- | --- | --- |
| 0 | Baseline and branch hygiene | — |
| 1 | Schema, migration, generated client | 0 |
| 2 | Seed Grade 10 subjects and Science 10 content | 1 |
| 3 | Pure domain logic + tests | 1 |
| 4 | Access and query helpers | 1, 3 |
| 5 | Teacher authoring and grading | 2, 4 |
| 6 | Student experience | 2, 4 |
| 7 | Navigation, polish, full verification | 5, 6 |

Teacher pages come before student pages on purpose: real content and grades must exist before the student flow can be exercised.

---

## Phase 0 — Baseline

### Tasks

1. Confirm a clean working tree except for this plan and the spec. Commit them on a feature branch, e.g. `feat/lms-terms-assessments`.
2. Run the current baseline (note: `npm run build` runs `prisma generate && prisma migrate deploy && next build`, so `DATABASE_URL` must be reachable):
   ```powershell
   npm run lint
   npm run build
   ```
   Record any pre-existing failures; do not fix unrelated ones.
3. Confirm the database is reachable and migrations are applied (Prisma CLI automatically loads `prisma.config.ts`):
   ```powershell
   npx prisma migrate status
   ```
4. Confirm the generated client location: `src/generated/prisma` (from `prisma/schema.prisma`).

### Acceptance

- Baseline commands run; known failures documented in the PR description.
- `prisma migrate status` reports the database is up to date.

---

## Phase 1 — Schema and migration

### Files

- `prisma/schema.prisma`
- `prisma/migrations/<timestamp>_add_terms_assessments_grading/migration.sql` (generated, then edited)
- `src/generated/prisma/**` (regenerated)

### 1.1 Add enums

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

### 1.2 Add relations to existing models

`Subject`:

```prisma
subjectTerms SubjectTerm[]
```

`Module`:

```prisma
term Term @default(PRELIM)

@@unique([subjectId, term, position])
```

Remove the old `@@unique([subjectId, position])`. Existing rows default to `PRELIM`, so the new key cannot collide.

`Lesson`:

```prisma
assessments Assessment[]
```

`User`:

```prisma
submissions       Submission[] @relation("SubmissionStudent")
termGrades        TermGrade[]
finalizedTerms    SubjectTerm[] @relation("SubjectTermFinalizer")
gradedSubmissions Submission[] @relation("SubmissionGrader")
```

`Submission` has two relations to `User` (`student` and `gradedBy`), so both must be named:

```prisma
student  User  @relation("SubmissionStudent", fields: [studentId], references: [id], onDelete: Cascade)
gradedBy User? @relation("SubmissionGrader", fields: [gradedById], references: [id], onDelete: SetNull)
```

`SubjectTerm.finalizedBy` and `TermGrade.student` are single relations to `User`, so they can stay unnamed.

### 1.3 Add models

```prisma
model SubjectTerm {
  id              String    @id @default(cuid())
  subjectId       String
  term            Term
  activitiesWeight    Int @default(20)
  quizzesWeight       Int @default(20)
  assignmentsWeight   Int @default(30)
  examWeight          Int @default(30)
  finalizedAt     DateTime?
  finalizedById   String?
  createdAt       DateTime  @default(now())
  updatedAt       DateTime  @updatedAt

  subject     Subject      @relation(fields: [subjectId], references: [id], onDelete: Cascade)
  finalizedBy User?        @relation("SubjectTermFinalizer", fields: [finalizedById], references: [id], onDelete: SetNull)
  assessments Assessment[]
  termGrades  TermGrade[]

  @@unique([subjectId, term])
  @@index([subjectId])
}

model Assessment {
  id             String          @id @default(cuid())
  subjectTermId  String
  moduleId       String?
  lessonId       String?
  scope          AssessmentScope
  type           AssessmentType
  title          String
  instructions   String?
  dueAt          DateTime?
  maxScore       Decimal         @db.Decimal(6, 2)
  position       Int
  createdAt      DateTime        @default(now())
  updatedAt      DateTime        @updatedAt

  subjectTerm SubjectTerm  @relation(fields: [subjectTermId], references: [id], onDelete: Cascade)
  module      Module?      @relation(fields: [moduleId], references: [id], onDelete: Cascade)
  lesson      Lesson?      @relation(fields: [lessonId], references: [id], onDelete: Cascade)
  submissions Submission[]

  @@index([subjectTermId])
  @@index([moduleId])
  @@index([lessonId])
}

model Submission {
  id            String                 @id @default(cuid())
  assessmentId  String
  studentId     String
  content       String?
  linkUrl       String?
  status        StoredSubmissionStatus @default(IN_PROGRESS)
  submittedAt   DateTime?
  score         Decimal?               @db.Decimal(6, 2)
  feedback      String?
  gradedAt      DateTime?
  gradedById    String?
  createdAt     DateTime               @default(now())
  updatedAt     DateTime               @updatedAt

  assessment Assessment @relation(fields: [assessmentId], references: [id], onDelete: Cascade)
  student    User       @relation("SubmissionStudent", fields: [studentId], references: [id], onDelete: Cascade)
  gradedBy   User?      @relation("SubmissionGrader", fields: [gradedById], references: [id], onDelete: SetNull)

  @@unique([assessmentId, studentId])
  @@index([studentId])
}

model TermGrade {
  id             String    @id @default(cuid())
  subjectTermId  String
  studentId      String
  activitiesPct  Decimal?  @db.Decimal(5, 2)
  quizzesPct     Decimal?  @db.Decimal(5, 2)
  assignmentsPct Decimal?  @db.Decimal(5, 2)
  examPct        Decimal?  @db.Decimal(5, 2)
  finalGrade     Decimal   @db.Decimal(5, 2)
  weights        Json
  finalizedAt    DateTime
  finalizedById  String?

  subjectTerm SubjectTerm @relation(fields: [subjectTermId], references: [id], onDelete: Cascade)
  student     User        @relation(fields: [studentId], references: [id], onDelete: Cascade)

  @@unique([subjectTermId, studentId])
  @@index([studentId])
}
```

`Module` also needs `assessments Assessment[]`.

### 1.4 Generate, then add database checks

Create the migration without applying so the raw SQL can be appended:

```powershell
npx prisma migrate dev --create-only --name add_terms_assessments_grading
```

Append to the generated `migration.sql`:

```sql
-- Weights must be non-negative and total 100.
ALTER TABLE "SubjectTerm"
  ADD CONSTRAINT "SubjectTerm_weights_check"
  CHECK (
    "activitiesWeight" >= 0 AND
    "quizzesWeight" >= 0 AND
    "assignmentsWeight" >= 0 AND
    "examWeight" >= 0 AND
    ("activitiesWeight" + "quizzesWeight" + "assignmentsWeight" + "examWeight") = 100
  );

-- Scores are valid only within the assessment maximum.
ALTER TABLE "Assessment"
  ADD CONSTRAINT "Assessment_max_score_check"
  CHECK ("maxScore" > 0);

-- The upper bound (score <= assessment.maxScore) needs the parent row, so it
-- is validated in the server action. Keep the database check to the cheap part.
ALTER TABLE "Submission"
  ADD CONSTRAINT "Submission_score_check"
  CHECK ("score" IS NULL OR "score" >= 0);

-- Scope/parent consistency and the scope/type rule:
-- LESSON/MODULE use ACTIVITY, QUIZ or ASSIGNMENT; only TERM uses EXAM.
ALTER TABLE "Assessment"
  ADD CONSTRAINT "Assessment_scope_parent_check"
  CHECK (
    ("scope" = 'LESSON' AND "lessonId" IS NOT NULL AND "moduleId" IS NOT NULL AND "type" <> 'EXAM') OR
    ("scope" = 'MODULE' AND "lessonId" IS NULL AND "moduleId" IS NOT NULL AND "type" <> 'EXAM') OR
    ("scope" = 'TERM' AND "lessonId" IS NULL AND "moduleId" IS NULL AND "type" = 'EXAM')
  );

-- At most one term examination per subject-term.
CREATE UNIQUE INDEX "Assessment_one_term_exam"
  ON "Assessment" ("subjectTermId")
  WHERE "scope" = 'TERM';
```

> A `CHECK` constraint cannot query `Assessment.maxScore`, and `Assessment_scope_parent_check` only verifies nullability and the scope/type pairing, not cross-table ownership. Upper bounds (`0 < maxScore <= 9999.99`, `0 <= score <= maxScore`) and relational parent consistency (`module.subjectId === subjectTerm.subjectId`, `module.term === subjectTerm.term`, `lesson.moduleId === moduleId`) are enforced in the server actions. If an extra DB guard is wanted, add an `AFTER INSERT/UPDATE` trigger, but do not block the milestone on it.

Then apply:

```powershell
npx prisma migrate dev
npx prisma generate
```

After it applies, run `npx prisma migrate dev` once more and confirm it does not try to drop `Assessment_one_term_exam` (Prisma cannot model a partial unique index). If it does report drift on that index, apply raw-SQL migrations with `npx prisma migrate deploy` and reserve `migrate dev` for schema-only changes.

### 1.5 Migration notes

- Existing modules receive `PRELIM`.
- Dropping `Module_subjectId_position_key` never blocks because the new key includes the term.
- `SubjectTerm` rows are not created by the migration. The seed creates them for every subject × term.
- Keep cascade behavior as written: deleting a subject/term/module removes its assessments, submissions and grades. No delete UI ships this milestone.

### Acceptance

- `npx prisma validate` passes.
- `npx prisma migrate status` is clean.
- `src/generated/prisma` includes the new models and enums.
- A rollback rehearsal on a scratch database succeeds (drop migration, re-apply).

---

## Phase 2 — Seed

### Files

- `prisma/seed.ts` (rewrite the subject/content section; keep the CLI behavior)
- Optionally `scripts/seed-lms.ts` if the file becomes too large; keep `npx tsx prisma/seed.ts` as the entry point.

### 2.1 Grade 10 subjects

Replace the `SUBJECTS` array with:

| Title | Legacy titles to upgrade in place |
| --- | --- |
| English 10 | `English`, `Introduction to Web Development` |
| Filipino 10 | — |
| Mathematics 10 | `Mathematics`, `Foundations of Algebra` |
| Science 10 | `Science`, `Biology: Cells and Systems` |
| Araling Panlipunan 10 | — |
| MAPEH 10 | — |
| TLE 10 | — |
| Values Education 10 | — |

Keep the unpublished draft subject untouched. Do not delete legacy rows: `LessonProgress` cascades from lessons. Note that on an existing dev database, legacy `Science` had 2×4 lessons while `Science 10` Prelim has 3/3/2 lessons, so upgraded databases will retain the 4th lesson in Modules 1 and 2 unless reset.

### 2.2 Term-aware content

Extend the seed types:

```ts
type SeedAssessment = {
  scope: "LESSON" | "MODULE" | "TERM";
  type: "ACTIVITY" | "QUIZ" | "ASSIGNMENT" | "EXAM";
  title: string;
  instructions?: string;
  /** Days from seed time; negative is past. */
  dueOffsetDays?: number;
  maxScore: number;
  lessonIndex?: number; // for LESSON scope
};

type SeedModule = {
  term: "PRELIM" | "MIDTERM" | "FINALS";
  title: string;
  lessons: { title: string; content: string }[];
  assessments: SeedAssessment[];
};
```

Science 10 content:

- **Prelim**
  - Module 1 · Scientific Method — 3 lessons; lesson-level ACTIVITY and QUIZ; one module-level QUIZ.
  - Module 2 · Matter — 3 lessons; lesson-level ASSIGNMENT; one module-level ACTIVITY.
  - Module 3 · Energy — 2 lessons; lesson-level ACTIVITY; one module-level QUIZ.
  - Term exam (scope TERM, type EXAM, max 100).
- **Midterm** — one module with 2 lessons; lesson-level QUIZ; module-level ACTIVITY; term exam.
- **Finals** — one module with 2 lessons; lesson-level ASSIGNMENT; term exam.

Due offsets: mix past (`-3`, `-1`) and future (`+2`, `+5`) so students see Missed, Overdue, Pending grading and Not started in the demo. Seed at least one `SUBMITTED` (ungraded) submission in Prelim so Pending grading actually appears.

Other seven subjects: created/published, no modules. `ensureSubjectTerms` still creates their three weight rows.

### 2.3 Idempotent upserts

- Teacher: in `seedTeacher()`, set `role: "teacher"` when creating `teacher@example.com`. If an existing row has `role` null/empty or a role list that does not include `teacher`, add `teacher` (preserve any existing roles such as `admin`) so signing in lands on `/dashboard/teacher` instead of `/onboarding/role`.
- Subjects: find by new title, else by legacy title, else create. Update title/description/published. **Do not early-return** when `existing` matches by title — continue to upsert `SubjectTerm` rows, modules, lessons, and assessments so re-runs populate missing terms/assessments.
- SubjectTerms: upsert on `(subjectId, term)`. Never overwrite weights or `finalizedAt` on update.
- Modules: match on `(subjectId, term, position)`; update title; create if missing. Never delete extra modules.
- Lessons: match on `(moduleId, position)`; update title/content; create if missing. Never delete.
- Assessments: match `TERM` exams on `(subjectTermId, scope)` (matching `Assessment_one_term_exam`) and `MODULE`/`LESSON` assessments on `(subjectTermId, scope, moduleId, lessonId, title)`; update fields; create if missing. Never delete.
- Demo student: keep the existing email argument. Update `seedStudentProgress` titles from `"English"`, `"Mathematics"`, `"Science"` to `"English 10"`, `"Mathematics 10"`, `"Science 10"`. Enroll `Science 10` idempotently even if other subjects have 0 modules on a fresh DB. Seed the graded submissions in **Prelim** so the current-term card shows a non-null provisional grade, and seed one `SUBMITTED` submission in Prelim so the teacher dashboard and student list show Pending grading. For each, `upsert` on `(assessmentId, studentId)`; graded rows use status `GRADED`, score, feedback, `gradedById` = teacher.

### 2.4 Command

```powershell
npx tsx prisma/seed.ts
npx tsx prisma/seed.ts student@example.com
```

Run both twice and diff the console output; the second run must report existing rows, not new duplicates.

### Acceptance

- Eight Grade 10 subjects exist.
- Science 10 has 5 modules across three terms and one term exam per term.
- Every subject has three `SubjectTerm` rows with weights 20/20/30/30.
- Re-running the seed produces no duplicates.
- The demo student has Prelim graded submissions that produce a non-null provisional grade, plus one submitted-but-ungraded item.

---

## Phase 3 — Domain logic and tests

### Files

- `src/lib/lms/terms.ts`
- `src/lib/lms/assessment-status.ts`
- `src/lib/lms/grades.ts`
- `tests/unit/terms.test.ts`
- `tests/unit/assessment-status.test.ts`
- `tests/unit/grades.test.ts`
- `package.json` (`test` script)
- `tsconfig.json` only if test files need exclusion from the app build (Next already ignores `*.test.ts` for routes).

### 3.1 Terms

```ts
export const TERM_ORDER = ["PRELIM", "MIDTERM", "FINALS"] as const;
export type TermValue = (typeof TERM_ORDER)[number];

export function termLabel(term: TermValue): string; // "Preliminary" | "Midterm" | "Finals"
export function isTermValue(value: string): value is TermValue;
export function currentTerm(terms: { term: TermValue; finalizedAt: Date | null }[]): TermValue;
```

`currentTerm` iterates `TERM_ORDER` rather than trusting the input order. A missing term counts as non-finalized; an empty array returns `PRELIM`; `FINALS` is returned only when all three terms are present and finalized.

### 3.2 Status derivation

Pure signature:

```ts
export type StoredStatus = "IN_PROGRESS" | "SUBMITTED" | "GRADED" | null;

export type DisplayStatus =
  | "NOT_STARTED"
  | "IN_PROGRESS"
  | "MISSED"
  | "OVERDUE"
  | "PENDING_GRADING"
  | "SUBMITTED_LATE"
  | "GRADED";

export function deriveDisplayStatus(input: {
  status: StoredStatus;
  dueAt: Date | null;
  submittedAt: Date | null;
  now: Date;
}): DisplayStatus;
```

Rules exactly as in the spec §9. A null `dueAt` never produces Missed, Overdue or Submitted late. Treat `now <= dueAt` as before due (`NOT_STARTED` / `IN_PROGRESS`) and `now > dueAt` as past due (`MISSED` / `OVERDUE`); for `SUBMITTED`, treat `dueAt === null || submittedAt === null || submittedAt <= dueAt` as `PENDING_GRADING`.

Also export `displayStatusLabel(status): string` and a badge variant map for the UI.

### 3.3 Grades

```ts
export type Category = "activities" | "quizzes" | "assignments" | "exam";

export type Weights = Record<Category, number>;

export type AssessmentLike = {
  type: "ACTIVITY" | "QUIZ" | "ASSIGNMENT" | "EXAM";
  maxScore: number;
  /** null = no graded submission */
  score: number | null;
};

export type CategoryResult = {
  earned: number;
  possible: number;
  percent: number | null;
  weight: number;
  gradedCount: number;
  totalCount: number;
};

export type GradeResult = {
  grade: number | null;
  categories: Record<Category, CategoryResult>;
};

export function weightsTotal(weights: Weights): number;
export function validateWeights(weights: Weights): string | null;

/** Only graded items count; categories with no graded items are renormalized. */
export function computeProvisional(items: AssessmentLike[], weights: Weights): GradeResult;

/**
 * Final: every assessment counts, null score = 0.
 * Callers must ensure every nonzero-weight category has at least one assessment.
 */
export function computeFinal(items: AssessmentLike[], weights: Weights): GradeResult;
```

Implementation notes:

- Map types to categories with a constant; never duplicate the mapping.
- Use `score !== null` to detect graded work; zero is valid.
- Compute percentages with plain numbers; round only at the end.
- `round2(value)` = `Math.round(value * 100) / 100`.
- Provisional returns `grade: null` when nothing is graded **or** when `activeWeightSum === 0` (e.g., graded work exists only in a `0`-weight category — never divide by zero).
- Final returns a number; if a category has no items and zero weight, its percent is `null`. Guard `possible === 0` if a nonzero-weight category has no items instead of returning `NaN`.
- Export `formatGrade(value: number | null): string` → `"—"` or one decimal, e.g. `"88.5"`.

### 3.4 Tests

`terms.test.ts` covers:

- empty input returns `PRELIM`;
- unsorted input is resolved by `TERM_ORDER`;
- a missing `PRELIM` row is treated as current even when `MIDTERM` exists;
- first non-finalized term wins;
- all three finalized returns `FINALS`.

`assessment-status.test.ts` covers:

- no row, before and after due;
- draft before and after due;
- submitted before due, on the due instant (`now === dueAt` / `submittedAt === dueAt`), and after due;
- graded (late or not);
- null due date for every stored status.

`grades.test.ts` covers:

- weights validation (negative, non-integer, sum ≠ 100);
- one category with one graded item → that category's percent;
- partial categories renormalize;
- nothing graded → null;
- graded item only in a `0`-weight category → `null` (no division by zero);
- provisional ignores ungraded items but counts a graded zero;
- final counts missing items as zero;
- final with a zero-weight category and no assessments;
- rounding to two decimals;
- formatGrade.

`package.json`:

```json
"test": "tsx --test tests/unit/terms.test.ts tests/unit/assessment-status.test.ts tests/unit/grades.test.ts"
```

Explicit file paths avoid Windows glob differences.

### Acceptance

- `npm test` passes.
- No application code imports Prisma types into these pure modules; they stay unit-testable.

---

## Phase 4 — Access and query helpers

### Files

- `src/lib/lms/access.ts`
- `src/lib/lms/student-queries.ts`
- `src/lib/lms/teacher-queries.ts`
- `src/lib/lms/format.ts` (dates, grade labels)
- `src/features/performance/student.ts` (extend the existing home query; do not duplicate it)

### 4.1 Access helpers

Use `auth.api.getSession({ headers: await headers() })` inside actions; pages may use `ensureSessionServer` as today.

```ts
export type AccessFailure = "UNAUTHENTICATED" | "FORBIDDEN" | "NOT_FOUND";
export type AccessResult<T> =
  | { ok: true; data: T }
  | { ok: false; reason: AccessFailure };

export async function requireSession(): Promise<AccessResult<Session>>;

/** Teacher owner or admin. */
export async function requireSubjectManager(subjectId: string): Promise<
  AccessResult<{ session: Session; subject: Subject }>
>;

/** Student with an enrollment in the subject. */
export async function requireStudentEnrollment(subjectId: string): Promise<
  AccessResult<{ session: Session; subject: Subject; enrollment: Enrollment }>
>;
```

Implementation details:

- Read the session once per call; do not trust ids from form data.
- `requireSubjectManager` requires `hasAnyRole(session.user.role, ["teacher", "admin"])` and lets `admin` through regardless of `teacherId`.
- `requireStudentEnrollment` requires `parseRoles(session.user.role).includes("student")` and an existing `Enrollment` for `(session.user.id, subjectId)`.
- Expected access failures are values, not exceptions: return `{ ok: false, reason }`. Pages translate `UNAUTHENTICATED` to sign-in, `NOT_FOUND` to `notFound()`, and `FORBIDDEN` to `redirect(...)`; actions return `{ ok: false, error }`. Use one `accessErrorMessage(reason)` helper so the copy is not duplicated.
- Put no UI copy in these helpers.

### 4.2 Student queries

`getStudentDashboard(studentId)` — extend the existing function in `src/features/performance/student.ts`:

- Keep stats, streak, completion and continue-learning.
- Order `modules` by `[{ term: "asc" }, { position: "asc" }]` so `PRELIM → MIDTERM → FINALS` never interleave, and include `moduleId` and `lessonId` in `ContinueItem` so `ContinueCard` links directly to the lesson.
- For each enrollment, build a three-term view from `TERM_ORDER`, synthesizing a default unfinalized row (20/20/30/30) for any missing `SubjectTerm`, then resolve `currentTerm` from that view. If finalized, read the student's snapshotted `TermGrade` row (`null` if enrolled after finalization — never recompute `0`); otherwise load the term's assessments and the student's submissions and call `computeProvisional`.
- Add `currentTerm`, `isFinalized`, and `termGrade` to `SubjectCardData`.
- This resolves the current term and grade per enrollment. With eight subjects the query count is bounded and acceptable; if it grows, group the term/submission lookups into one query per student.

`getStudentSubjectPage(studentId, subjectId, term)`:

- Verify enrollment.
- Subject, teacher, and all three terms synthesized from `TERM_ORDER` (a missing `SubjectTerm` row defaults to 20/20/30/30 unfinalized with no assessments — do not mutate DB on student reads).
- Modules for the selected term with lessons and `MODULE`/`LESSON` assessments; load `TERM`-scope exam separately for the term examination card while including it in grade math and score history.
- Student's submissions for those assessments.
- `TermGrade` if finalized (safely parse `weights` JSON at runtime).
- Derived per-assessment display status.
- Score history for the term.

`getStudentModulePage(studentId, subjectId, moduleId)`:

- Verify enrollment and `module.subjectId === subjectId` (`notFound()` otherwise).
- Module, lessons, module-level assessments, own submissions.

`getStudentLessonPage(studentId, subjectId, moduleId, lessonId)`:

- Verify enrollment, `lesson.moduleId === moduleId`, and `lesson.module.subjectId === subjectId` (`notFound()` otherwise).
- Lesson, module, term, lesson assessments, own submissions.
- Whether `LessonProgress` exists.

`getStudentAssessmentPage(studentId, assessmentId)`:

- Verify enrollment and that the assessment belongs to the subject.
- Assessment, subject, term, own submission, finalized state.

### 4.3 Teacher queries

`getTeacherDashboard(teacherId, isAdmin)`:

- Owned subjects (or all for admin).
- For each: module counts, finalized terms, pending-grading counts.

`ensureSubjectTerm(subjectId, term)`:

- Manager-only lazy backfill: create a missing `SubjectTerm` with default 20/20/30/30 weights and return it. Never call this from student reads.

`getTeacherTermPage(subjectId, term)`:

- Subject, `SubjectTerm` (via `ensureSubjectTerm`), modules with lessons and assessments, submission counts, term exam, pending grading count.

`getTeacherModulePage(moduleId)` and `getTeacherLessonPage(lessonId)`:

- Resolve the parent subject/term, call `ensureSubjectTerm`, then return assessments and counts. This keeps a direct link to a module or lesson usable without a full reseed.

`getTeacherAssessmentPage(assessmentId)`:

- Resolve the assessment's subject/term, call `ensureSubjectTerm`, then return the assessment, enrolled students with their submissions and display status, and derived totals.

Use `select` deliberately; avoid loading lesson content on list pages.

### Acceptance

- No page queries Prisma directly; pages call these helpers.
- Every helper enforces enrollment or ownership before returning data.
- Decimal values are converted to `number` or `string` before reaching client components.

---

## Phase 5 — Teacher authoring and grading

### Files

Routes:

- `src/app/(protected)/teacher/layout.tsx` (read the session, `export const instant = false`, `await connection()`, gate on `hasAnyRole(session.user.role, ["teacher", "admin"])`, else `redirect("/dashboard")`)
- `src/app/(protected)/teacher/page.tsx` (replace the placeholder)
- `src/app/(protected)/teacher/subjects/[subjectId]/page.tsx` (redirect to current term)
- `src/app/(protected)/teacher/subjects/[subjectId]/terms/[term]/page.tsx`
- `src/app/(protected)/teacher/subjects/[subjectId]/terms/[term]/actions.ts`
- `src/app/(protected)/teacher/modules/[moduleId]/page.tsx`
- `src/app/(protected)/teacher/modules/[moduleId]/actions.ts`
- `src/app/(protected)/teacher/lessons/[lessonId]/page.tsx`
- `src/app/(protected)/teacher/lessons/[lessonId]/actions.ts`
- `src/app/(protected)/teacher/assessments/[assessmentId]/page.tsx`
- `src/app/(protected)/teacher/assessments/[assessmentId]/actions.ts`
- `src/lib/lms/assessment-mutations.ts` (shared `createAssessment` / `updateAssessment` implementation so term/module/lesson `actions.ts` don't duplicate it)
- `src/lib/lms/term-write.ts` (`withWritableTerm` + `TermFinalizedError` / `NotFoundError`; the single finalization-lock entry point)
- `package.json` (install `react-markdown` and `remark-gfm` in this phase, before any page imports `Markdown`)

Components under `src/components/lms/teacher/`:

- `subject-card.tsx`
- `term-nav.tsx`
- `module-form.tsx`
- `lesson-form.tsx`
- `assessment-form.tsx`
- `weights-form.tsx`
- `finalize-form.tsx`
- `submissions-table.tsx`
- `grade-form.tsx`

Shared under `src/components/lms/`:

- `assessment-status-badge.tsx`
- `empty-state.tsx` (reuse `src/components/ui/empty`)
- `markdown.tsx` (create it here; dependencies are installed in this phase, styling review in §7)

All session-gated pages:

```ts
export const instant = false;
await connection();
```

Dynamic params are Promises:

```ts
export default async function Page({
  params
}: {
  params: Promise<{ subjectId: string; term: string }>;
}) {
  const { subjectId, term } = await params;
}
```

Validate `term` with `isTermValue`; invalid → `notFound()`.

### 5.1 Teacher dashboard

Show owned subjects. For each: number of modules per current term, finalized state, count of submitted-but-ungraded work. Link to the current term page.

Admins see all subjects. The page header already shows role badges.

### 5.2 Term page

Shows:

- Subject title, term label, finalized state.
- Modules in position order with lesson/assessment counts.
- Create-module form (blocks at 18).
- Term exam card (create or edit).
- Weights form (four inputs, sum shown live; server validates).
- Finalize panel: pending grading count, category coverage warning, future-due warning, confirm checkbox, finalize button.

### 5.3 Module page

- Edit module title.
- Lesson list with create/edit links.
- Module-level assessments with create/edit links.
- Counts of submitted/ungraded.

### 5.4 Lesson page

- Edit lesson title and markdown content.
- Lesson-level assessments with create/edit links.

### 5.5 Assessment page

- Edit title, instructions, due date, max score (max score and type lock once submissions exist; scope and parent `moduleId`/`lessonId` stay immutable after creation).
- Submissions table: student name/email, display status, submitted at, score, feedback, grade form.
- Grade form per submitted/graded submission (`IN_PROGRESS` drafts are shown as status only and cannot be graded until submitted): score (0..max), feedback, save. Re-grading allowed until finalize.

### 5.6 Server actions

Every action used with `useActionState` has the shape:

```ts
type ActionResult = { ok: true } | { ok: false; error: string };

export async function actionName(
  prevState: ActionResult,
  formData: FormData
): Promise<ActionResult>;
```

Read ids and values from `formData` (hidden inputs carry ids), never trust them, and re-load the row before checking ownership. `markLessonRead` may stay a plain `(formData: FormData) => Promise<void>` form action because it has no form state. On success call `revalidatePath` and return `{ ok: true }`; create flows may `redirect(...)` instead of returning state.

**Finalization lock.** A finalized check must be atomic with the write. A plain "reject if finalized, then write" can lose to a concurrent `finalizeTerm` and violate spec §10.4 ("no changes after finalization"). Every teacher mutation below — and `saveDraft`/`submitAssessment` — runs its check and write through `withWritableTerm(subjectTermId, fn)` in `src/lib/lms/term-write.ts`:

```ts
export async function withWritableTerm<T>(
  subjectTermId: string,
  fn: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T>;
```

It opens a `Serializable` transaction, re-reads `SubjectTerm.finalizedAt` with `tx`, throws `TermFinalizedError` when set (and `NotFoundError` when the row is missing), and runs `fn` against the same `tx`. It retries once on `P2034` and re-throws any other error. Actions catch the typed errors and return `{ ok: false, error }`. `finalizeTerm` uses the same `Serializable` isolation and claim, so a mutation either commits before the finalization check or fails/retries and then sees `finalizedAt`. Do not add a second lock mechanism.

**`createModule(prevState, formData)`** — fields: `subjectId`, `term`, `title`

1. Validate `isTermValue(term)` and a non-empty `title`.
2. `requireSubjectManager(subjectId)`; return `{ ok: false, error }` on failure.
3. `const subjectTerm = await ensureSubjectTerm(subjectId, term)`.
4. Run inside `withWritableTerm(subjectTerm.id, ...)`: count modules for `(subjectId, term)`, reject at 18, position = max + 1, create.
5. Revalidate the term page and teacher dashboard.

**`updateModule(prevState, formData)`** — fields: `moduleId`, `title`

1. Load the module; `requireSubjectManager(module.subjectId)`; validate a non-empty `title`.
2. Resolve the module's `SubjectTerm`, then run inside `withWritableTerm`: update the title.
3. Revalidate the term page, module page, and teacher dashboard.

**`createLesson(prevState, formData)`** — fields: `moduleId`, `title`, `content`

1. Load the module; `requireSubjectManager(module.subjectId)`; validate a non-empty `title`.
2. Resolve the module's `SubjectTerm`, then run inside `withWritableTerm`: position = max + 1 within the module, create.
3. Revalidate the module page and teacher dashboard.

**`updateLesson(prevState, formData)`** — fields: `lessonId`, `title`, `content`

1. Load the lesson → module → subject; `requireSubjectManager`; validate a non-empty `title`.
2. Resolve the module's `SubjectTerm`, then run inside `withWritableTerm`: update.
3. Revalidate the lesson page, module page, and teacher dashboard.

**`createAssessment(prevState, formData)`** — fields: `subjectTermId`, `scope`, `moduleId?`, `lessonId?`, `type`, `title`, `instructions?`, `dueAt?`, `maxScore`

1. Load `SubjectTerm`; `requireSubjectManager(subjectTerm.subjectId)`.
2. Validate title, finite `0 < maxScore <= 9999.99` (max 2 decimals), UTC ISO due date parse (client form converts local `<input type="datetime-local">` to UTC ISO string before submit), and enum values for scope/type.
3. Enforce scope/type: `TERM` requires `EXAM`; `LESSON` and `MODULE` require `ACTIVITY`, `QUIZ`, or `ASSIGNMENT`. Reject any other combination.
4. Validate scope/parent consistency **and** relational ownership (`module.subjectId === subjectTerm.subjectId && module.term === subjectTerm.term`; for `LESSON`, `lesson.moduleId === moduleId`).
5. Run inside `withWritableTerm(subjectTermId, ...)`: TERM scope rejects if a TERM assessment already exists; position = max within its parent; create.
6. Revalidate teacher and student subject/term paths.

**`updateAssessment(prevState, formData)`** — fields: `assessmentId`, `title`, `instructions?`, `dueAt?`, `maxScore`, `type`

1. Load assessment → `SubjectTerm`; `requireSubjectManager`.
2. Keep `subjectTermId`, `scope`, `moduleId`, and `lessonId` immutable. For `TERM` scope, keep `type = EXAM`; for `LESSON`/`MODULE`, reject `type = EXAM`.
3. Validate title, `0 < maxScore <= 9999.99`, and UTC ISO due date.
4. Run inside `withWritableTerm(assessment.subjectTermId, ...)`: load the submission count; if > 0, reject any change to `type` or `maxScore` with a specific error; update.
5. Revalidate teacher and student subject/term/assessment paths.

**`updateWeights(prevState, formData)`** — fields: `subjectTermId`, `activitiesWeight`, `quizzesWeight`, `assignmentsWeight`, `examWeight`

1. Load `SubjectTerm`; `requireSubjectManager`; four non-negative integers, sum 100.
2. Run inside `withWritableTerm(subjectTermId, ...)`: update the four weights.
3. Revalidate term, teacher dashboard, and student-facing paths.

**`gradeSubmission(prevState, formData)`** — fields: `submissionId`, `score`, `feedback`

1. Load submission + assessment (`subjectTermId`, `subjectId`, `term`); `requireSubjectManager`.
2. Reject if `submission.status === "IN_PROGRESS"` (only `SUBMITTED` and `GRADED` rows can be graded).
3. Validate finite `0 <= score <= maxScore` (max 2 decimals); trim blank `feedback` to `null`.
4. Run inside `withWritableTerm(assessment.subjectTermId, ...)`: re-read the submission, set `status = GRADED`, `score`, `feedback`, `gradedAt`, `gradedById`.
5. Re-grading is the same action.
6. Revalidate `/dashboard/teacher`, `/dashboard/teacher/subjects/${subjectId}/terms/${term}`, `/dashboard/teacher/assessments/${assessmentId}`, `/dashboard/student`, `/dashboard/student/subjects/${subjectId}`, and the student assessment page.

**`finalizeTerm(prevState, formData)`** — fields: `subjectTermId`, `confirmFuture` (`"on"` when checked)

1. Load `SubjectTerm`; `requireSubjectManager`.
2. Parse `confirmFuture` as `formData.get("confirmFuture") === "on"` and validate weights total 100.
3. Run the whole operation in `prisma.$transaction(async (tx) => { ... }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })`:
   - Re-read `SubjectTerm` with `tx` and reject if already finalized.
   - Load **every** assessment in the term with its submissions eager-loaded (left join). Do not filter to assessments that have submissions; missing submissions count as 0.
   - Reject if any submission has `status = "SUBMITTED"` (ungraded submitted work). Do not rely on `score === null`; `SUBMITTED` is the authoritative ungraded state.
   - Reject if any category with a nonzero weight has no assessments.
   - If any `dueAt > now` and `confirmFuture !== true`, reject with a confirmation message.
   - Atomically claim finalization via `tx.subjectTerm.updateMany({ where: { id: subjectTermId, finalizedAt: null }, data: { finalizedAt: now, finalizedById } })` and reject if `count !== 1`.
   - Load enrolled students with `tx`.
   - For each student, build `AssessmentLike[]` using `sub?.status === "GRADED" && sub.score !== null ? Number(sub.score) : null`; call `computeFinal`.
   - If there are enrolled students, `tx.termGrade.createMany` rows with the four category percentages, `finalGrade`, `weights`, `finalizedAt`, and `finalizedById`.
4. Retry once on a serialization failure (`P2034`); then revalidate teacher dashboard/term/assessment and student dashboard/subject/module/lesson/assessment paths.

### 5.7 UI rules

- Show a status badge with the display status, not the stored enum.
- Dates: local date/time, with a short "due in 3 days" / "2 days overdue" hint.
- Finalized terms render read-only; hide or disable every form.
- Empty term/module states explain the next action.
- All destructive-looking actions are absent this milestone.

### 5.8 Revalidation matrix

| Mutation | Revalidate |
| --- | --- |
| `createModule` | teacher dashboard, term page |
| `updateModule` | teacher dashboard, term page, module page |
| `createLesson` / `updateLesson` | teacher dashboard, module page, lesson page |
| `createAssessment` / `updateAssessment` | teacher dashboard, term page, module/lesson page, student subject/term paths |
| `updateWeights` | teacher dashboard, term page, student subject page |
| `gradeSubmission` | teacher dashboard, term page, assessment page, student dashboard/subject/assessment pages |
| `finalizeTerm` | teacher dashboard, term page, assessment pages, student dashboard/subject/module/lesson/assessment paths |
| `saveDraft` | student assessment page, student subject page |
| `submitAssessment` | student assessment/subject pages, teacher dashboard/term/assessment pages |
| `markLessonRead` | student dashboard, subject, module, lesson pages |

### Acceptance

- A teacher can create a module, lessons and lesson/module assessments, a term exam, and set weights.
- A teacher can grade and re-grade a submission.
- Finalize blocks on each precondition with a specific message.
- After finalize, all teacher forms are read-only.
- Non-owners and students get `notFound()`/redirect, not data.

---

## Phase 6 — Student experience

### Files

Routes:

- `src/app/(protected)/student/page.tsx` (update; link `SubjectCard` to `/dashboard/student/subjects/[subjectId]` and `ContinueCard` to the lesson)
- `src/app/(protected)/student/subjects/page.tsx` (add link to `/dashboard/student/subjects/[subjectId]` when enrolled)
- `src/app/(protected)/student/subjects/[subjectId]/page.tsx` (`searchParams: Promise<{ term?: string }>`, defaulting to `currentTerm` when omitted/invalid)
- `src/app/(protected)/student/subjects/[subjectId]/actions.ts` (enrollment already exists elsewhere; add none here unless needed)
- `src/app/(protected)/student/subjects/[subjectId]/modules/[moduleId]/page.tsx`
- `src/app/(protected)/student/subjects/[subjectId]/modules/[moduleId]/lessons/[lessonId]/page.tsx`
- `src/app/(protected)/student/subjects/[subjectId]/modules/[moduleId]/lessons/[lessonId]/actions.ts`
- `src/app/(protected)/student/assessments/[assessmentId]/page.tsx`
- `src/app/(protected)/student/assessments/[assessmentId]/actions.ts`

Components under `src/components/lms/student/`:

- `term-tabs.tsx`
- `grade-card.tsx`
- `category-breakdown.tsx`
- `assessment-list.tsx`
- `assessment-row.tsx`
- `submission-form.tsx` (client, `useActionState`)
- `mark-read-button.tsx` (client or form action)

### 6.1 Student home

Keep the existing layout and stats. Update `SubjectCard` to show:

- Current term label.
- `88.5` provisional or final grade, with a "Provisional" or "Final" caption.
- "—" when nothing is graded.
- Existing progress bar.

Continue-learning stays based on the first incomplete lesson and links directly to `/dashboard/student/subjects/[subjectId]/modules/[moduleId]/lessons/[lessonId]` (removing the placeholder *"Lesson viewing arrives in the next iteration."* text). Each `SubjectCard` links to `/dashboard/student/subjects/[subjectId]`.

### 6.2 Subject page

Header: subject title, teacher, term tabs. Tabs always render all three terms from `TERM_ORDER`; a missing `SubjectTerm` row shows the default weights and no assessments. Students switch terms with `?term=` so the subject page stays one route; teachers use `/terms/[term]` so a term page is directly shareable.

Grade card:

- Provisional or final grade; finalized date.
- Category bars: percent, weight, earned/possible, "Not graded yet" when applicable.
- Before anything is graded: "No grade yet".
- Finalized with no recorded grade: "No grade recorded (enrolled after finalization)".

Modules list: position, title, lesson count, assessments with status, completion. Link to the module.

Term examination card: due date, status, link to the assessment.

Score history: graded assessments with score/max, percent and feedback link.

### 6.3 Module page

- Module title and term.
- Lessons with read state and lesson assessment statuses.
- Module-level assessments with status and due date.
- Finalized state disables submission links (view only).

### 6.4 Lesson page

- Markdown material.
- "Mark as read" button (idempotent upsert on `LessonProgress`).
- Lesson-level assessments with status; link to each assessment.

### 6.5 Assessment page

- Title, type label, scope label, instructions, due date, max score.
- Status badge and submitted-at.
- If not finalized and not graded: textarea + link input. When `NOT_STARTED` or `IN_PROGRESS`, show **Save draft** and **Submit**.
- If `SUBMITTED`: show answer, allow edit/resubmit via **Update submission** (`submitAssessment`) until graded; hide/disable **Save draft** so submitted work is not silently reverted out of the grading queue.
- If graded: show score, percent, feedback, no form.
- If finalized: read-only.
- If not enrolled: redirect to the catalogue.

### 6.6 Server actions

Both submission actions use the `(prevState, formData)` contract from §5.6 and return `ActionResult`. `markLessonRead` stays a plain form action. Both run inside `withWritableTerm(assessment.subjectTermId, ...)`, the same `Serializable` finalization lock the teacher mutations use.

**`saveDraft(prevState, formData)`** — fields: `assessmentId`, `content`, `linkUrl`

1. Load the assessment → `SubjectTerm`; `requireStudentEnrollment(assessment.subjectTerm.subjectId)`.
2. Run inside `withWritableTerm(assessment.subjectTermId, ...)`:
   - Re-read the submission with `tx`.
   - Reject if the submission is already `SUBMITTED` or `GRADED`.
   - Validate non-empty `linkUrl` uses `http:` or `https:` (reject `javascript:` or invalid URLs).
   - Upsert with `status = IN_PROGRESS`; content/link may both be empty at draft stage.
3. Revalidate the assessment page and the student subject page.

**`submitAssessment(prevState, formData)`** — fields: `assessmentId`, `content`, `linkUrl`

1. Load the assessment → `SubjectTerm`; `requireStudentEnrollment(assessment.subjectTerm.subjectId)`.
2. Run inside `withWritableTerm(assessment.subjectTermId, ...)`:
   - Re-read the submission with `tx`.
   - Reject if `GRADED`.
   - Validate non-empty `linkUrl` uses `http:` or `https:`.
   - Require at least one of trimmed `content` / `linkUrl`.
   - Upsert with `status = SUBMITTED`, `submittedAt = now`.
3. Late submission is allowed and recorded by `submittedAt`; no penalty.
4. Revalidate the student assessment/subject pages **and** `/dashboard/teacher`, `/dashboard/teacher/subjects/${subjectId}/terms/${term}`, `/dashboard/teacher/assessments/${assessmentId}`.

`withWritableTerm` re-reads `SubjectTerm.finalizedAt` inside the same `Serializable` transaction as the upsert, so a submission that starts before finalization either commits before the finalization check or retries and then sees `finalizedAt`. The `updateMany` claim alone does not close this.

**`markLessonRead(formData)`** — field: `lessonId`

1. Verify enrollment via lesson → module → subject.
2. Upsert `LessonProgress` for the enrollment/lesson.
3. Revalidate `/dashboard/student`, the subject page, the module page, and the lesson page.

### 6.7 Navigation

`src/components/dashboard/nav.tsx` currently shows "Overview" and "Browse subjects" for everyone. Add a role-agnostic `"Teaching"` link to `/dashboard/teacher` (gated by `/dashboard/teacher/layout.tsx`) so dual-role `teacher+student` users can reach `/dashboard/teacher` when `/dashboard` routes them to `/dashboard/student`.

### Acceptance

- A student can navigate subject → term → module → lesson → assessment.
- Draft and submit work; statuses change correctly.
- Scores and feedback appear after grading.
- The provisional grade updates without a reload after grading.
- A finalized term is read-only with the final breakdown.
- An unenrolled student cannot open another student's assessment.

---

## Phase 7 — Polish and verification

### 7.1 Markdown rendering

The dependencies and `src/components/lms/markdown.tsx` were created in Phase 5. Use this section to review and finish the element styling (since `@tailwindcss/typography` is not installed, `prose` classes would be no-ops):

```tsx
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

export function Markdown({ children }: { children: string }) {
  return (
    <div className="space-y-3 text-sm leading-relaxed">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => <h1 className="text-xl font-semibold">{children}</h1>,
          h2: ({ children }) => <h2 className="text-lg font-semibold">{children}</h2>,
          h3: ({ children }) => <h3 className="text-base font-semibold">{children}</h3>,
          ul: ({ children }) => <ul className="list-disc space-y-1 pl-5">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal space-y-1 pl-5">{children}</ol>,
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-4"
            >
              {children}
            </a>
          ),
          code: ({ children }) => (
            <code className="rounded bg-muted px-1 py-0.5 text-xs">{children}</code>
          ),
          pre: ({ children }) => (
            <pre className="overflow-x-auto rounded bg-muted p-3 text-xs">{children}</pre>
          ),
          blockquote: ({ children }) => (
            <blockquote className="border-l-2 pl-3 text-muted-foreground">{children}</blockquote>
          ),
          table: ({ children }) => (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">{children}</table>
            </div>
          ),
          th: ({ children }) => (
            <th className="border-b px-2 py-1 font-medium">{children}</th>
          ),
          td: ({ children }) => (
            <td className="border-b px-2 py-1 align-top">{children}</td>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
```

### 7.2 Copy and states

Review every empty state, error message and button label. Use the existing shadcn components (`Card`, `Badge`, `Progress`, `Tabs` if needed, `Table`, `Input`, `Textarea`, `Button`, `Empty`, `Alert`). No new design system.

### 7.3 Tests

```powershell
npm test
npm run lint
npm run build
```

Unit tests cover the pure logic. Add no integration framework this milestone.

### 7.4 Manual QA script

Use a fresh database or the seeded one.

1. Sign in as `teacher@example.com` (seeded without a password — use magic link and copy the URL from the dev server console) and open `/dashboard/teacher`.
2. Open Science 10 → Preliminary.
3. Create a module (verify the 18-module cap by seeding if needed).
4. Add two lessons; add a lesson activity and a module-level quiz with due dates and max scores.
5. Edit weights: 30/20/30/20; verify the sum indicator and save.
6. Sign up a student account (or use an existing one), run `npx tsx prisma/seed.ts student@example.com`, then sign in as that student and enroll in Science 10.
7. Open the subject, switch terms, open a lesson, mark it read.
8. Save a draft, then submit; verify "Pending grading".
9. Attempt submission in a finalized term (after step 13) and verify it is blocked.
10. Back as the teacher, grade the submission with feedback; verify the student's provisional grade and category bar update.
11. Create a second submission after the due date; verify "Submitted late".
12. Try to finalize with an ungraded submitted item; verify the specific error.
13. Remove the ungraded item by grading it; finalize. Verify the confirmation for future-due work.
14. As the student, verify the final grade, breakdown, finalized date, and read-only forms.
15. Attempt to edit the term as the teacher; verify everything is read-only.
16. Sign in as a non-owner teacher and a student from another subject; verify 404/redirect.

### 7.5 Performance sanity

- The student subject page should issue a bounded number of queries (one per level, not one per lesson).
- The student dashboard resolves the current term and grade per enrollment. With eight subjects this is bounded; if it grows, group the term/submission lookups into one query per student.
- Grading lists load all submissions for one assessment; acceptable for a class. Paginate later if a real class size demands it.
- Convert Decimal values once at the query boundary.

### Acceptance

- `npm test`, `npm run lint`, and `npm run build` all pass.
- Manual QA script passes.
- No console errors or hydration warnings on the touched routes.
- The seed is safe to re-run.

---

## 8. Server action contract summary

All actions except `markLessonRead` use the `(prevState, formData)` shape; ids come from form data and are re-loaded and re-checked. Every mutation that must not land after finalization runs its check and write through `withWritableTerm` (`Serializable`, re-reads `SubjectTerm.finalizedAt`). `markLessonRead` is a plain `(formData)` form action.

| Action | Actor | Guards |
| --- | --- | --- |
| `createModule` | owner/admin | `withWritableTerm`; < 18 modules |
| `updateModule` | owner/admin | `withWritableTerm` |
| `createLesson` / `updateLesson` | owner/admin | `withWritableTerm` |
| `createAssessment` | owner/admin | `withWritableTerm`; valid scope/parent + subject/term ownership; `EXAM` only for `TERM`; `0 < maxScore <= 9999.99`; one TERM exam |
| `updateAssessment` | owner/admin | `withWritableTerm`; `subjectTerm`/scope/parent immutable; type/maxScore locked after submissions |
| `updateWeights` | owner/admin | `withWritableTerm`; sum 100 |
| `gradeSubmission` | owner/admin | `withWritableTerm`; status `SUBMITTED`/`GRADED`; `0 <= score <= maxScore` |
| `finalizeTerm` | owner/admin | `Serializable` transaction; atomic claim; no `SUBMITTED` submissions; category coverage; future confirmation |
| `saveDraft` | enrolled student | `withWritableTerm`; status `NOT_STARTED`/`IN_PROGRESS`; valid `http(s)` `linkUrl` |
| `submitAssessment` | enrolled student | `withWritableTerm`; not graded; valid `http(s)` `linkUrl`; content or link |
| `markLessonRead` | enrolled student | enrollment |

## 9. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| `Submission` score upper bound or parent/term ownership | Enforce `0 ≤ score ≤ maxScore` and parent subject/term ownership in server actions; DB checks cover `score >= 0` and nullability. Add triggers later if needed. |
| Prisma Decimal reaches a client component | Convert to `number`/`string` at the query boundary; never pass `Decimal` objects. |
| Finalization race (two tabs, late submission, or late grade/edit) | `finalizeTerm` and every mutation that checks `finalizedAt` (authoring, weights, grading, `saveDraft`/`submitAssessment`) run through `withWritableTerm` or the same `Serializable` transaction, so the check and write are atomic. Retry once on `P2034`. The `updateMany` claim alone only prevents double-finalization. Optionally add a DB trigger rejecting child writes to finalized terms. |
| Seed duplicates assessments | Match `TERM` on `(subjectTermId, scope)` and `MODULE`/`LESSON` on `(subjectTermId, scope, moduleId, lessonId, title)`. |
| Existing enrollment data mixed with new subjects | Upgrade legacy titles in place; do not delete rows. Dev databases may still need a reset for a clean demo. |
| Next 16 caching makes pages stale | `export const instant = false`, `await connection()`, `revalidatePath` after every mutation. |
| Markdown XSS or `javascript:` links | `react-markdown` escapes HTML by default (no `rehype-raw`); validate `http:`/`https:` on `linkUrl`. |
| Time zones make a due date look wrong | Client forms convert local `datetime-local` to UTC ISO strings before submit and format UTC back to local for edit; test around midnight in QA. |
| Over-fetching on subject pages | Select only needed fields; avoid lesson content on lists. |

## 10. Definition of done

- [ ] Migration applied; generated client updated.
- [ ] Seed is idempotent and creates the eight Grade 10 subjects plus Science 10 content and term exams.
- [ ] `npm test` passes for current-term, status and grade logic.
- [ ] `npm run lint` and `npm run build` pass.
- [ ] Teacher can author, weight, grade and finalize.
- [ ] Student can enroll, read, draft, submit and see score/feedback.
- [ ] Assessment type/scope pairing is enforced in the action and the DB check.
- [ ] Every finalized check is atomic with its write (`withWritableTerm` / `Serializable`); no authoring, weight, grade or submission change can land after finalization.
- [ ] The UI synthesizes all three terms when `SubjectTerm` rows are missing.
- [ ] Provisional grade computes and updates; final grade freezes with a snapshot.
- [ ] All seven decisions from spec §17 are implemented.
- [ ] Manual QA script passes.
- [ ] Docs updated if any behavior differs from the spec.

## 11. Follow-ups (not this milestone)

- Real file uploads (Approach B). `next-cloudinary` is already in `package.json` and is kept for this milestone: signed server uploads for student submissions and lesson/module materials, scoped per user/assessment, with a MIME allowlist and size cap. Not implemented in Milestone 1.
- Interactive quizzes with auto-scoring (Approach C).
- Notifications for upcoming and overdue work.
- Reopen/reconsider a finalized term with an audit trail.
- Grade transmutation/report cards.
- Sections, rosters, multiple teachers per subject.
- Parent/guardian view.
- Add the remaining seven subjects' full 18-module content.
