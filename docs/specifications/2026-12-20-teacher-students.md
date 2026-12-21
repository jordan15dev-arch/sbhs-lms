# Teacher Students page — adviser revision (PROPOSED)

- **Status:** Proposed — not implemented. Current teacher surfaces are the
  `/teacher` dashboard, subject/term pages, and per-assessment grading pages
  (see [`2026-12-16-teacher-dashboard-and-navigation-design.md`](../superpowers/specs/2026-12-16-teacher-dashboard-and-navigation-design.md)
  and [`2026-12-16-teacher-assessment-and-grading-design.md`](../superpowers/specs/2026-12-16-teacher-assessment-and-grading-design.md));
  functional rules stay in [`academic-workflows.md`](academic-workflows.md).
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

## 2. Current state (verified 2026-12-20)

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
| **TST-01** | **List route `/teacher/students`** (server-rendered, `sign` shell, `instant = false` + `connection()` house pattern). One row per **unique student** with ≥1 enrollment (any `reviewStatus`) in a subject the viewer teaches (admin viewer: all subjects, labelled Academic Oversight). Columns: name, email, section (active membership name, or "No section assigned" per section spec SEC-07), subjects with per-subject enrollment status chips, current-term progress summary, submissions awaiting grading count. | Teacher of 3 subjects where one student takes all 3 sees **one** row with three status chips; dashboard's enrollment-row count is untouched and not conflated. |
| **TST-02** | **Search, filter, sort, paginate — server-side via query params** (GET form; deep-linkable; no client-only state). Search: case-insensitive substring on name/email. Filters: section (incl. Unassigned), subject, enrollment status, grade level (subject's). Sort: name (default), email, section, most-recently-enrolled. Page size 25, pager clamps like the admin lists; changing search/filter resets to page 1. Sort headers expose `aria-sort`. | Each control works via URL alone; empty result shows a sign empty state (no error); pager never strands the user on an out-of-range page. |
| **TST-03** | **Detail route `/teacher/students/[studentId]`.** Per owned subject the student is enrolled in (any status): enrollment status + since date; per term — completion `completed/required` with module breakdown (reuse `curriculumProgress` output shape), provisional grade (`computeProvisional`) or finalized snapshot (`TermGrade`) when finalized, exam eligibility status/reason (JH subjects; "No Junior High eligibility gate" otherwise), and submissions list (assessment, status, score/feedback, submitted/graded times) **linking to `/teacher/assessments/[assessmentId]`** for grading. No grading form is duplicated here. | Detail for a PENDING-only enrollment shows status and no fabricated progress; S5-style graded exam shows score+feedback linking to its assessment page. |
| **TST-04** | **Progress is computed, never stored.** Completion reuses CUR-07 rules (published+required only; drafts excluded). Eligibility reuses EXM-02 server logic on read — the page displays the reason string, it does not reimplement gating. | Numbers match the student subject page and exam card for the same student/term. |
| **TST-05** | **Empty states.** Teacher with no subjects / no enrollments: sign panel explaining students appear once enrollments are approved (and existing pending requests are visible as PENDING rows). Filter-no-match state distinct from no-students state. | Encoded as browser cases. |

## 4. Business rules

- "My students" = unique students with ≥1 enrollment (any status) in
  `Subject.teacherId = viewer`. APPROVED rows carry progress/eligibility;
  PENDING/REJECTED/REVOKED rows display status only (completion is
  meaningless without access — TST-03; see OD-TST-1 for the alternative).
  REVOKED (section-lifecycle withdrawal, SEC-15) is shown as its own chip,
  never conflated with REJECTED.
- Section shown is the student's *current* membership (SEC-03), read-only
  here; a transfer is reflected immediately.
- Finalized terms show the frozen snapshot and label it finalized (GRD-05);
  provisional grades are labelled provisional and completion ≠ grade (CUR-07).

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

Performance requirement (data-access shape): the **list** query must paginate
students first and compute progress only for the returned page, batched
(one progress query + one submissions aggregate per page, in the style of
`curriculumProgress`'s slot-target sets) — never a per-row
`curriculumProgress` call over all enrollments. The **detail** page may call
`curriculumProgress`/`examEligibility` per subject-term it displays (bounded
by the teacher's subject count). Proposed query module:
`src/lib/lms/teacher-students-queries.ts` with
`getTeacherStudents(viewerId, isAdmin, filters)` and
`getTeacherStudentDetail(viewerId, isAdmin, studentId)`.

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

- Read-only surface: no transaction needed; every query re-checks the
  viewer scope server-side (form/URL ids never trusted — ACC-05 pattern).
  The detail query joins through `Enrollment → Subject.teacherId` (or admin),
  so a forged id simply matches nothing → NOT_FOUND.
- Impersonated teacher sessions may read (house rule) but grading links land
  on pages whose writer gate already refuses impersonated writes.
- Email display follows existing precedent (owning teacher sees student
  email in grading queues); no new disclosure class is introduced.

## 10. Acceptance criteria (summary)

1. Unique-student list with section/status/search/filter/sort/pagination (TST-01/02).
2. Detail parity with student views; grading reachable in one click, performed only on existing pages (TST-03/04).
3. Cross-teacher and student/admin write isolation verified (integration + browser).
4. Axe serious/critical = 0 on list/detail (desktop + mobile), keyboard-reachable controls, focus-visible sign styling.

## 11. Dependencies and cross-references

- Consolidated planning entry point (2026-12-21 addendum: build sequence
  after sections, gates): [`2026-12-21-student-sections-and-teacher-students-plan.md`](2026-12-21-student-sections-and-teacher-students-plan.md).
- Shell/navigation: [`2026-12-16-teacher-dashboard-and-navigation-design.md`](../superpowers/specs/2026-12-16-teacher-dashboard-and-navigation-design.md) (route×role table gains `/teacher/students*`).
- Sections: [`2026-12-20-section-management.md`](2026-12-20-section-management.md) (column/filter; page can ship showing "No section assigned" only if sections slip — not recommended).
- Module distribution: [`2026-12-20-module-distribution-and-exam-eligibility.md`](2026-12-20-module-distribution-and-exam-eligibility.md) (36-max denominators on this page too).
- Rules: ACC-04/05, CUR-07, EXM-02, GRD-02/05 in [`academic-workflows.md`](academic-workflows.md).

## 12. Open decisions requiring owner approval

| ID | Decision | Options | Recommendation |
| --- | --- | --- | --- |
| **OD-TST-1** | List scope by enrollment status | (a) Any status, status shown (TST-01); (b) APPROVED only | **(a)** — teachers also chase pending approvals; (b) hides them |
| **OD-TST-2** | Detail denial semantics | (a) NOT_FOUND for out-of-scope ids; (b) FORBIDDEN like subject pages | **(a)** for enumeration resistance; either is defensible |
| **OD-TST-3** | Email on list rows | (a) Show (precedent in grading queues); (b) name only | **(a)**, consistent with current teacher surfaces |
| **OD-TST-4** | Route shape | (a) `/teacher/students` + `/teacher/students/[studentId]`; (b) subject-nested roster under each subject | **(a)** — one roster across the teacher's subjects, as requested |
