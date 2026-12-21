# SBSH-LMS roadmap

Status labels used here and in the specification:

`Implemented` · `Automatically verified` · `Deployed` · `Manually verified` · `Pending operational configuration` · `Planned` · `Known limitation`

“Deployed” means the code was promoted to production at application revision `2274bb9` (later production revisions are recorded in [PROGRESS.md](PROGRESS.md)). It does not imply that a person completed a production workflow.

## Priorities

| Priority | Original acceptance criterion (preserved) | Current status | Evidence and remaining work |
| --- | --- | --- | --- |
| **High — finalization** | A serializable write helper and finalized grade snapshots exist; concurrent behavior is unverified. Race finalization against grading, submissions, assessment/module edits, and weight changes. Each write is reflected in the finalized state or rejected; no later write changes it. | **Implemented, automatically verified, deployed.** The serializable-only helper was replaced by explicit PostgreSQL row locks at `READ COMMITTED` (`src/lib/lms/term-write.ts`). | 51/51 PostgreSQL 18 subtests, recorded before application commit `9455cf5`, including competing finalizers, grading, drafts, submissions, content edits, weights, roster decisions and snapshot rollback. Remaining: historical grades created before the fix were never inspected or repaired; that requires separate authorization. |
| **High — access** | Onboarding allows self-selection of Teacher; students can self-enroll in published subjects. Password login does not require verified email. Password and Google users meet the same verification, approval, and role checks. Students need verified enrollment; teachers see only assigned subjects and sections. | **Implemented and automatically verified for verification, approval, roles and assignment; deployed.** No section model exists, so the “sections” part of the original criterion is **planned**. Administrator Teaching access is read-only Academic Oversight (Option C, 2026-12-16). | Recorded suites at the 2026-12-16 alignment (68 unit/integration tests; 62 PostgreSQL subtests) include teacher approval, enrollment review, revocation and provider-independent access. Remaining: an administrator must review the current roster; no production approvals were made as part of this documentation task. |
| **High — submission integrity** | Drafts exist. Repeat submission can replace submitted answers and timestamps before grading; the submit action does not check the deadline. Duplicate requests preserve the first confirmed attempt. Server-side deadline and attempt checks apply; late draft saves cannot overwrite submissions. | **Implemented, automatically verified, deployed.** Deadline enforcement is transactional; confirmed retries are read-only. | Submission-integrity suite (part of the recorded 68-test run) and PostgreSQL workflow cases (part of the recorded 62-subtest run) cover retries, cutoff, finalization, enrollment withdrawal and Manila time. Remaining: browser UAT of the cutoff field and submission flow. |
| **Next — learning workflow** | Term tabs, ordered modules, lessons, and term exams exist. The schema does not enforce 18 modules or identify the six component types. Each term tracks modules 1–18 using the components in `AGENTS.md`. Exam access checks completion, enrollment, schedule, and remaining attempts on open and submit, explaining any lock. | **Implemented and automatically verified; deployed.** Position bounds, six typed component slots, readiness revisions, completion tracking, exam gating and a durable start marker exist. | 51/51 PostgreSQL subtests include the legacy migration fixture, slot constraints, stale readiness, schedule bounds, concurrent starts, marker rollback and inclusive instants. Remaining operational work: designate Grade 10 subjects, create 18 modules per term and map all six slots before confirming readiness. Content exists only for the seeded Science 10 demo. |
| **Next — performance** | Provisional grades and final snapshots exist; default weights do not establish school policy. Grade breakdowns and reports reconcile to approved weights and stored results. Pending work, graded zeroes, completion, and released grades remain distinct. | **Not started (Priority 5).** | No reporting or reconciliation feature exists. Software defaults are 20% activities, 20% quizzes, 30% assignments, 30% exam; they are **not school-approved policy**. No DepEd transmutation or report-card generation is implemented. |

## Proposed adviser revisions (2026-12-20 — planned, not implemented)

At the thesis adviser's request, three revisions are specified as proposals (owner approval pending; design in the linked documents, phased execution in the roadmap's Phases 0–5):

| Proposal | Status | Note |
| --- | --- | --- |
| 18 modules per subject divided across terms (Preliminary 1–6, Midterm 7–12, Finals 13–18), one exam per term | **Proposed** | Would amend CUR-01/CUR-05; demo dataset rebuilt to /36-per-term scenarios; sparse non-demo subjects re-termed in place; started/finalized subjects grandfathered. See [module distribution spec](docs/specifications/2026-12-20-module-distribution-and-exam-eligibility.md) + [migration plan](docs/specifications/2026-12-20-database-schema-and-migration-plan.md). |
| Student sections + section-based enrollment, multi-grade (configurable grade levels/definitions/templates; offerings per section with own teachers) | **Proposed — Phase 1/1b spec revisions 2026-12-21 (OD-SEC-3 superseded; OD-SEC-1 superseded by Phase 1b)** | New `GradeLevel`/`SubjectDefinition`/`GradeSubjectTemplate`/`Section`/`StudentSectionMembership`/`SectionSubject`/`SectionEnrollmentRequest`; `Subject` row becomes the offering. Students request a section (only student-facing method) and approval atomically creates offering enrollments with provenance; transfers/unassign/reversal revoke solely-section access (REVOKED), preserving shared/legacy access and all records. See [section management spec](docs/specifications/2026-12-20-section-management.md). |
| Teacher Students page (dedicated roster + per-student progress/grades/eligibility, read-only) | **Proposed** | `/teacher/students` + detail, unique students scoped to owned subjects; grading stays on existing pages. See [Teacher Students spec](docs/specifications/2026-12-20-teacher-students.md). |

Full proposal set (incl. permission matrix and regression/acceptance matrix):
[docs/README.md](docs/README.md#proposed-documents-2026-12-20-adviser-revisions--not-implemented) ·
[roadmap](docs/superpowers/plans/2026-12-20-adviser-revisions-implementation-roadmap.md) ·
[consolidated student-sections + Teacher Students plan (2026-12-21)](docs/specifications/2026-12-21-student-sections-and-teacher-students-plan.md)
(rollout for the 7 currently enrolled students — additive empty tables,
legacy enrollments grandfathered, membership via student request + admin
approval; Teacher Students ships after sections so its section
column/filter works on day one).
Until approved and implemented, the existing criteria below and
`academic-workflows.md` govern; the "Class sections…" deferred row remains in
force as current status.

## Deferred requirements

These were listed in the original implementation plan as follow-ups. They are not implemented; none should be described as complete.

| Requirement | Status | Note |
| --- | --- | --- |
| Real file uploads for submissions and learning materials | **Teacher attachments implemented locally (2026-12-16, not deployed); student submission uploads still planned** | Teacher lesson/assessment attachments ship via Cloudinary signed uploads with quarantine scanning (FIL-01…06); student submissions remain text plus an optional HTTP(S) link. Production launch requires a configured malware scanner and rollout approval. |
| Interactive quizzes with auto-scoring | **Planned** | Every assessment is teacher-graded. |
| Notifications for upcoming or overdue work | **Planned** | No email or in-app notification system. |
| Reopen or reconsider a finalized term | **Planned** | Finalized terms and snapshots are immutable. Reopening would require a new audited design. |
| Grade transmutation, report cards, parent/guardian view | **Planned** | No transmutation table, report card or guardian role. |
| Class sections, schedules, attendance, multiple teachers per subject | **Planned** | Each subject has one owning `teacherId`. |
| Full 18-module content for the other seven Grade 10 subjects | **Planned** | Only the Science 10 demo content is seeded. |
| Deletion UI for modules, lessons or assessments | **Known limitation** | No delete entry point. Database relations use restrictive or cascade rules as documented in the architecture. |
| Submission window strictness without a cutoff | **Known limitation** | A null `acceptUntil` accepts late work until the term is finalized; there is no per-assessment closure unless a cutoff is set. |

## Operational prerequisites before real classroom use

1. An administrator approves teacher requests and subject enrollments at `/admin`. Pending records grant no academic access.
2. Each subject that must use Grade 10 curriculum rules is explicitly designated. No title or role inference is performed.
3. Each term has 18 numbered modules with all six component slots mapped, at least one published and required slot per module, and a term exam; only then can readiness be confirmed.
4. Production email (`RESEND_API_KEY`, `EMAIL_FROM`) is configured if verification and password reset must work.
5. Google sign-in and the custom-domain callback are verified against the real deployment if those features are expected.
6. User acceptance testing is performed and recorded. The automated suites do not prove browser workflows.

See [docs/deployment/operations.md](docs/deployment/operations.md) for procedures and [docs/specifications/academic-workflows.md](docs/specifications/academic-workflows.md) for behavior.
