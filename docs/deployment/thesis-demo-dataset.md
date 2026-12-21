# Thesis demonstration dataset (SBHS LMS)

Last prepared: **2026-12-19**. Status: **executed on production 2026-12-19 with explicit owner approval; 42/42 production checks and 7/7 live sign-ins verified.** Destination: the live thesis-demo production database behind `sbhslms.online` (identified 2026-12-18; see `PROGRESS.md`). Repeat executions remain idempotent/preserve-first (plan at the bottom of this document).

## Purpose

A repeatable, idempotent seed (`scripts/seed-thesis-demo.ts`) that prepares a complete Junior High (Grade 10) demonstration dataset: 1 administrator, 1 approved teacher, 5 approved students with distinct progress scenarios, and 3 published subjects — Mathematics 10, Science 10, English 10 — each with Preliminary/Midterm/Finals terms, 18 modules per term, the six module components, and one examination per term. Completion and examination eligibility come from ordinary `LessonProgress`/`Submission` rows evaluated by the existing rules in `src/lib/lms/curriculum.ts` (`curriculumProgress`, `examEligibility`); no eligibility flags are faked.

## Safety model

- **Dry-run by default.** The script writes only with `--execute`.
- **Private credentials file required** (`DEMO_CREDENTIALS_FILE` env or `--credentials=<path>`), containing all 7 accounts with unique generated 24-character passwords. The script refuses a credentials path inside the repository and never prints passwords. Current file (outside the repo, do not commit or copy passwords into docs/chat): `../sbhs-backups/2026-12-19-thesis-demo/demo-credentials.json` (relative to repo root).
- **Target guards.** Loopback/demo/test databases may be seeded with `--execute`. Any other target (production-class, e.g. `db.prisma.io`) additionally requires `--production` **and** `SBHS_DEMO_SEED_CONFIRM=YES-PRODUCTION`. Both guards were tested 2026-12-19: production target without confirmations and credentials-inside-repo both refuse with exit 2 and zero writes.
- **Preserve-first idempotency.** Re-runs upsert demo entities by natural key and never overwrite existing progress/submissions (so live demo edits, e.g. grading S4 during a presentation, survive a re-run) and never modify non-demo rows. Subjects match by `(title, demo teacher)` only — an existing same-title subject owned by another teacher is left untouched (a separate demo subject row is created instead; duplicate catalogue titles are possible on production and the presenter should use the demo teacher's subjects).
- **Audited approvals:** the teacher is created `PENDING` and approved, and each enrollment is created `PENDING` and approved, through the app's own `reviewAccess` transaction (`src/lib/lms/access-review.ts`) with the demo administrator as reviewer — producing `TEACHER_APPROVED` ×1 and `ENROLLMENT_APPROVED` ×15 `AuditEvent` rows with the usual actor/target/subject snapshots. Already-approved rows are skipped on re-runs. Curriculum confirmation (`curriculumReadyAt`) remains a direct demo-data write (the data equivalent of the teacher confirm action, before any exam work exists), and demo subjects are teacher-owned creations (the `SUBJECT_CREATED` audit covers admin-created subjects in `admin-domain.ts`).

## Accounts (passwords only in the private file above)

| Role | Name | Email | Username | Scenario |
| --- | --- | --- | --- | --- |
| Admin | Demo Administrator | admin@thesis-demo.sbhslms.online | thesis.admin | Approvals/reviews, all subjects, history |
| Teacher (APPROVED) | Rosa Jimenez | teacher@thesis-demo.sbhslms.online | thesis.teacher | Assigned to all 3 subjects; confirms curriculum; grades |
| Student S1 | Sofia Reyes | sofia.reyes@thesis-demo.sbhslms.online | thesis.sofia | Newly enrolled, no progress |
| Student S2 | Miguel Torres | miguel.torres@thesis-demo.sbhslms.online | thesis.miguel | Partial progress, examination locked |
| Student S3 | Lia Mendoza | lia.mendoza@thesis-demo.sbhslms.online | thesis.lia | All required complete, eligible, exam not started |
| Student S4 | Carlo Ramos | carlo.ramos@thesis-demo.sbhslms.online | thesis.carlo | Examination submitted, awaiting grading |
| Student S5 | Bea Aquino | bea.aquino@thesis-demo.sbhslms.online | thesis.bea | Examination graded 87/100 with feedback |

All accounts are `emailVerified` (seeded demo identities; no mail is sent to these addresses by seeding).

## Curriculum structure (per subject)

- Terms: PRELIM, MIDTERM, FINALS (`SubjectTerm` weights are the schema defaults 20/20/30/30 — the seed does not invent new grading weights).
- 18 modules per term (`Module.position` 1–18, unique per subject+term).
- Six `CurriculumSlot`s per module, all `published` + `required` (108 required components per term):
  - `TERM_ACTIVITY` → MODULE ACTIVITY assessment (20 pts)
  - `LEARNING_MATERIAL` → Lesson (topic)
  - `ANALYSIS_APPLICATION` → Lesson (guided practice)
  - `GENERALIZATION` → Lesson (synthesis)
  - `EVALUATION` → MODULE QUIZ assessment (20 pts)
  - `ASSIGNMENT` → MODULE ASSIGNMENT assessment (30 pts)
- One TERM examination per term (100 pts, `scope=TERM`): Preliminary due +14 d / accept-until +21 d, opens −2 d; Midterm +45/+52 d, no open gate; Finals +75/+82 d, opens +30 d (demonstrates the "not open yet" state).
- `curriculumReadyAt` is set at seed time (the data equivalent of the teacher's curriculum-confirm action). If a demo term already exists unconfirmed with no exam work, a re-run confirms it the same way.

## Student scenarios (Mathematics PRELIM unless noted; eligibility via `examEligibility`)

| Student | Progress | Examination state | Expected UI behaviour |
| --- | --- | --- | --- |
| S1 Sofia | Enrolled (approved) in all 3 subjects; 0/108 | Locked: "Complete the required components (0/108 completed)." | Empty dashboard progress; exam shows Not ready yet |
| S2 Miguel | Math PRELIM 15/108 (modules 1–2 graded complete, module 3 lessons only); Science PRELIM module 1 complete | Locked: "(15/108 completed)." | Partial bars; teacher sees graded work + pending module-3 assessments |
| S3 Lia | Math PRELIM 108/108 (all graded); Science PRELIM modules 1–6 complete | **Eligible**: "Ready to start", no submission yet | Exam can be started (verified: explicit start succeeds even after S4/S5 turned in; `examStartedAt` stays at the first starter); completion 108/108 |
| S4 Carlo | Math PRELIM 108/108 graded | Exam **SUBMITTED**, ungraded | Teacher grading queue shows Carlo; student shows turned-in state |
| S5 Bea | Math PRELIM 108/108 graded; Science PRELIM 1–9 + MIDTERM 1 complete | Exam **GRADED 87/100** with teacher feedback | Scores/feedback visible; performance tracking reflects graded work across terms |

## Verification (disposable database, 2026-12-19)

Disposable PG 18 cluster (loopback, `sbhs_demo_test`), `prisma migrate deploy`, then: dry-run → `--execute` → `--execute` again → `--verify-only`. Results:

- Counts stable across both executes: 7 users, 3 subjects (idempotent).
- `--verify-only`: **42/42 PASS** — structure (54 modules/subject, 108 required/term configured, 1 exam/term, curriculum ready), per-student completion (0/15/108/108/108), eligibility outcomes (locked reasons for S1/S2, Ready-to-start for S3, confirmed-attempt for S4/S5), S5 score/feedback/grader, 15 APPROVED enrollments, audit events (`TEACHER_APPROVED` ×1, `ENROLLMENT_APPROVED` ×15 by the demo admin), `examStartedAt` stamped from the first turned-in exam (Bea) and preserved, and `assertNotStarted` throwing (curriculum locked).
- **Rerun stability:** a snapshot (hash over all 495 assessments' `dueAt`/`acceptUntil`, submission count + max `updatedAt`, progress count + max `completedAt`, `examStartedAt`) was byte-identical before and after a second `--execute` — repeat runs do not move deadlines or rewrite academic records (assessments/exams are create-only once seeded).
- **Explicit start post-lock:** calling the real `startExam` (`src/lib/lms/submission-write.ts`) for S3 Lia succeeded (`IN_PROGRESS`, `examStartedAt` unchanged) even though S4/S5 had already turned in exams; the same call for S1 Sofia was correctly rejected with `CurriculumError`.
- Password check (Better Auth `verifyPassword`): all 7 demo passwords verify; wrong-password control correctly fails. Regression on 2026-12-19: `npm test` **73/73**, forgot-password browser spec **2/2**, TypeScript `tsc --noEmit` clean. Disposable cluster torn down afterwards.

## Recommended demonstration sequence (≈15 minutes)

1. Sign in as **Admin** — show Reviews/Users/Subjects; the three published Grade 10 subjects under the demo teacher.
2. Sign in as **Teacher** — open Mathematics 10; show Preliminary modules 1–18 with all six components; open the term examination and its schedule.
3. Teacher grading queue: open **Carlo (S4)** — submitted, awaiting grading; grade it live with a score + feedback, then re-sign-in as Carlo to show the result (also proves the S4→graded transition).
4. Sign in as **Sofia (S1)** — empty progress, examination locked at 0/108 with the exact reason.
5. Sign in as **Miguel (S2)** — partial bars (15/108), graded feedback on modules 1–2, examination still locked.
6. Sign in as **Lia (S3)** — 108/108 complete, examination "Ready to start". (Presenter may actually start/submit it live to show the confirmed-attempt lock.)
7. Sign in as **Bea (S5)** — graded examination 87/100 with feedback; performance/results views across Mathematics/Science.
8. Close in the Teacher view on Science/English to show the same structure in other subjects/terms (Finals examination shows "Exam not open yet").

## Production execution plan (executed 2026-12-19 after owner approval; retained for repeat runs and rollback)

1. **Pre-flight:** confirm the target fingerprint (host/database/counts) via `--dry-run` against the production `DATABASE_URL`; confirm the intended dataset is still the thesis-demo DB (Dec 18 identification). Take a fresh verified backup of that database first (custom-format dump + SHA-256, outside the repo), as with previous production changes.
2. **Execute:** `SBHS_DEMO_SEED_CONFIRM=YES-PRODUCTION … npx tsx scripts/seed-thesis-demo.ts --execute --production` with `DEMO_CREDENTIALS_FILE` pointing at the private file and `DATABASE_URL` set explicitly to the production target. Existing production records are preserved by the upsert rules above; expect new demo subjects if same-title subjects exist under another teacher.
3. **Verify:** `--verify-only` against production (same 42 checks) + row-count comparison (demo users/subjects added; pre-existing counts unchanged except demo-owned additions).
4. **Smoke:** sign in as each role on `sbhslms.online` (Admin, Teacher, two students incl. S3/S5), confirm dashboards/eligibility states; watch runtime errors for ~15 minutes.
5. **Handover:** present credentials to the owner from the private file only (never via repo/chat logs); note the file path in `PROGRESS.md` without contents.
6. **Rollback (if needed):** delete in FK-safe order — `CurriculumSlot` rows of demo modules first (Restrict FKs), then demo subjects (cascade covers modules/lessons/assessments/terms), then demo users by `@thesis-demo.sbhslms.online` emails (cascade covers enrollments/progress/submissions/accounts). Any live edits made during the demo are removed with these rows; the pre-seed backup remains the full-restore option. Rollback itself needs owner approval.

## Assumptions and limitations

- Grading weights reuse the schema defaults (20/20/30/30); no new school policy is invented.
- Scenario progress is centered on Mathematics Preliminary; other subjects/terms contain the full structure with S2/S3/S5 progress noted above.
- Sample text is fictional, templated-per-topic material (no real student data, no external assets, no attachments).
- Term finalization is intentionally not used; S5's "performance tracking" is the computed view over graded submissions (a `TermGrade` snapshot would freeze the demo term).
- Re-runs never overwrite existing progress/submissions — to reset a scenario, delete that demo student's rows manually (or re-seed into a fresh database).

## Appendix — Proposed revision under the adviser module distribution (2026-12-20, NOT executed)

> Status: **Proposed.** The structure, scenarios, and verification results
> above are the executed 2026-12-19 history and remain the production
> reality until a separately approved execution. This appendix proposes the
> demo-dataset revision companion to
> [`2026-12-20-module-distribution-and-exam-eligibility.md`](../specifications/2026-12-20-module-distribution-and-exam-eligibility.md)
> and the [migration plan](../specifications/2026-12-20-database-schema-and-migration-plan.md) §4.
> Demo records are identified by the demo teacher account /
> `@thesis-demo.sbhslms.online` emails, never by subject title alone.

**Revised structure (per demo subject):** 18 modules in total (not 54) —
Preliminary positions 1–6, Midterm 7–12, Finals 13–18 — built by slicing
each subject's existing 18-topic list across the terms instead of repeating
18 topics per term. Six published+required slots per module ⇒ 36 required
components per term; one TERM examination per term and `curriculumReadyAt`
as today; weights remain the schema defaults (no policy invented).

**Remapped scenarios (Mathematics PRELIM unless noted; denominators /36):**

| Student | Progress | Examination state |
| --- | --- | --- |
| S1 Sofia | Enrolled, 0/36 | Locked "(0/36 completed)" |
| S2 Miguel | Math PRELIM 15/36 (modules 1–2 graded complete, module 3 lessons only); Science PRELIM module 1 complete | Locked "(15/36 completed)" |
| S3 Lia | Math PRELIM 36/36 graded; Science PRELIM modules 1–6 complete (the whole term) | Eligible, "Ready to start", no submission |
| S4 Carlo | Math PRELIM 36/36 graded | Exam SUBMITTED, ungraded |
| S5 Bea | Math PRELIM 36/36 graded + exam GRADED 87/100; Science PRELIM 1–6 + MIDTERM modules 7–9 complete | Confirmed-attempt lock; `examStartedAt` stamped from first turned-in exam |

**Sections (proposed demo data; Phase 1/1b revisions 2026-12-21):** two
Grade 10 demo sections for SY2026-2027 (e.g. one named for a heroine/hero,
split across S2–S5). The seed creates the three demo **definitions**, a
Grade-10 **template** defaulting to them, and provisions each section's
offerings from that template (demo teacher assigned, published); S1
submitting no section request demonstrates the
"No section assigned" state — final names/split at execution approval. The
seed submits S2–S5 section requests and approves them through the section
domain path the app will use, so demo enrollments carry
`SECTION_APPROVAL` provenance (`ENROLLMENT_APPROVED` ×15 via section
approvals, plus `TEACHER_APPROVED` ×1; `--verify-only` counts updated
accordingly); idempotent re-runs no-op already-approved requests/subjects.

**Execution sketch (each step gated; see migration plan §6):** revise the
seed on a branch → disposable PG18 rehearsal (migrate deploy → execute ×2
idempotent → adapted `--verify-only`: 18 modules/subject, 36 required/term,
scenario counts /36, section checks; snapshot-hash rerun stability as in
the 2026-12-19 verification) → fresh verified production backup →
owner-approved FK-safe removal of the three demo subjects only (runbook
order above; accounts preserved) → `--execute --production` with confirm
env → `--verify-only` + non-demo preservation check → live sign-ins.
Rollback: pre-revision backup restore (runbook) — never a partial undo.

**Preservation boundary:** removing demo subjects deletes demo-owned
curriculum/progress/submission rows, which is acceptable only for these
demo records and only under the approval above. Non-demo subjects, users,
enrollments, and audit history are never touched by the demo revision.

**Phase 0 boundary corrections (verified 2026-12-20, read-only):** the demo
boundary is not exactly "subjects currently owned by the demo teacher":
`English 10` was demo-seed-created (2026-12-18T09:10:37Z, five demo-admin
enrollment approvals) but was **reassigned to the non-demo teacher the same
day** (audited `SUBJECT_TEACHER_REASSIGNED`, 2026-12-18T19:33:24Z), so the
revised seed's `(title, demo teacher)` matching would orphan/duplicate it.
Also, demo-student enrollments total **16**: the 15 approved across the
demo-created subjects plus one **PENDING enrollment in non-demo `Science`**
by a demo student, which must survive any demo rebuild. Resolution of the
English 10 scope is decision OD-M0-1 in the
[migration plan](../specifications/2026-12-20-database-schema-and-migration-plan.md)
(§3.4) — required before any Phase 4 rebuild execution.
