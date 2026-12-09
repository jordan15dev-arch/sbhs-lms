# SBSH-LMS progress

Last documentation update: **2026-12-09**. No application code changed in this update.

This file records evidence, not intentions. Status labels:

`Implemented` · `Automatically verified` · `Deployed` · `Manually verified` · `Pending operational configuration` · `Planned` · `Known limitation`

“Deployed” refers to application revision `2274bb9`. Automated tests recorded here were **not rerun** during the documentation alignment; the results are the last recorded evidence.

## Current status

| Priority | Implementation | Automated verification | Deployed | Manual verification |
| --- | --- | --- | --- | --- |
| 1 — Academic access and approval | Implemented | 34/34 regression suite includes access review | Yes, `2274bb9` | No production workflow recorded |
| 2 — Submission reliability and deadlines | Implemented | Regression and PostgreSQL suites | Yes, `2274bb9` | No recorded browser walkthrough |
| 3 — Finalization and snapshots | Implemented | 51/51 PostgreSQL suite | Yes, `2274bb9` | No recorded browser walkthrough |
| 4 — Grade 10 workflow and exams | Implemented | 51/51 PostgreSQL suite | Yes, `2274bb9` | No recorded browser walkthrough |
| 5 — Reporting and performance | Not started | — | — | — |

**Operational state remains pending:** the last recorded database review left teacher and enrollment requests awaiting an administrator; seeded Grade 10 subjects still need explicit designation and slot mapping; browser UAT is not signed off. The production health endpoint `https://sbhs-lms-six.vercel.app/api/auth/ok` returned `{"ok":true}` on 2026-12-09. That confirms reachability only, not the serving commit, sign-in, email delivery or UAT.

## Verification ledger

| Recorded | Check | Recorded result |
| --- | --- | --- |
| Before 2026-12-08 | Regression baseline before hardening | 25/25 passed |
| 2026-12-08 (commit `78c920d`) | Access review implementation | 32/32 passed; TypeScript, targeted ESLint and Prisma validation passed |
| Before 2026-12-09 (commit `9455cf5`) | Submission integrity and Manila deadlines | 34/34 passed with the process timezone set to `America/New_York`; TypeScript and Prisma validation passed |
| Before 2026-12-09 (commit `9455cf5`) | Priority 3 finalization | 34/34 regression; PostgreSQL 18: 32 subtests passed (33/33 including their parent) |
| Before 2026-12-09 (commit `9455cf5`) | Priority 4 workflow | 34/34 regression; 51/51 PostgreSQL 18 subtests; TypeScript, targeted ESLint, Prisma validation and a production build against a disposable database passed |
| 2026-12-09 | Production build and deployment | Build passed against a disposable database; deployment reached `https://sbhs-lms-six.vercel.app` |

The original log did not date each run; the dates shown are the associated commits. The commands are documented in [docs/deployment/operations.md](docs/deployment/operations.md). Concurrent browser workflows, live Google OAuth and live email delivery were not exercised.

## Revision and deployment record

| Revision | Date | Scope |
| --- | --- | --- |
| `78c920d` | 2026-12-08 | Academic access review system for teacher onboarding and subject enrollment. |
| `9455cf5` | 2026-12-09 | Priorities 1–4 complete; UAT preparation. |
| `1e23626` | 2026-12-09 | Merge of `origin/main` Prisma Cloud setup; no migration file changed. |
| `2274bb9` | 2026-12-09 | **Application revision promoted to production.** Adds the preview migration guard. |
| `2258764` | 2026-12-09 | **Documentation commit** recording the deployment. It did not change application behavior. |

At the start of this documentation update, local `HEAD` and remote `main` were both `2258764`; the new documentation changes are uncommitted. Production deploys from `main`. The custom-domain hostname is configured in Vercel but is not recorded in this repository, so it was not verified here.

## Dated implementation log

### 2026-12-09 — deployment and preview safety

- Pushed the development branch and fast-forwarded `main` from `bec6ce0` to `2274bb9`; no force-push and no protection bypass.
- The public deployment answers at `https://sbhs-lms-six.vercel.app`.
- `npm run build` now runs `prisma generate`, `node scripts/migrate-deploy.mjs`, then `next build`.
- `scripts/migrate-deploy.mjs` skips `prisma migrate deploy` when `VERCEL_ENV=preview`, unless `ALLOW_PREVIEW_MIGRATIONS=true`. This prevents a preview deployment from migrating the production database. It logs the target host and database, never credentials.
- A `.gitattributes` rule (`prisma/migrations/** -text`) keeps migration line endings stable on Windows.
- Verified on disposable PostgreSQL: the preview path skipped an empty database, the normal path applied 8/8 migrations, and build, TypeScript, Prisma validation and 34/34 tests passed.
- `.gitignore` also excludes database dumps, archives, `.bak` files and local logs. `.env.example` documents every required variable without values.
- The `prisma-deploy` GitHub workflow provisions the separate Prisma Cloud service database and builds the app with a throwaway `localhost` URL. It never reads `DATABASE_URL`, never runs `prisma migrate deploy`, and is not the application deployment path.

### 2026-12-09 — Priority 4 verification

- 34/34 regression tests and 51/51 PostgreSQL 18 subtests passed.
- PostgreSQL coverage included all three terms; the legacy migration fixture; module and type constraints; cross-module and cross-term mapping; duplicate mapping; schedule bounds; inclusive opening and cutoff instants; pending enrollment; a non-owner manager; draft deletion; two concurrent first starts; marker rollback when a draft insert fails; instruction preservation; stale-form rejection; and both commit orders for withdrawal against start, draft, submit and finalization.
- TypeScript, targeted ESLint, Prisma validation and a production build (`prisma migrate deploy` plus `next build`) against a disposable database passed.
- **Build status:** the production build must not be pointed at the persistent database without a fresh backup.

### 2026-12-08–09 — Priorities 1–4 implementation

- **Access:** teacher onboarding and subject enrollment now create review requests. Administrators approve, reject or reverse decisions at `/dashboard/admin`; each decision and its history are saved together. Academic reads and actions use current server-side roles, verified email and an approved enrollment regardless of sign-in provider.
- **Migration:** `20261208000000_academic_access_review` marks existing Teacher roles and enrollments pending. It retains accounts, Admin roles, submissions and grades. Tested on disposable PostgreSQL (PGlite) only.
- **Submission integrity:** assessments take an optional `acceptUntil` hard cutoff, validated as not earlier than `dueAt`. With no cutoff, late work is accepted until finalization. A cutoff equal to the due date is a strict deadline; a later cutoff is a grace period. The first confirmed submission wins; repeat submissions return `already-submitted` without changing answers, timestamp or grade, and drafts cannot overwrite confirmed work.
- **Priority 2 review:** confirmed retries check enrollment and acknowledge stored work before enforcing cutoff or finalization. Writes hold a shared enrollment lock through commit; conflicting inserts retry in a fresh transaction. The inclusive grace cutoff still counts as late.
- **Deadline timezone:** teachers enter due dates and cutoffs in Philippine Standard Time (UTC+8); students see stored deadlines in `Asia/Manila` with the timezone labeled. Storage and enforcement remain UTC. All 34 regression tests passed with the process timezone set to `America/New_York`, including millisecond round-trips and an inclusive cutoff at Manila midnight on New Year's Day.
- **Finalization:** academic writes and finalization use explicit PostgreSQL row locks at `READ COMMITTED` through `src/lib/lms/term-write.ts`, replacing the previous serializable-only check. Lock order is term, subject, actor, then academic rows. Serialization and deadlock errors retry in a fresh transaction that repeats authorization and state checks. Legacy lesson progress coordinates on the subject without creating term records.
- **Snapshot accuracy:** finalization reads weights, assessments, per-assessment/student scores and approved enrollment in the same transaction as the finalization marker and snapshot inserts. `computeFinal` is unchanged. Pending submissions block finalization. Duplicate snapshot inserts fail and roll back; existing snapshots are never overwritten.
- **Priority 3 verification:** PostgreSQL 18 passed independent-connection and observed-lock-queue tests. Both orderings covered grading, submission, drafts, assessment/module/lesson creation and edits, lesson progress, weights, roster decisions and competing finalizers. Also checked distinct, missing and zero scores, post-finalization retries, snapshot rollback, stale manager authority and fresh-transaction retry after a forced serialization failure. Assessment deletion has no application entry point.
- **Grade 10 workflow:** `Subject.grade10Workflow` is set only by an explicit manager action; no title or position inference. Each term tracks module slots 1–18 (a database trigger rejects other positions and `createModule` fills the lowest free slot) and six typed component slots per module (Term Activity, Learning Material, Analysis & Application, Generalization, Evaluation, Assignment) with published and required flags. Completion counts only lesson reads and `SUBMITTED`/`GRADED` submissions for published, required slots, keyed per lesson and assessment so duplicate mappings cannot inflate it; ungraded zeroes count and drafts do not.
- **Exam eligibility:** `src/lib/lms/curriculum.ts` is the single server-side check, used by the student assessment read and by draft, start and submit writes inside `withTermTransaction`. Teachers confirm readiness explicitly; mapping, publication, required-flag or exam-schedule changes clear it and bump a revision, so a stale form is rejected. The lock explains itself: attempt used, finalized term, closed window, opening time (inclusive), missing readiness, incomplete curriculum, or incomplete components. List queries no longer select the exam body; it is disclosed only after an explicit start while still eligible.
- **Start lock:** `startExam` creates a draft that does not consume the attempt and records `SubjectTerm.examStartedAt` in the same transaction. `assertNotStarted` checks that marker as well as term-exam submission rows, so deleting or resetting a draft cannot reopen mappings, flags or the schedule. Concurrent first starts keep the earliest marker, and a failed draft insert rolls the marker back. Confirmed retries stay read-only. The term page prefills exam instructions so saving its form cannot erase them; an update that omits `instructions` keeps the stored body, and a stale `updatedAt` token is refused rather than overwriting a newer edit.
- **Migration:** `20261208020000_grade10_workflow` adds nullable or defaulted columns, the `ComponentKind` enum, `CurriculumSlot` with composite keys and the position trigger. A term holding a module at position 19 and an existing grade snapshot migrates unchanged; no subject is designated and no slot is inferred.

### 2026-12-08 — Persistent database migration and auth outage (resolved)

- Every authentication request failed with `internal_server_error`. The generated Prisma client expected `User.teacherReview` while the persistent database still stopped at `20261205000000_add_terms_assessments_grading`. Better Auth's adapter reads the whole user row, so PostgreSQL rejected the query (`P2022: The column User.teacherReview does not exist`). No application-code defect was found.
- `DATABASE_URL` is the only database variable the app and `prisma.config.ts` read. `PRISMA_DATABASE_URL` and `POSTGRES_URL` point to an unrelated, older Prisma Postgres database and are unused.
- A `pg_dump` custom-format backup was taken and proven restorable into a throwaway cluster with matching counts and grade digest. `prisma migrate deploy` then applied the three pending migrations; Prisma Client was regenerated and `migrate status` reported 8/8 applied.
- Post-migration columns exist: `User.teacherReview`, `Enrollment.reviewStatus`, `Assessment.acceptUntil`, `Subject.grade10Workflow`, the four `SubjectTerm` workflow columns, `ComponentKind` and `CurriculumSlot`.
- Record counts were unchanged: 21 users, 13 enrollments, 27 terms, 12 modules, 38 lessons, 15 assessments, 5 submissions, 2 term grades. The `TermGrade` digest matched the pre-migration baseline, so historical snapshots were intact.
- Authentication then returned `401 INVALID_EMAIL_OR_PASSWORD` for bad credentials instead of `internal_server_error`, and admin dashboard queries succeeded.
- As designed, 6 teacher accounts and all 13 enrollments remained `PENDING`; no decision was recorded.

### 2026-12-04 — Approved design and implementation plan

- Milestone 1 design approved: the complete author → submit → grade → provisional grade → finalize loop on Science 10, reusable for other Grade 10 subjects.
- The original design and plan are archived at [docs/superpowers/specs/2026-12-04-student-dashboard-lms-design.md](docs/superpowers/specs/2026-12-04-student-dashboard-lms-design.md) and [docs/superpowers/plans/2026-12-04-student-dashboard-lms-plan.md](docs/superpowers/plans/2026-12-04-student-dashboard-lms-plan.md). Several rules were later hardened; use the current [workflow specification](docs/specifications/academic-workflows.md).

## Migration history

| Migration | Purpose |
| --- | --- |
| `20261126165943_init` | Initial Better Auth and LMS tables. |
| `20261127163828_add_user_roles` | User roles. |
| `20261201155549_add_course_models` | Course, module, lesson, enrollment, progress. |
| `20261202000000_rename_course_to_subject` | Rename Course to Subject. |
| `20261205000000_add_terms_assessments_grading` | Terms, assessments, submissions, grades and constraints. |
| `20261208000000_academic_access_review` | `ReviewStatus`, teacher review, enrollment review, `AccessDecision`. |
| `20261208010000_add_assessment_accept_until` | Nullable `Assessment.acceptUntil`. |
| `20261208020000_grade10_workflow` | Workflow flag, term readiness/start/schedule columns, `ComponentKind`, `CurriculumSlot`, position trigger. |

Eight application migrations exist. The last recorded persistent-database status is 8/8 applied. All remain unchanged; Git stores them as LF. The `cloud/migrations` directory is a separate Prisma Cloud service database and is not part of the application migration history.

## Verified backup and restoration

- A custom-format `pg_dump` backup was taken before the 2026-12-08 persistent migration and was proven restorable into a throwaway cluster, with matching record counts and a matching `TermGrade` digest.
- That verification establishes the restore procedure worked once. It does **not** establish a current backup or current recoverability. No backup schedule is documented in this repository.

## Historical grade accuracy warning

Earlier finalizations occurred before the finalization hardening. They could have used another student's score or stale weights. No historical grades were inspected or repaired. A records review or correction requires separate authorization and must not be performed as part of routine maintenance. Finalized grade snapshots must remain immutable. See [docs/deployment/operations.md](docs/deployment/operations.md#historical-grades).

## Outstanding items

| Item | Status |
| --- | --- |
| Approve 6 teachers and 13 enrollments at `/dashboard/admin` | **Pending operational configuration**; numbers are the last recorded state, not verified current |
| Designate Grade 10 subjects and map 18 modules × 6 slots per term | **Pending operational configuration** |
| Confirm curriculum readiness and create/verify the term exam | **Pending operational configuration** |
| Live browser UAT of cutoff field, curriculum panel, start-exam flow and approval flow | **Pending** |
| Live Google OAuth and Resend email delivery | **Not manually verified** |
| Custom-domain verification | **Not verified from this repository** |
| Two of four admin accounts email-unverified at the last review | **Known limitation**; verify current state before relying on them |
| Priority 5 reporting/performance | **Not started** |
| Deferred uploads, auto-grading, notifications, reopening, sections, report cards | **Planned** (see [ROADMAP.md](ROADMAP.md)) |

## Documentation ownership

`README.md` introduces the project; `docs/architecture/overview.md` owns structure and guarantees; `docs/specifications/academic-workflows.md` owns current requirements; `docs/deployment/operations.md` owns procedures; this file owns dated evidence; `ROADMAP.md` owns priorities and deferred scope. Historical files under `docs/superpowers/` and `login-flowchart.html` are archived in place with notices.
