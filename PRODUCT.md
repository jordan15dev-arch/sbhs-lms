# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary: Junior High students, Grades 7–10**, at San Bartolome High School. They mainly use phones. Their job is to request enrollment in published subjects, read learning material module by module, mark lessons complete, save drafts and confirm submissions, take the term examination when eligible, and see scores, feedback, and provisional or final grades.
- **Teachers** (supporting): work on desktop/laptop. Only a verified account with an approved teacher review can author. A teacher manages only subjects they own, builds each term's modules/lessons/assessments, sets grading weights, schedules the term exam, confirms curriculum readiness, grades submitted work, and finalizes terms.
- **Administrators** (supporting): work on desktop/laptop. They approve or reject teacher requests and subject enrollments, review decision history, and can manage any subject. The `admin` role is granted only through a trusted administrative path, never through onboarding.

There is no parent/guardian role, and no class-section model.

## Product Purpose

SBHS LMS is the learning management system for San Bartolome High School's Junior High School (Grades 7–10). Teachers author three terms of structured modules, lessons, and assessments; students enroll (with approval), learn, submit work, and see grades; administrators approve who may teach and who may enroll.

Success means **classroom-ready Junior High**: the intended subjects are designated and built out, roster approvals and curriculum content are in place operationally, school-approved grading policy is supplied by the school (not assumed by software), and a signed-off browser user-acceptance walkthrough exists. Automated tests passing is evidence, not the definition of success.

## Positioning

A neighboring generic LMS could offer courses, quizzes, and self-enrollment. This product's distinct mechanism is that SBHS's own curriculum structure is enforced by the server: access requires verified identity plus approved role/enrollment (the same for password, Google, magic-link, and passkey sessions), each term follows 18 numbered modules with six typed components, learning completion is tracked separately from grades, term-exam eligibility is derived server-side from published-and-required completion and curriculum readiness, and finalization produces atomic, immutable grade snapshots. No page or write trusts a form-supplied identity, role, enrollment, or eligibility claim.

## Operating Context

- Students mostly use phones; teachers and administrators use desktops and laptops. Future work must be checked against both contexts.
- Deadlines are entered and shown in Philippine Standard Time (`Asia/Manila`, UTC+8) and stored as UTC instants.
- Onboarding: choosing Student is self-service and grants no subject access; choosing Teacher only records a pending review request. Enrollment in a published subject is requested by the student and must be approved before any subject read or write.
- Teacher workflow per subject/term: author modules 1–18, lessons, and assessments; map the six component slots; publish/require the intended work; set weights; create the single term exam and its opening time; confirm readiness; grade; then finalize.
- Production is a single Next.js application deployed on Vercel from `main`. `npm run build` applies Prisma migrations before building, so it must only be run against a disposable or intended database, never casually against production data.

## Capabilities and Constraints

Implemented and deployed (Priorities 1–4, per `README.md` and `ROADMAP.md`):

- Verified-identity, approval-gated academic access for students, teachers, and admins; every read and write re-checks the trusted database record, verified enrollment, or teacher assignment.
- Submission lifecycle: private drafts, first-confirmed-submission-wins, advisory `dueAt` versus hard `acceptUntil` cutoff, derived (never stored) display status, teacher-only grading up to the assessment maximum.
- Grade math: provisional grades from graded work only (renormalized); final grades counting missing work as zero once the term is finalized; weights must sum to 100.
- Atomic term finalization in the shared transaction in `src/lib/lms/term-write.ts`; finalized terms and `TermGrade` snapshots are immutable, and students enrolled after finalization receive no snapshot.
- Junior High curriculum workflow (Grades 7–10, all on the same workflow): 3 terms × 18 modules, six component slots per module (Term Activity, Learning Material, Analysis & Application, Generalization, Evaluation, Assignment), published/required flags, separate completion tracking, readiness confirmation, and server-checked exam eligibility with a durable start marker. The gated workflow applies to subjects explicitly designated for it (`Subject.juniorHighWorkflow`, renamed from the original Grade-10-only flag); designating a Grade 7, 8, or 9 subject now applies exactly the same rules as Grade 10. Each subject also records its own `gradeLevel` (Grades 7–10; pre-existing subjects default to Grade 10) purely as a catalog label and filter — it does not gate enrollment, and grade-based enrollment enforcement is not implemented.

Hard constraints future work must preserve:

- Preserve historical records and finalized snapshots. Do not invent production data, school grading weights, or DepEd transmutation: the software defaults (20/20/30/30) are **not** school-approved policy, and no transmutation table exists.
- One owning teacher per subject; no sections, schedules, attendance, or multiple teachers per subject.
- Submissions are text plus an optional HTTP(S) link. There are no file uploads, no auto-scored quizzes, no notifications, no deletion UI for modules/lessons/assessments, and no way to reopen a finalized term.
- Grade reporting and performance reconciliation (Priority 5) is **not started**. User acceptance testing is **pending** — no signed-off browser walkthrough is recorded. Treat both as open, not as features to claim.

## Brand Commitments

- Product and school name: **SBHS LMS** for **San Bartolome High School** (Quezon City, per the official seal).
- Official logo asset on hand at `src/images/san-bartolome-highschool-logo.webp`. It exists in the working tree but is not yet referenced by any source file; future work should use it as the school's identity asset rather than substituting a drawn substitute.
- Student dashboard direction (owner-chosen canon, 2026-12-23): the category-standard LMS home played straight at full fidelity — craft bar Canvas + Google Classroom, layout adapted from `ui-prototype/student-dashboard-prototype.png`, recorded in `.impeccable/surfaces/src-app-protected-student-page-tsx.md`. The accent theme is the student's grade colour (7 green / 8 yellow / 9 red / 10 blue, blue default before enrollment), per-grade shade variants keep AA in both modes.
- No other brand assets are on hand: `public/` contains only the stock Next.js/Vercel SVGs. No school colors, voice, or typography commitments beyond the logo and name have been confirmed — do not invent them.

## Evidence on Hand

- Product and engineering record: `README.md`, `AGENTS.md`, `docs/architecture/overview.md`, `docs/specifications/academic-workflows.md` (requirement domains `ACC`, `SUB`, `GRD`, `CUR`, `EXM`), `docs/deployment/operations.md`, `ROADMAP.md`, and `PROGRESS.md`.
- Recorded verification baseline (2026-12-09): 34/34 regression tests and 51/51 PostgreSQL concurrency tests passing, and a passing production build against a disposable database, at deployed revision `2274bb9`. These suites were not rerun for later documentation-only updates.
- Seeded content: only the Science 10 demo course exists as sample data (`prisma/seed.ts`). Full 18-module content for the other subjects is not on hand.
- Official school seal: `src/images/san-bartolome-highschool-logo.webp`.

Absences future work must not fabricate: no testimonials, customer/school benchmarks, pricing, signed-off UAT, real roster approvals, school-approved grading weights, or production curriculum content beyond the seeded demo are recorded anywhere in this repository.

## Product Principles

1. **Approved access before academic access.** No verified, approved role or enrollment means no reads or writes — identically for every sign-in provider.
2. **Completion is not a grade.** Lesson reads and confirmed submissions track learning completion separately; grades never feed completion, and eligibility is explained by the server from published, required work.
3. **Finals are final.** Finalization is one transaction; once finalized, terms and grade snapshots do not change, and retries return the stored result instead of overwriting it.
4. **School policy is not a software default.** Preserve history and never invent grading weights, transmutation, or approval claims the school has not given.
5. **Design for the real devices.** Students on phones, teachers and admins on desktop/laptop — both contexts are first-class, and accessibility is a requirement (below), not decoration.

## Accessibility & Inclusion

- **Target: WCAG 2.2 AA** for all student (phone) and teacher/admin (desktop/laptop) surfaces.
- The incumbent UI already uses semantic landmarks/labels, `aria-current`/`aria-label` patterns, and visible focus rings on shared controls; future work must preserve and extend those patterns rather than regress them.
- No accessibility audit, certification, or conformance sign-off is recorded yet; do not claim one.
