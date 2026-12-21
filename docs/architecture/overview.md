# System architecture

Current as of 2026-12-09. This document describes structure and guarantees. Functional rules live in [specs/academic-workflows.md](../specifications/academic-workflows.md); procedures live in [operations.md](../deployment/operations.md).

## 1. System overview

SBHS LMS is a single Next.js application. Server components render role-specific dashboards, server actions perform writes, and Prisma talks to PostgreSQL through the `@prisma/adapter-pg` driver adapter. Better Auth owns identity, sessions, email verification and OAuth through the route handler at `src/app/api/auth/[...all]/route.ts`.

There is no separate application API service, background worker, queue or scheduled job in this repository. All academic authorization and state checks happen in the request path. Email is sent through Resend from Better Auth callbacks.

Production is deployed on Vercel from `main` at `https://sbhs-lms-six.vercel.app`. The custom domain is configured in Vercel but is not recorded here. A separate GitHub workflow deploys the Prisma Cloud service under `cloud/`; it is not the application deployment path.

## 2. Technology stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 16 App Router, React 19, TypeScript strict mode |
| Styling / UI | Tailwind CSS 4, shadcn-style components, Base UI, Lucide icons |
| Data | Prisma 7, `@prisma/adapter-pg`, PostgreSQL |
| Auth | Better Auth with Prisma adapter; admin, username, magic link, passkey, API key, multi-session and organization plugins |
| Email | Resend + React Email |
| Tests | Node test runner via `tsx --test`; PGlite for in-process PostgreSQL |
| Deployment | Vercel; Prisma Cloud workflow for the separate `cloud/` service |

## 3. Directory structure

| Path | Responsibility |
| --- | --- |
| `src/app/` | App Router pages, layouts and route-level server actions. |
| `src/app/(auth)/auth/[path]/` | Better Auth sign-in, sign-up, verification and related screens. |
| `src/app/onboarding/role/` | Role selection; Student is a direct choice, Teacher creates a review request. |
| `src/app/(protected)/` | Session-gated workspaces with role-matched shells, plus the `/home` role dispatcher. |
| `src/app/(protected)/admin/` | Teacher and enrollment review queue and approval history. |
| `src/app/(protected)/teacher/` | Subject list, term, module, lesson and assessment authoring/grading. |
| `src/app/(protected)/student/` | Subject list, subject/term view, module, lesson and assessment submission. |
| `src/app/(protected)/admin/[path]/` | Better Auth admin user management UI. |
| `src/app/(protected)/settings/[path]/` | Account settings screens. |
| `src/components/lms/` | Teacher and student LMS presentation components. |
| `src/components/sign/` | Shared Yellow Signs tokens/classes and the grade tile (student + teacher shells). |
| `src/components/auth/`, `src/components/ui/` | Auth flows and shared UI primitives. |
| `src/server/auth/auth.ts` | Better Auth server configuration and email callbacks. |
| `src/lib/auth-client.ts` | Better Auth browser client. |
| `src/lib/roles.ts` | Role parsing, onboarding change rules and effective academic roles. |
| `src/lib/lms/access.ts` | Page/action authorization helpers. |
| `src/lib/lms/access-review.ts` | Transactional administrative approval decisions. |
| `src/lib/lms/term-write.ts` | Term transactions, row locks and finalization guard. |
| `src/lib/lms/submission-write.ts` | Draft, confirmation and exam-start writes. |
| `src/lib/lms/curriculum.ts` | Grade 10 readiness, completion and exam eligibility. |
| `src/lib/lms/grades.ts` | Pure provisional and final grade math. |
| `src/lib/lms/*-queries.ts` | Read models for teacher and student pages. |
| `prisma/schema.prisma` | Application data model. |
| `prisma/migrations/` | Eight application migrations. |
| `scripts/` | Migration runner, seed, role helper and auth diagnostics. |
| `cloud/` | Separate Prisma Cloud service; not the application runtime. |
| `docs/` | Current documentation plus archived historical design/plan. |

Next.js 16 conventions used here: dynamic route `params` are Promises, session-gated routes set `export const instant = false` and call `await connection()`, and server actions repeat authorization instead of trusting form IDs. See `AGENTS.md` for the repository rule to consult local Next.js documentation before changing framework behavior.

## 4. Route map

| Route | Audience | Notes |
| --- | --- | --- |
| `/home` | Any academic role | Role dispatcher: student, then teacher, then admin (legacy `/dashboard` name). |
| `/admin` (+ `/reviews`, `/users`, `/subjects`, `/history`) | Admin | Unified workspace: paged review queues, users, subjects, audit history. |
| `/teacher` | Approved teacher or admin (admin read-only) | Dashboard: totals, awaiting-grading queue, recent activity, owned subjects. |
| `/teacher/subjects/[subjectId]` | Subject manager | Redirects to the current term (first non-finalized, else FINALS). |
| `/teacher/subjects/[subjectId]/terms/[term]` | Subject manager | Weights, finalize, curriculum panel, term exam, modules. |
| `/teacher/modules/[moduleId]` | Subject manager | Module details, lessons, module assessments. |
| `/teacher/lessons/[lessonId]` | Subject manager | Lesson material and lesson assessments. |
| `/teacher/assessments/[assessmentId]` | Subject manager | Assessment editing, overview counts, submissions grading. |
| `/student` | Student | Progress summary and subject cards (student-only, server-enforced). |
| `/student/subjects` | Any academic role | Published catalogue; enrollment controls for students only, read-only for teacher/admin. |
| `/student/calendar` | Student | Upcoming deadlines (student-only, server-enforced). |
| `/student/help` | Student | Student help (student-only, server-enforced). |
| `/student/subjects/[subjectId]` | Approved student | Term tabs, grade card, modules, exam card. |
| `/student/subjects/[subjectId]/modules/[moduleId]` | Approved student | Lessons and module assessments. |
| `/student/subjects/[subjectId]/modules/[moduleId]/lessons/[lessonId]` | Approved student | Material, mark-as-read and lesson assessments. |
| `/student/assessments/[assessmentId]` | Approved student | Instructions, status, draft/submit, score and feedback. |

Term is a fixed enum: `PRELIM`, `MIDTERM`, `FINALS`. The UI synthesizes missing `SubjectTerm` rows around the application, but academic writes only use persisted terms; `ensureSubjectTerm` creates one for teacher authoring. The current term is the first non-finalized term in order, or `FINALS` when all three are finalized.

## 5. Data model

```text
User (Better Auth identity, role, teacherReview)
 ├── Subject.teacherId                  one owning teacher per subject
 │    ├── Module (subjectId, term, position 1..18)
 │    │    ├── Lesson (moduleId, position)
 │    │    └── Assessment (scope LESSON | MODULE | TERM)
 │    │         └── CurriculumSlot (moduleId, kind) -> Lesson or Assessment
 │    ├── Enrollment (studentId, subjectId, reviewStatus)
 │    │    └── LessonProgress (enrollmentId, lessonId)
 │    └── SubjectTerm (subjectId, term, weights, readiness, finalization)
 │         ├── Assessment (subjectTermId)
 │         │    └── Submission (assessmentId, studentId, status, score)
 │         └── TermGrade (subjectTermId, studentId, frozen percentages)
 └── AuditEvent (+ legacy AccessDecision, frozen) administrative history
```

### Key models and constraints

| Model | Important fields | Uniqueness / integrity |
| --- | --- | --- |
| `User` | `role`, `emailVerified`, `teacherReview`, `banned`, `banExpires` | Better Auth tables; `role` is a single value (`student`/`teacher`/`admin`) since migration `20261210140100` normalized legacy comma-separated strings (ADR 0001 OPEN-1). |
| `Subject` | `teacherId`, `published`, `gradeLevel`, `juniorHighWorkflow` | One teacher; `gradeLevel` defaults to `GRADE_10` and is a catalog label only; workflow flag defaults false. |
| `Module` | `subjectId`, `term`, `position` | `@@unique([subjectId, term, position])`; position trigger 1–18. |
| `Lesson` | `moduleId`, `position`, markdown `content` | `@@unique([moduleId, position])`. |
| `Enrollment` | `studentId`, `subjectId`, `reviewStatus` | `@@unique([studentId, subjectId])`; status `PENDING`/`APPROVED`/`REJECTED`. |
| `LessonProgress` | `enrollmentId`, `lessonId` | `@@unique([enrollmentId, lessonId])`; idempotent reads. |
| `SubjectTerm` | weights, `finalizedAt`, `curriculumReadyAt`, `curriculumRevision`, `examStartedAt`, `examOpensAt` | `@@unique([subjectId, term])`. |
| `Assessment` | scope, type, `dueAt`, `acceptUntil`, `maxScore`, `position` | Scope/parent check; one term exam per subject-term; `maxScore > 0`. |
| `Submission` | `status`, `submittedAt`, `score`, `feedback` | `@@unique([assessmentId, studentId])`; score non-negative; upper bound checked in action. |
| `TermGrade` | four category percentages, `finalGrade`, `weights` JSON | `@@unique([subjectTermId, studentId])`; insert-only snapshots. |
| `CurriculumSlot` | `(moduleId, kind)`, `published`, `required`, lesson or assessment target | Composite primary key; target unique; compatibility enforced by SQL. |
| `AccessDecision` | reviewer/target snapshots, subject snapshot, decision, time | Legacy, frozen: rows copied once into `AuditEvent` (migration `20261210140000`); no new writes. |
| `AuditEvent` | actor/target/subject snapshots, `AuditAction`, internal reason, before/after JSON, time | Append-only unified administrator record (ADR 0001 §5); one row per administrator action, written in the same transaction where the domain layer owns the change. |

### Database-only guarantees

Some rules are enforced by SQL as well as application code:

- `SubjectTerm` weights are non-negative and sum to exactly 100.
- `Assessment.maxScore > 0`; `Submission.score` is non-negative (the upper bound is checked against the parent assessment in the action).
- Assessment scope and parent are consistent: `LESSON` requires module and lesson, `MODULE` requires module only, `TERM` requires neither; only `TERM` may be `EXAM`.
- A partial unique index permits at most one `TERM` assessment per subject-term.
- `Module.position` is validated to 1–18 on insert or renumber. Legacy rows outside the range are preserved and do not block unrelated edits, but any new write must use a valid position.
- `CurriculumSlot` has composite foreign keys so a target must belong to the same module, and a check constraint limits which component kinds can point at which lesson or assessment type.

## 6. Authorization layers

Authorization is repeated at several layers. A failure at any layer denies the operation.

1. **Identity** — Better Auth session from the request headers. Password, Google, magic link and passkey sessions are treated identically.
2. **Effective academic role** — `academicRoles()` requires `emailVerified`, rejects an active ban, and removes the `teacher` role unless `teacherReview === "APPROVED"`. Roles are read from the database, not trusted from JWT claims or form data.
3. **Route/action gate** — `requireSession`, `requireSubjectManager` or `requireStudentEnrollment` in `src/lib/lms/access.ts`. A subject manager is the owning teacher or any admin. A student needs an `APPROVED` enrollment.
4. **Viewer-role shell selection (presentation only)** — route layouts pick chrome by the viewer's effective role (student → `StudentShell`, teacher → Teacher sign shell, admin → Admin `DashboardShell`; Settings follows the same rule). Shell choice never grants access: the gates above still decide every read/write, and student-only routes reject non-students server-side regardless of which shell rendered. See the [teacher dashboard & navigation spec](../superpowers/specs/2026-12-16-teacher-dashboard-and-navigation-design.md) for the route × role table.
4. **Transaction re-check** — academic writes call `withTermTransaction`, which locks the term, then re-reads the subject owner and the actor's role under `FOR SHARE`. Submission writes also lock the approved enrollment row under `FOR SHARE`, so a withdrawal or rejection cannot commit in the middle of a write.
5. **Finalization guard** — `withWritableTerm` rejects writes when the term is already finalized. The same term row lock orders this check against finalization.

Administrative approval is itself transactional: `reviewAccess()` locks the reviewer and, for enrollment decisions, the subject; re-reads the reviewer as an admin; requires the expected prior status; updates the target; and appends an `AuditEvent` with snapshotted labels, before/after state and any reversal reason. This prevents two reviewers from silently overwriting each other and preserves a history that survives later account or subject changes. The same record kind covers role grants (`changeUserRole`), subject create/reassign/publish (`src/lib/lms/admin-domain.ts`) and the Better Auth admin powers — ban/unban, impersonate/stop, session revoke, password set, user create/update/delete (`src/server/auth/admin-audit-plugin.ts` hooks plus database-hook guards). `/admin/set-role` is a disabled path, so role changes always take the audited transaction; the last active administrator cannot be demoted, banned, or deleted, and a teacher cannot leave the teacher role while owning subjects.

## 7. Transaction and locking guarantees

`src/lib/lms/term-write.ts` is the single entry point for term-scoped academic writes.

- Isolation level: PostgreSQL `READ COMMITTED`.
- Lock order: `SubjectTerm` (`FOR NO KEY UPDATE`) → `Subject` (`FOR SHARE`) → actor `User` (`FOR SHARE`) → approved `Enrollment` (`FOR SHARE`) → academic rows.
- Serialization failures (`P2034`) and PostgreSQL `40001`/`40P01` errors are retried up to three attempts in a fresh transaction. Authorization and state checks repeat on each attempt.
- Conflicting submission inserts (`P2002`) restart in a fresh transaction and then observe the winning submission, which lets a retry return `already-submitted` instead of overwriting it.
- Finalization claims the term, verifies pending work, weights and categories, computes each approved student's final grade, inserts all snapshots and marks the term finalized in the same transaction. Any failure rolls back the claim and all snapshots.
- Enrollment approval and finalization contend on the subject lock. Finalization holds `FOR SHARE`; approval takes `FOR NO KEY UPDATE`, so a roster change cannot race the snapshot set.
- Legacy lesson reads lock the subject instead of creating a `SubjectTerm` row, and do not write progress into a finalized term.

These guarantees are exercised by the PostgreSQL suite named in [operations.md](../deployment/operations.md#automated-testing). The exact requirement-level mapping is in [specs/academic-workflows.md](../specifications/academic-workflows.md).

## 8. Time and formatting

- All timestamps are stored as UTC instants through Prisma.
- Teacher deadline inputs are converted from Philippine Standard Time (UTC+8) to UTC before storage (`deadlineInputToUtc`).
- Display uses `Asia/Manila` and labels the timezone (`formatDateTime`).
- Deadline enforcement compares a single server-generated `now` against the stored instant. A cutoff equal to the due instant is inclusive: the window closes strictly after `acceptUntil`.

## 9. Deployment architecture

| Path | Trigger | Migrates application database? |
| --- | --- | --- |
| Vercel production build (`npm run build`) | Push to `main` / production deployment | Yes, via `scripts/migrate-deploy.mjs` → `prisma migrate deploy`. |
| Vercel preview build | Preview deployment | No, unless `ALLOW_PREVIEW_MIGRATIONS=true`. |
| Local `npm run build` | Manual | Yes, against `DATABASE_URL`. Use only a disposable or intended database. |
| GitHub `prisma-deploy` workflow | Any push / manual dispatch | No. It deploys `cloud/` to Prisma Cloud and builds with a throwaway `localhost` URL. |

## 10. Structural limitations

- One teacher per subject; no sections, class schedules or attendance.
- No calendar table; the current term is derived from finalization state.
- No file uploads; submissions are text plus an optional HTTP(S) link.
- No deletion UI for modules, lessons or assessments.
- No notification system.
- The `admin` role is granted only through a trusted administrative path, not onboarding.
- Software grading weights default to 20/20/30/30 and are not a school-approved policy.

## 11. Proposed annex — adviser revisions (2026-12-20, not implemented)

Nothing above changes until the owner approves the proposals and the phased
implementation lands. The proposed structural deltas, for reviewers:

- **Modules:** per-term ranges PRELIM 1–6 / MIDTERM 7–12 / FINALS 13–18
  (`Module.term` + `position` suffice; only the `check_module_position`
  trigger becomes term-aware). `curriculumProgress`/`configured` scope per
  term already; denominators become 36/term max.
- **Sections (Phase 1 revision 2026-12-21 — section-based enrollment):** new
  `Section` + `StudentSectionMembership` (one active membership via partial
  unique index; `sourceRequestId` provenance), `SectionSubject` (published,
  grade-matching subjects per section; active-pair partial unique), and
  `SectionEnrollmentRequest` (one PENDING per student). `Enrollment` gains
  `source` (`SECTION_APPROVAL` | `LEGACY_INDIVIDUAL`) + `sectionRequestId`;
  `ReviewStatus` gains `REVOKED` for lifecycle withdrawal (distinct from
  `REJECTED`). Approval of a section request atomically creates/flips
  APPROVED enrollments; transfers/unassign/reversal revoke solely-section
  rows to REVOKED, preserve subjects shared between sections, and never
  touch legacy rows or academic records. Membership alone still grants no
  access — the APPROVED-enrollment gate is unchanged.
- **Multi-grade structure (Phase 1b, 2026-12-21, proposed):** `GradeLevel`
  becomes an administrator-managed table (seeded Grade 7–10; Grade 10 is the
  demo/research focus only); `SubjectDefinition` holds reusable catalog
  identity per grade while the existing `Subject` row becomes the
  **offering** (own teacher — nullable until assigned — curriculum, terms,
  enrollments; `subjectDefinitionId` + `academicYear` snapshot added;
  `gradeLevel` enum column dropped). `GradeSubjectTemplate` provisions new
  sections' offerings snapshot-only. Downstream FKs keep pointing at
  offering rows, so curriculum/assessment/finalization/progress shapes are
  unchanged; grade reads switch to the definition join.
- **Routes:** `/admin/sections` (admin writes, audited) + section queue in
  `/admin/reviews`, `/student/sections` (student requests), `/teacher/students`
  and `/teacher/students/[studentId]` (teacher-scoped reads; admin oversight
  read-only) in the existing `DashboardShell` sign variant.
- **Transactions:** new section writes follow the `admin-domain.ts` pattern
  (admin-guard advisory → student `FOR UPDATE` → section `FOR SHARE` →
  subjects `FOR NO KEY UPDATE` in id order → actor re-read → guarded writes +
  `AuditEvent`s in one transaction), preserving approval-vs-finalization
  ordering on the Subject lock; term-write locking for academic writes is
  unchanged.

Details: [student sections + Teacher Students consolidated plan (2026-12-21)](../specifications/2026-12-21-student-sections-and-teacher-students-plan.md),
[module distribution](../specifications/2026-12-20-module-distribution-and-exam-eligibility.md),
[sections](../specifications/2026-12-20-section-management.md),
[Teacher Students](../specifications/2026-12-20-teacher-students.md),
[schema & migration](../specifications/2026-12-20-database-schema-and-migration-plan.md),
[roadmap](../superpowers/plans/2026-12-20-adviser-revisions-implementation-roadmap.md).
