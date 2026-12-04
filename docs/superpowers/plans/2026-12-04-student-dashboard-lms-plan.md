# Implementation Plan — SBHS LMS Terms, Assessments & Grading

- **Status:** Ready for implementation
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
- Check constraints for weights, scores and assessment scope/parent consistency.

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
2. Run the current baseline:
   ```powershell
   npm run lint
   npm run build
   ```
   Record any pre-existing failures; do not fix unrelated ones.
3. Confirm the database is reachable and migrations are applied:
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
  student    User       @relation(fields: [studentId], references: [id], onDelete: Cascade)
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

-- Scope/parent consistency.
ALTER TABLE "Assessment"
  ADD CONSTRAINT "Assessment_scope_parent_check"
  CHECK (
    ("scope" = 'LESSON' AND "lessonId" IS NOT NULL AND "moduleId" IS NOT NULL) OR
    ("scope" = 'MODULE' AND "lessonId" IS NULL AND "moduleId" IS NOT NULL) OR
    ("scope" = 'TERM' AND "lessonId" IS NULL AND "moduleId" IS NULL AND "type" = 'EXAM')
  );

-- At most one term examination per subject-term.
CREATE UNIQUE INDEX "Assessment_one_term_exam"
  ON "Assessment" ("subjectTermId")
  WHERE "scope" = 'TERM';
```

> A `CHECK` constraint cannot query `Assessment.maxScore`. The upper bound is enforced in `gradeSubmission`; the database guarantees only non-negative scores. If an extra guard is wanted, add an `AFTER INSERT/UPDATE` trigger, but do not block the milestone on it.

Then apply:

```powershell
npx prisma migrate dev
npx prisma generate
```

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

- `scripts/seed.ts` (rewrite the subject/content section; keep the CLI behavior)
- Optionally `scripts/seed-lms.ts` if the file becomes too large; keep `npx tsx scripts/seed.ts` as the entry point.

### 2.1 Grade 10 subjects

Replace the `SUBJECTS` array with:

| Title | Legacy titles to upgrade in place |
| --- | --- |
| English 10 | `English` |
| Filipino 10 | — |
| Mathematics 10 | `Mathematics`, `Foundations of Algebra` |
| Science 10 | `Science`, `Biology: Cells and Systems` |
| Araling Panlipunan 10 | — |
| MAPEH 10 | — |
| TLE 10 | — |
| Values Education 10 | — |

Keep the unpublished draft subject untouched. Do not delete legacy rows: `LessonProgress` cascades from lessons.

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
  - Module 1 · Scientific Method — 3 lessons; one ACTIVITY and one QUIZ; one MODULE assessment.
  - Module 2 · Matter — 3 lessons; one ASSIGNMENT; one MODULE assessment.
  - Module 3 · Energy — 2 lessons; one ACTIVITY; one MODULE assessment.
  - Term exam (scope TERM, type EXAM, max 100).
- **Midterm** — one module with 2 lessons, one lesson-level quiz, one module-level activity, term exam.
- **Finals** — one module with 2 lessons, one lesson-level assignment, term exam.

Due offsets: mix past (`-3`, `-1`) and future (`+2`, `+5`) so students see Missed, Overdue, Pending grading and Not started in the demo.

Other seven subjects: created/published, no modules. `ensureSubjectTerms` still creates their three weight rows.

### 2.3 Idempotent upserts

- Subjects: find by new title, else by legacy title, else create. Update title/description/published.
- SubjectTerms: upsert on `(subjectId, term)`. Never overwrite weights or `finalizedAt` on update.
- Modules: match on `(subjectId, term, position)`; update title; create if missing. Never delete extra modules.
- Lessons: match on `(moduleId, position)`; update title/content; create if missing. Never delete.
- Assessments: match on `(subjectTermId, scope, title)`; update fields; create if missing. Never delete. This is the only place the seed needs a lookup because there is no unique title constraint.
- Demo student: keep the existing email argument. Enroll idempotently. For a few graded assessments, `upsert` on `(assessmentId, studentId)` with status `GRADED`, score, feedback, `gradedById` = teacher.

### 2.4 Command

```powershell
npx tsx scripts/seed.ts
npx tsx scripts/seed.ts student@example.com
```

Run both twice and diff the console output; the second run must report existing rows, not new duplicates.

### Acceptance

- Eight Grade 10 subjects exist.
- Science 10 has 5 modules across three terms and one term exam per term.
- Every subject has three `SubjectTerm` rows with weights 20/20/30/30.
- Re-running the seed produces no duplicates.
- The demo student has graded submissions that produce a non-null provisional grade.

---

## Phase 3 — Domain logic and tests

### Files

- `lib/lms/terms.ts`
- `lib/lms/assessment-status.ts`
- `lib/lms/grades.ts`
- `lib/lms/assessment-status.test.ts`
- `lib/lms/grades.test.ts`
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

`currentTerm` returns the first non-finalized term in order, or `FINALS` when all are finalized.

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

Rules exactly as in the spec §9. A null `dueAt` never produces Missed, Overdue or Submitted late.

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
- Provisional returns `grade: null` when nothing is graded.
- Final returns a number; if a category has no items and zero weight, its percent is `null`.
- Export `formatGrade(value: number | null): string` → `"—"` or one decimal, e.g. `"88.5"`.

### 3.4 Tests

`assessment-status.test.ts` covers:

- no row, before and after due;
- draft before and after due;
- submitted before due, on the due instant, and after due;
- graded (late or not);
- null due date for every stored status.

`grades.test.ts` covers:

- weights validation (negative, non-integer, sum ≠ 100);
- one category with one graded item → that category's percent;
- partial categories renormalize;
- nothing graded → null;
- provisional ignores ungraded items but counts a graded zero;
- final counts missing items as zero;
- final with a zero-weight category and no assessments;
- rounding to two decimals;
- formatGrade.

`package.json`:

```json
"test": "tsx --test lib/lms/assessment-status.test.ts lib/lms/grades.test.ts"
```

Explicit file paths avoid Windows glob differences.

### Acceptance

- `npm test` passes.
- No application code imports Prisma types into these pure modules; they stay unit-testable.

---

## Phase 4 — Access and query helpers

### Files

- `lib/lms/access.ts`
- `lib/lms/student-queries.ts`
- `lib/lms/teacher-queries.ts`
- `lib/lms/format.ts` (dates, grade labels)
- `lib/dashboard/student.ts` (extend the existing home query; do not duplicate it)

### 4.1 Access helpers

Use `auth.api.getSession({ headers: await headers() })` inside actions; pages may use `ensureSessionServer` as today.

```ts
export type AccessFailure = "UNAUTHENTICATED" | "FORBIDDEN" | "NOT_FOUND";

export async function requireSession(): Promise<Session>;

/** Teacher owner or admin. Returns the subject. */
export async function requireSubjectManager(subjectId: string): Promise<{
  session: Session;
  subject: Subject;
}>;

/** Student with an enrollment in the subject. */
export async function requireStudentEnrollment(subjectId: string): Promise<{
  session: Session;
  subject: Subject;
  enrollment: Enrollment;
}>;
```

Implementation details:

- Read the session once per call; do not trust ids from form data.
- `requireSubjectManager` lets `admin` through regardless of `teacherId`.
- Access helpers throw a typed error or return a discriminated union. Pages catch and call `notFound()` / `redirect()`; actions return `{ error }`.
- Put no UI copy in these helpers.

### 4.2 Student queries

`getStudentDashboard(studentId)` — extend the existing function in `lib/dashboard/student.ts`:

- Keep stats, streak, completion and continue-learning.
- For each enrollment, load the current `SubjectTerm` and its assessments plus the student's submissions, then compute the provisional/final grade.
- Add `currentTerm` and `termGrade` to `SubjectCardData`.

`getStudentSubjectPage(studentId, subjectId, term)`:

- Verify enrollment.
- Subject, teacher, all `SubjectTerm` rows.
- Modules for the selected term with lessons and assessments.
- Student's submissions for those assessments.
- `TermGrade` if finalized.
- Derived per-assessment display status.
- Score history for the term.

`getStudentModulePage(studentId, moduleId)`:

- Verify enrollment via `module.subjectId`.
- Module, lessons, module-level assessments, own submissions.

`getStudentLessonPage(studentId, lessonId)`:

- Verify enrollment.
- Lesson, module, term, lesson assessments, own submissions.
- Whether `LessonProgress` exists.

`getStudentAssessmentPage(studentId, assessmentId)`:

- Verify enrollment and that the assessment belongs to the subject.
- Assessment, subject, term, own submission, finalized state.

### 4.3 Teacher queries

`getTeacherDashboard(teacherId, isAdmin)`:

- Owned subjects (or all for admin).
- For each: module counts, finalized terms, pending-grading counts.

`getTeacherTermPage(subjectId, term)`:

- Subject, `SubjectTerm`, modules with lessons and assessments, submission counts, term exam, pending grading count.
- If the `SubjectTerm` row is missing (legacy subject or direct DB insert), create it with default weights on first manager access, then continue. This keeps the term page usable without a full reseed.

`getTeacherModulePage(moduleId)` and `getTeacherLessonPage(lessonId)`:

- Parent context plus assessments and counts.

`getTeacherAssessmentPage(assessmentId)`:

- Assessment, subject, term, enrolled students with their submissions and display status, derived totals.

Use `select` deliberately; avoid loading lesson content on list pages.

### Acceptance

- No page queries Prisma directly; pages call these helpers.
- Every helper enforces enrollment or ownership before returning data.
- Decimal values are converted to `number` or `string` before reaching client components.

---

## Phase 5 — Teacher authoring and grading

### Files

Routes:

- `app/dashboard/teacher/page.tsx` (replace the placeholder)
- `app/dashboard/teacher/subjects/[subjectId]/page.tsx` (redirect to current term)
- `app/dashboard/teacher/subjects/[subjectId]/terms/[term]/page.tsx`
- `app/dashboard/teacher/subjects/[subjectId]/terms/[term]/actions.ts`
- `app/dashboard/teacher/modules/[moduleId]/page.tsx`
- `app/dashboard/teacher/modules/[moduleId]/actions.ts`
- `app/dashboard/teacher/lessons/[lessonId]/page.tsx`
- `app/dashboard/teacher/lessons/[lessonId]/actions.ts`
- `app/dashboard/teacher/assessments/[assessmentId]/page.tsx`
- `app/dashboard/teacher/assessments/[assessmentId]/actions.ts`

Components under `components/lms/teacher/`:

- `subject-card.tsx`
- `term-nav.tsx`
- `module-form.tsx`
- `lesson-form.tsx`
- `assessment-form.tsx`
- `weights-form.tsx`
- `finalize-form.tsx`
- `submissions-table.tsx`
- `grade-form.tsx`

Shared under `components/lms/`:

- `assessment-status-badge.tsx`
- `empty-state.tsx` (reuse `components/ui/empty`)
- `markdown.tsx` (see §7)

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

- Edit title, instructions, due date, max score (max score locked once submissions exist).
- Type/scope/parent locked once submissions exist.
- Submissions table: student name/email, display status, submitted at, score, feedback, grade form.
- Grade form per submission: score (0..max), feedback, save. Re-grading allowed until finalize.

### 5.6 Server actions

All return:

```ts
type ActionResult = { ok: true } | { ok: false; error: string };
```

Use `useActionState` in the corresponding client form. On success call `revalidatePath` and return `{ ok: true }`; optionally `redirect` for create flows.

**`createModule(subjectId, term, title)`**

1. `requireSubjectManager`.
2. Reject if `SubjectTerm.finalizedAt` is set.
3. Count modules for `(subjectId, term)`; reject at 18.
4. Position = max + 1.
5. Create; revalidate the term page.

**`updateModule(moduleId, title)`** — manager; not finalized.

**`createLesson(moduleId, title, content)`** — manager; not finalized; position = max + 1.

**`updateLesson(lessonId, title, content)`** — manager; not finalized.

**`createAssessment(input)`**

1. Manager; not finalized.
2. Validate title, `maxScore > 0`, due date parse, type.
3. Validate scope/parent consistency.
4. TERM scope: type must be EXAM; reject if a TERM assessment already exists.
5. Position = max within its parent (lesson, module, or term).
6. Create; revalidate.

**`updateAssessment(assessmentId, input)`**

1. Manager; not finalized.
2. Load submission count. If > 0, ignore/reject changes to type, scope, moduleId, lessonId, maxScore.
3. Re-validate the final scope/parent tuple.
4. Update; revalidate.

**`updateWeights(subjectTermId, weights)`**

1. Manager; not finalized.
2. Four non-negative integers, sum 100.
3. Update; revalidate term and student-facing paths.

**`gradeSubmission(submissionId, score, feedback)`**

1. Manager; not finalized.
2. Load submission + assessment; validate `0 <= score <= maxScore`.
3. Set `status = GRADED`, `score`, `feedback`, `gradedAt`, `gradedById`.
4. Re-grading is the same action.
5. Revalidate the assessment page and subject/term student paths.

**`finalizeTerm(subjectTermId, confirmFuture)`**

1. Manager; not finalized.
2. Validate weights total 100.
3. Query all assessments in the term with submissions.
4. Reject if any `SUBMITTED` submission has a null score.
5. Reject if any category with a nonzero weight has no assessments.
6. If any `dueAt > now` and `confirmFuture !== true`, reject with a confirmation message.
7. Load enrolled students.
8. In a transaction:
   - Re-read `SubjectTerm` and reject if already finalized (race guard).
   - For each student, build `AssessmentLike[]` using their submission score or `null`; call `computeFinal`.
   - `createMany` `TermGrade` rows.
   - Set `finalizedAt` and `finalizedById`.
9. Revalidate teacher and student paths.

### 5.7 UI rules

- Show a status badge with the display status, not the stored enum.
- Dates: local date/time, with a short "due in 3 days" / "2 days overdue" hint.
- Finalized terms render read-only; hide or disable every form.
- Empty term/module states explain the next action.
- All destructive-looking actions are absent this milestone.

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

- `app/dashboard/student/page.tsx` (update)
- `app/dashboard/student/subjects/[subjectId]/page.tsx`
- `app/dashboard/student/subjects/[subjectId]/actions.ts` (enrollment already exists elsewhere; add none here unless needed)
- `app/dashboard/student/subjects/[subjectId]/modules/[moduleId]/page.tsx`
- `app/dashboard/student/subjects/[subjectId]/modules/[moduleId]/lessons/[lessonId]/page.tsx`
- `app/dashboard/student/subjects/[subjectId]/modules/[moduleId]/lessons/[lessonId]/actions.ts`
- `app/dashboard/student/assessments/[assessmentId]/page.tsx`
- `app/dashboard/student/assessments/[assessmentId]/actions.ts`

Components under `components/lms/student/`:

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

Continue-learning stays based on the first incomplete lesson.

### 6.2 Subject page

Header: subject title, teacher, term tabs.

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
- If not finalized and not graded: textarea + link input; **Save draft** and **Submit**.
- If submitted: show answer, allow edit/resubmit until graded (buttons remain).
- If graded: show score, percent, feedback, no form.
- If finalized: read-only.
- If not enrolled: redirect to the catalogue.

### 6.6 Server actions

**`saveDraft(assessmentId, content, linkUrl)`**

1. `requireStudentEnrollment` via the assessment's subject.
2. Reject if the term is finalized or the submission is `GRADED`.
3. Upsert the submission with `status = IN_PROGRESS`; content/link may both be empty at draft stage.
4. Revalidate the assessment page.

**`submitAssessment(assessmentId, content, linkUrl)`**

1. Same guards.
2. Require at least one of content/link.
3. Upsert with `status = SUBMITTED`, `submittedAt = now`.
4. Late submission is allowed and recorded by `submittedAt`; no penalty.
5. Revalidate the assessment page and subject page.

**`markLessonRead(lessonId)`**

1. Verify enrollment via lesson → module → subject.
2. Upsert `LessonProgress` for the enrollment/lesson.
3. Revalidate the lesson and dashboard.

### 6.7 Navigation

`components/dashboard/nav.tsx` currently shows "Overview" and "Browse subjects" for everyone. Leave it unchanged unless a teacher link is needed for usability; if added, keep it role-agnostic (e.g. always show "Teaching" and let the page gate).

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

Add direct dependencies:

```powershell
npm install react-markdown remark-gfm
```

Create `components/lms/markdown.tsx`:

```tsx
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

export function Markdown({ children }: { children: string }) {
  return (
    <div className="prose prose-sm dark:prose-invert max-w-none">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{children}</ReactMarkdown>
    </div>
  );
}
```

If Tailwind Typography is not installed, use plain spacing classes instead of `prose`, or add `@tailwindcss/typography`. Prefer plain classes to avoid another dependency.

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

1. Sign in as `teacher@example.com`; open `/dashboard/teacher`.
2. Open Science 10 → Preliminary.
3. Create a module (verify the 18-module cap by seeding if needed).
4. Add two lessons; add a lesson activity and a module-level quiz with due dates and max scores.
5. Edit weights: 30/20/30/20; verify the sum indicator and save.
6. Sign in as a second browser profile (or sign out/in) as a student; enroll in Science 10.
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
- Grading lists load all submissions for one assessment; acceptable for a class. Paginate later if a real class size demands it.
- Convert Decimal values once at the query boundary.

### Acceptance

- `npm test`, `npm run lint`, and `npm run build` all pass.
- Manual QA script passes.
- No console errors or hydration warnings on the touched routes.
- The seed is safe to re-run.

---

## 8. Server action contract summary

| Action | Actor | Guards |
| --- | --- | --- |
| `createModule` | owner/admin | not finalized; < 18 modules |
| `updateModule` | owner/admin | not finalized |
| `createLesson` / `updateLesson` | owner/admin | not finalized |
| `createAssessment` | owner/admin | not finalized; valid scope/parent; one TERM exam |
| `updateAssessment` | owner/admin | not finalized; scope/parent/maxScore locked after submissions |
| `updateWeights` | owner/admin | not finalized; sum 100 |
| `gradeSubmission` | owner/admin | not finalized; 0 ≤ score ≤ max |
| `finalizeTerm` | owner/admin | not finalized; no ungraded submitted; category coverage; future confirmation |
| `saveDraft` | enrolled student | not finalized; not graded |
| `submitAssessment` | enrolled student | not finalized; not graded; content or link |
| `markLessonRead` | enrolled student | enrollment |

## 9. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| `Submission` score upper bound needs the parent assessment | Enforce `0 ≤ score ≤ maxScore` in `gradeSubmission`; the DB check covers `score >= 0`. Add a trigger later if needed. |
| Prisma Decimal reaches a client component | Convert to `number`/`string` at the query boundary; never pass `Decimal` objects. |
| Finalization race (two tabs) | Re-read `finalizedAt` inside the transaction; reject the second run. |
| Seed duplicates assessments | Match on `(subjectTermId, scope, title)`; add a unique index later if titles must be unique. |
| Existing enrollment data mixed with new subjects | Upgrade legacy titles in place; do not delete rows. Dev databases may still need a reset for a clean demo. |
| Next 16 caching makes pages stale | `export const instant = false`, `await connection()`, `revalidatePath` after every mutation. |
| Markdown XSS | `react-markdown` escapes HTML by default; do not enable `rehype-raw`. |
| Time zones make a due date look wrong | Store UTC, display local; test around midnight in QA. |
| Over-fetching on subject pages | Select only needed fields; avoid lesson content on lists. |

## 10. Definition of done

- [ ] Migration applied; generated client updated.
- [ ] Seed is idempotent and creates the eight Grade 10 subjects plus Science 10 content and term exams.
- [ ] `npm test` passes for status and grade logic.
- [ ] `npm run lint` and `npm run build` pass.
- [ ] Teacher can author, weight, grade and finalize.
- [ ] Student can enroll, read, draft, submit and see score/feedback.
- [ ] Provisional grade computes and updates; final grade freezes with a snapshot.
- [ ] All seven decisions from spec §17 are implemented.
- [ ] Manual QA script passes.
- [ ] Docs updated if any behavior differs from the spec.

## 11. Follow-ups (not this milestone)

- Real file uploads (Approach B).
- Interactive quizzes with auto-scoring (Approach C).
- Notifications for upcoming and overdue work.
- Reopen/reconsider a finalized term with an audit trail.
- Grade transmutation/report cards.
- Sections, rosters, multiple teachers per subject.
- Parent/guardian view.
- Add the remaining seven subjects' full 18-module content.
