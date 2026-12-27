# Teacher Students — implemented specification

- **Status (2026-12-27):** Owner manual acceptance passed for local build `54c680d`.
  Phase 5 complete. [Gate 1 local freeze recorded; Gate 2 pending approval](../deployment/2026-12-27-teacher-students.md).
  Functional rules remain in [`academic-workflows.md`](academic-workflows.md).
- **Requested:** 2026-12-20 (thesis adviser). Teachers must have a dedicated
  list of their students.

## 1. Purpose and scope

A dedicated Students workspace inside Teaching: every student connected to
the teacher's subjects, with section, enrollment status, academic progress,
submissions/grades, and examination eligibility, linking into the existing
per-assessment grading pages. Read-only as a page (grading writes stay where
they are). Out of scope: messaging, attendance, guardian views, report
cards/transmutation (Roadmap Priority 5 remains planned), and any new write
path that duplicates existing grading/submission actions.

## 2. Historical baseline (before implementation, 2026-12-20)

- No students/roster page exists. The teacher dashboard counts **approved
  enrollment rows, explicitly not unique students** (`teacher-queries.ts`
  `getTeacherDashboard`, dashboard copy). Student names/emails already appear
  for the owning teacher in the awaiting-grading queue and per-assessment
  submission lists (`pendingGradingQueue`, `getTeacherAssessmentPage`).
- Authorization primitives exist: `requireSubjectTeacher` (writer),
  `requireSubjectManager` (owner-or-admin viewer), layout gate
  `academicPageSession(["teacher","admin"])` with admin read-only oversight
  (ACC-05). Grade/completion primitives exist: `curriculumProgress`,
  `examEligibility`, `computeProvisional`, finalized `TermGrade` snapshots.
- Shell: `TeacherShell` (sign-variant `DashboardShell`) configures nav groups
  (Teaching → Overview; Subjects; contextual Terms). A Students item joins
  the Teaching group (plus an existing `users` icon in `DashboardShell`).

## 3. Functional requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| **TST-01** | **Roster `/teacher/students`** in the canon Teacher shell, server rendered with `instant = false` and `connection()`. One row per unique student with ≥1 enrollment of any status in a viewer-owned subject (admin: all subjects under Academic Oversight). Show linked name, email, current section or "No section assigned", subject/status chips and scoped submissions awaiting grading. Performance is on detail. | A student taking three owned subjects appears once with three chips. Dashboard enrollment counts remain separate. |
| **TST-02** | **Server-side GET controls.** `q` searches name/email by case-insensitive literal substring. `section` chips include All sections and Unassigned. Filter by `subject`, `status` and subject `grade`. The labelled `sort` select offers `name` (default), `email`, `section`, `recent`. `page` holds 25 unique students; clamp high pages and reset to 1 on filter/search changes. | Deep links reproduce the selection. Enrollment filters control inclusion; chips retain the full viewer-scoped slice. Section sorting places unassigned students last. |
| **TST-03** | **Detail route `/teacher/students/[studentId]`.** Per owned subject the student is enrolled in (any status): enrollment status + since date; per term — completion `completed/required` with module breakdown (reuse `curriculumProgress` output shape), provisional grade (`computeProvisional`) or finalized snapshot (`TermGrade`) when finalized, exam eligibility status/reason (JH subjects; "No Junior High eligibility gate" otherwise), and submissions list (assessment, status, score/feedback, submitted/graded times) **linking to `/teacher/assessments/[assessmentId]`** for grading. No grading form is duplicated here. | Detail for a PENDING-only enrollment shows status and no fabricated progress; S5-style graded exam shows score+feedback linking to its assessment page. |
| **TST-04** | **Progress is computed, never stored.** Completion reuses CUR-07 rules (published+required only; drafts excluded). Eligibility reuses EXM-02 server logic on read — the page displays the reason string, it does not reimplement gating. | Numbers match the student subject page and exam card for the same student/term. |
| **TST-05** | **Empty states.** No subjects or enrollments: “No students yet” and enrollment guidance. Pending enrollments already appear. A filtered empty result says “No students match these filters”. | Verify both branches with an empty teacher and an unmatched search. |

## 4. Business rules

- "My students" = unique students with ≥1 enrollment (any status) in
  `Subject.teacherId = viewer`. APPROVED rows carry progress/eligibility;
  PENDING/REJECTED/REVOKED rows display status only (completion is
  unavailable without access — TST-03).
  REVOKED (section-lifecycle withdrawal, SEC-15) is shown as its own chip,
  never conflated with REJECTED.
- Section shown is the student's *current* membership (SEC-03), read-only
  here; a transfer is reflected on the next server read. Current membership and
  advisership alone grant no visibility. Historical records stay with the original
  offering. Do not merge old scores, progress or snapshots into new enrollments.
- Approved offerings appear first on detail. Term links use `?term=PRELIM`,
  `MIDTERM` or `FINALS` and `aria-current`. Missing or invalid terms default to
  `currentTerm` of the first approved offering, or Preliminary if none is approved.
  The selected term applies across offerings. Missing term rows are synthesized
  for display only. A finalized term missing a snapshot explicitly says so.
- Finalized terms use the frozen snapshot (GRD-05); provisional grades are labelled.
  Completion counts only published, required components, independently of scores.
  A missing Junior High term reports unavailable progress and eligibility; subjects
  outside the workflow have no Junior High gate. Ineligible states give the server reason.
- Submissions are newest first within a term. Links to existing grading pages carry
  the assessment identity. No roster count or detail control writes a grade.

## 5. Role-based permissions

| Viewer | List `/teacher/students` | Detail `/teacher/students/[id]` | Writes |
| --- | --- | --- | --- |
| Approved teacher (owner) | Only students of owned subjects | Only if ≥1 enrollment in an owned subject | None on this page; grading via existing assessment pages (ACC-05/SUB-07) |
| Admin | All (Academic Oversight, read-only) | All (read-only) | None — oversight rule preserved; impersonated admin sessions read-only |
| Pending/rejected teacher, student, anonymous | Denied by layout gate → onboarding/sign-in as today | Denied | — |

A detail URL for a student outside the viewer's subjects returns **NOT_FOUND**
(not FORBIDDEN) so existence cannot be enumerated by guessing ids (OD-TST-2);
the query itself is scoped, so the check and the secrecy are the same code
path. Cross-teacher isolation is a required test, mirroring oversight-access.

## 6. Data-model requirements

None. The page reads existing `Enrollment`, `User`, module/slot/progress/
submission/grade data, and (after sections land) `StudentSectionMembership`.
No roster table is introduced — enrollment remains the roster (ACC-04).

`src/lib/lms/teacher-students-queries.ts` exposes `getTeacherStudents(viewerId,
isAdmin, filters)` and `getTeacherStudentDetail(viewerId, isAdmin, studentId)`.
The roster fetches matching student identities, section and latest matching enrollment,
sorts in server memory, then batches subject chips and a grouped submission count
for page IDs. If an assignment disappears before chip lookup, skip the row instead
of falling back to stale data. Totals can briefly differ until the next read.
Detail reads all three terms for each approved offering. `curriculumAndExamEligibility`
returns the progress used by the same exam gate, avoiding duplicate curriculum reads.
Grading uses `computeProvisional` and stored `TermGrade` snapshots. No progress is persisted.

## 7. User workflows

1. Teacher opens **Students** in the sidebar → searches/filters (e.g.
   section = Mabini, subject = Mathematics 10) → sorts → pages.
2. Row → detail: scans per-subject term progress + eligibility reasons →
   clicks a submitted assessment → grades on the existing page → returns.
3. Admin opens the same routes under Academic Oversight to audit rosters
   read-only.

## 8. Validation and edge cases

- Unknown filter/sort/page params fall back to defaults (never 500s);
  page beyond range clamps to the last page (admin-list house behavior).
- Student with enrollments in subjects of *multiple* teachers: each teacher
  sees only their own subject slices on detail (no leakage of colleagues'
  subjects beyond the student's name, already visible as their student).
- Student banned/unverified mid-year: row remains (enrollment history), data
  as stored; no special-casing.
- Search with `%`/`_` wildcards is treated literally (escaped `ILIKE`).

## 9. Security and concurrency considerations

- Read-only surface: `academicPageSession` supplies trusted viewer identity
  and role equally for password and Google sessions. URL parameters cannot
  set administrator status. Reads use the scoped enrollment set; multiple
  statements do not provide a single transactional snapshot.
  The detail query joins through `Enrollment → Subject.teacherId` (or admin),
  so a forged id simply matches nothing → NOT_FOUND.
- Impersonated teacher sessions may read (house rule) but grading links land
  on pages whose writer gate already refuses impersonated writes.
- Email display follows existing precedent (owning teacher sees student
  email in grading queues); no new disclosure class is introduced.

## 10. Requirement verification — local evidence, not owner sign-off

| ID | Result | Evidence and remaining manual check |
| --- | --- | --- |
| TST-01 | Implemented, verified | `tests/integration/teacher-students.test.ts` checks deduplication, status slices, own/foreign teachers, admin totals, counts and transfers. `tests/browser/teacher-students.spec.ts` checks roster links and section chips. Review readability at phone width. |
| TST-02 | Implemented, verified | Same suites cover URL controls, escaped `%`/`_`, sorting, unassigned, pagination and clamping. Confirm preferred filter workflow. |
| TST-03 | Implemented, verified | `tests/browser/teacher-student-detail.spec.ts` covers navigation, provisional/final, revoked, scored activity, feedback, grading destination, admin and denied viewers. Integration verifies empty inactive slices. The scored browser fixture is an activity; a graded exam is not separately exercised end to end here. |
| TST-04 | Implemented, verified | Integration compares all three terms with `getStudentSubjectPage`, including progress, eligibility, provisional and frozen grades. The fixture checks 6/36; the separate browser fixture checks 4/36. |
| TST-05 | Implemented, verified locally | Browser regression checks unmatched filters. Phase 5 preview smoke checked “No students yet” using a teacher with no offerings. An assigned subject with zero enrollments follows the same branch; no dedicated automated case for that variant. |

Roster and detail desktop/mobile axe checks had zero serious/critical findings.
See [the progress record](../../PROGRESS.md) for exact suite counts, benchmark
method, outstanding limitations and independent owner review status.

## 11. Dependencies and cross-references

- Consolidated planning entry point (2026-12-21 addendum: build sequence
  after sections, gates): [`2026-12-21-student-sections-and-teacher-students-plan.md`](2026-12-21-student-sections-and-teacher-students-plan.md).
- Shell/navigation: [`2026-12-16-teacher-dashboard-and-navigation-design.md`](../superpowers/specs/2026-12-16-teacher-dashboard-and-navigation-design.md) (route×role table gains `/teacher/students*`).
- Sections: [`2026-12-20-section-management.md`](2026-12-20-section-management.md) (current membership and lifecycle).
- Module distribution: the [separate proposal](2026-12-20-module-distribution-and-exam-eligibility.md) was not implemented here. Junior High retains 18 modules × six slots per term, followed by its exam; the denominator depends on publication and requirement flags.
- Rules: ACC-04/05, CUR-07, EXM-02, GRD-02/05 in [`academic-workflows.md`](academic-workflows.md).

## 12. Approved decisions

The owner approved the Phase 0 recommendations (§5.1–§5.6) and Phases 1–4.
OD-TST-1a through 4a: include any enrollment status, return NOT_FOUND outside
scope, show email and use a single cross-subject roster with linked detail.
The approved layout puts section chips above the search controls, keeps
progress on detail, and uses a labelled sort select instead of sortable table
headers (`aria-sort` does not apply). Reuse the canon Teacher shell and existing
assessment pages. These decisions supersede the original proposed TST-01/02 layout.
