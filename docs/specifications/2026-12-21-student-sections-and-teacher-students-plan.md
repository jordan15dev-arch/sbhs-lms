# Student sections + Teacher Students — consolidated planning (2026-12-21)

- **Status:** Proposed — planned, **not implemented**. No section tables,
  routes, or pages exist yet; current behavior remains
  [`academic-workflows.md`](academic-workflows.md) §7 (no sections; no
  Teacher Students page). This document is the single planning entry point
  for the adviser's second and third requests; detailed rules live in the
  linked specs and are not duplicated here.
- **Inventory basis:** Phase 0 (M0) production inventory 2026-12-20,
  re-verified read-only 2026-12-21 (see `PROGRESS.md`). Counts only; no
  student identities are recorded in planning documents.
- **Companions:** [section management](2026-12-20-section-management.md)
  (SEC-01…17, Phase 1 revision 2026-12-21), [Teacher Students](2026-12-20-teacher-students.md)
  (TST-01…05),
  [permission matrix](2026-12-20-role-and-permission-matrix.md) (PRM-01…05),
  [migration plan](2026-12-20-database-schema-and-migration-plan.md)
  (MIG-01…06),
  [implementation roadmap](../superpowers/plans/2026-12-20-adviser-revisions-implementation-roadmap.md)
  (Phases 2–3 below).

## 1. Student sections — planning

### 1.1 Current state (verified 2026-12-21)

- No `Section`/`StudentSectionMembership` tables or model exist; `User`
  carries no grade/section attribute (CUR-08). Subject access is
  enrollment-gated only (ACC-04).
- **7 students** hold an APPROVED GRADE_10 enrollment (5 demo + 2
  non-demo). All 7 are "unassigned" today — a normal, displayable state
  (SEC-07), not an error.

### 1.2 Target (summary; rules in the section spec)

- **Multi-grade academic structure (Phase 1b revision, 2026-12-21):**
  administrator-configurable `GradeLevel` rows (seeded Grade 7–10; Grade 10
  is the research/demo focus, not a system limit — OD-SEC-1 superseded,
  SEC-18); reusable `SubjectDefinition` catalog subjects per grade; per-grade
  `GradeSubjectTemplate` defaults. `Section { name, gradeLevelId,
  academicYear, archivedAt?, createdById }` groups one grade + year;
  creation **provisions draft offerings** (`Subject` rows, teacher-less)
  from the grade's template snapshot (SEC-19) — template edits never touch
  existing sections. Administrators assign teachers and publish per
  **offering**; the same definition in different sections has different
  offerings/teachers/curricula (SEC-20, model M1 — OD-GRD-2 pending).
  Created/edited/archived by administrators only, audited; **never deleted**
  (SEC-01/02).
- `StudentSectionMembership` history rows — at most **one active**
  membership per student (partial unique index + locked app check);
  assign / transfer (end + start atomically) / unassign are audited
  `AuditEvent`s in the same transaction (SEC-03…05, SEC-10).
- **Sections drive enrollment (OD-SEC-3 superseded by owner instruction,
  2026-12-21; Phase 1 revision):** administrators assign published offerings
  (definition grade = section grade) to sections (SEC-11); students request a section
  (SEC-12 — the only student-facing enrollment method, R1a); administrator
  approval atomically creates the membership plus APPROVED subject
  enrollments (SEC-13), and transfers/unassign/reversal revoke
  solely-section access to a dedicated **REVOKED** status while preserving
  shared subjects and all academic records (SEC-14/15/16). Membership alone
  still grants nothing (SEC-06 revised); enrollment provenance
  (`source` + `sectionRequestId`) distinguishes section-granted rows from
  legacy individual enrollments, which lifecycle events never touch.
- Admin surface: `/admin/sections` — list by grade + year, subject
  assignment per section, rosters, unassign/archive (archive refused while
  members remain, OD-SEC-4a); section-request decisions in `/admin/reviews`.
  Student surface: `/student/sections` (request/re-request; own state).
  Teachers/students are denied admin writes server-side (SEC-08).
- Validation (SEC-09): trimmed name ≤ 60 chars; `academicYear` as
  `YYYY-YYYY` (second = first + 1, OD-SEC-6a); target must hold stored
  role `student`; no assignment to an archived section; case-insensitive
  active-name uniqueness per grade + year.

### 1.3 Rollout for existing students (no backfill)

1. The Phase 2 migration adds tables/columns **empty** — no student is
   auto-assigned and no membership is invented (SEC-07, MIG-05). Existing
   enrollment rows are backfilled to `LEGACY_INDIVIDUAL` by the column
   default; their access is unchanged and lifecycle events never revoke them.
2. After deploy, an administrator configures grade levels/definitions/
   templates (production templates start empty — none invented), creates the
   real sections (offerings provisioned from templates), assigns teachers and
   publishes offerings, and the 7 currently enrolled students (and later
   students) **request** a section through `/student/sections`; the admin
   approves each request (no bulk approval), which atomically creates the
   membership and any missing APPROVED enrollments, no-ops subjects already
   held APPROVED, flips legacy PENDING rows, and reports skipped
   REJECTED/unpublished subjects by name (SEC-13/17). Unassigned students
   remain fully functional on their legacy enrollments and display as
   "No section assigned" in the Teacher Students list.
3. Demo data (Phase 4, owner-gated): the revised thesis-demo seed creates
   **two Grade 10 sections for SY2026-2027** with the demo subjects assigned
   to them, split across demo students S2–S5 via seed-submitted requests
   approved through the same audited domain path, with S1 deliberately left
   without a section request to demonstrate the unassigned state. Section
   names/split are finalized at Phase 4 execution approval (appendix in
   [`thesis-demo-dataset.md`](../deployment/thesis-demo-dataset.md)).

### 1.4 Build order (roadmap Phase 2)

Additive schema + migration (inspected SQL; partial uniques; `ReviewStatus`
REVOKED + provenance columns; grade seeding + one-definition-per-subject
backfill + enum drop per migration-plan §2.5; enum values added
unused-in-transaction) →
`section-domain.ts` (admin-guard advisory → student `FOR UPDATE` → section
`FOR SHARE` → subjects `FOR NO KEY UPDATE` in id order, guarded transitions,
audit in-tx; approval/backfill/transfer/unassign/reversal per SEC-11…17) →
`/admin/sections` + `/student/sections` UI, individual request retired →
integration + PostgreSQL concurrency (concurrent approvals leave one active
membership and no duplicate enrollments; approval-vs-finalization ordering;
transfer revokes solely-section access, preserves shared subjects) +
browser/a11y cases. Acceptance: SEC-01…17 and PRM section cells; lifecycle
events never alter progress, submissions, grades, or legacy enrollments.

## 2. Teacher list of students — planning

### 2.1 Current state (verified 2026-12-21)

- No students/roster page exists. The teacher dashboard counts **approved
  enrollment rows, explicitly not unique students**. Student names/emails
  appear only inside per-assessment grading surfaces today.

### 2.2 Target (summary; rules in the Teacher Students spec)

- **List `/teacher/students`** — one row per **unique** student with ≥1
  enrollment (recommendation: any status, status shown — OD-TST-1a) in a
  subject the viewer owns; admin viewers see all under Academic Oversight
  (read-only). Columns: name, email (OD-TST-3a), **section** (active
  membership name or "No section assigned"), per-subject enrollment
  status chips, current-term progress, awaiting-grading count (TST-01).
- **Server-side search/filter/sort/pagination** via query params (page
  size 25, `aria-sort`): search name/email; filter by section (including
  Unassigned), subject, enrollment status, subject grade level; sort by
  name/email/section/recently enrolled (TST-02).
- **Detail `/teacher/students/[studentId]`** — per owned subject:
  enrollment status/since, per-term completion (reused
  `curriculumProgress`, 36-max denominators after Phase 1), provisional
  grade or finalized snapshot, exam-eligibility reason (reused
  `examEligibility`, never reimplemented), and submissions linking to the
  existing assessment grading pages — no duplicated grading write
  (TST-03/04). An out-of-scope student id returns **NOT_FOUND**
  (OD-TST-2a), leaking neither existence nor colleagues' subjects.
- Performance rule: paginate students first; compute progress only for
  the returned page, batched — never per-row over all enrollments
  (spec §6).

### 2.3 Build order (roadmap Phase 3, after Phase 2)

`teacher-students-queries.ts` (scoped, paginated-first) → list/detail
routes + `TeacherShell` Students nav item → integration (cross-teacher
isolation, admin read-only, multi-teacher slicing) + browser
(search/filter/sort/paginate, detail parity, grading-link round trip) +
axe 0 serious/critical desktop + mobile. Shipping Phase 3 **after**
Phase 2 means the section column/filter works on day one; shipping it
earlier would launch a permanently "No section assigned" column.

## 3. Sequence, dependencies, and gates

| Step | Depends on | Production effect |
| --- | --- | --- |
| Phase 1 — 6/6/6 curriculum core | Phase 0 inventory (done, re-verified 2026-12-21) | None until gated deploy (Phase 4) |
| Phase 2 — sections backend + admin UI | OD-SEC decisions (§4) | Additive tables only; no assignments invented |
| Phase 3 — Teacher Students pages | Phase 2 (section column/filter) | None (read-only) |
| Phase 4 — demo revision + production execution | Phases 1–3 verified on disposable; fresh inventory + verified backup; English 10 OD-M0-1(b) execution | Gated deploy + demo rebuild; non-demo preservation re-measured at execution (Dec 21 baseline: non-demo users 7, subjects 4, approved enrollments 4 — account activity after Dec 20 M0 changed these counts) |

## 4. Open decisions (recommendations in linked specs)

| ID | Decision | Recommendation |
| --- | --- | --- |
| OD-SEC-1 | Section scope | **Superseded (Phase 1b, 2026-12-21):** all configured grade levels (SEC-18); OD-GRD-1…6 in section spec §13 |
| OD-SEC-2 | Membership model | (a) History join model, not `User.sectionId` overwrite |
| OD-SEC-3 | Section ↔ enrollment | **Superseded 2026-12-21 (owner):** request + approval auto-enrolls (C′); R1a/R2a/R3a/R4a/R5a approved, R6/R7 revised to provenance + REVOKED lifecycle (SEC-13…16) |
| OD-SEC-4 | Archive with members | (a) Refuse until emptied |
| OD-SEC-5 | Student grade attribute | Revised (Phase 1b): no `User` column; grade derived from active section (SEC-03) |
| OD-SEC-6 | Academic year | (a) Validated `YYYY-YYYY` string |
| OD-TST-1 | List scope | (a) Any enrollment status, shown |
| OD-TST-2 | Detail denial | (a) NOT_FOUND for out-of-scope ids |
| OD-TST-3 | Email on rows | (a) Show (existing teacher precedent) |
| OD-TST-4 | Route shape | (a) `/teacher/students` + `/teacher/students/[studentId]` |

## 5. Acceptance checklist (planning level)

- [ ] Admin creates/archives sections, assigns/removes section subjects
  (published + grade-matched, with backfill), and decides student section
  requests with audit; teachers/students denied server-side; the individual
  student subject-request path is retired.
- [ ] Exactly one active membership per student under concurrent approvals;
  transfers revoke solely-section access (REVOKED), preserve shared
  subjects and legacy enrollments, and never touch progress/submissions/grades;
  skipped REJECTED/unpublished subjects are named in the admin result.
- [ ] All 7 currently enrolled students show "No section assigned" until
  an admin assigns them; demo seed shows split sections + S1 unassigned.
- [ ] Teacher sees one unique-student row per student across owned
  subjects, with section filter working; cross-teacher detail is
  NOT_FOUND; admin oversight is read-only.
- [ ] Detail numbers match student pages; grading happens only on the
  existing assessment pages.
- [ ] `npm test`, PostgreSQL concurrency suite, browser/a11y suites green
  on disposable databases; no production migration without the Phase 4
  gates (fresh backup + SHA-256, SQL inspected, rollback rehearsed).

## 6. Addendum 2026-12-22 — defaults, bulk setup, number/adviser (approved plan)

Owner-approved (as amended): 8 default subjects initialized once per grade
(32 templates, customized templates preserved on re-runs); read-only
academic-year setup preview, then per-grade transactional provisioning of
Sections 1–20 (default, not a cap) with SEC-19 draft offerings —
completed/skipped/conflicting/failed reported per grade; section
`number` (positive, unique per grade+year including archived) and optional
`adviserId`; `juniorHighWorkflow` never inferred (CUR-04 verified — OD-SET-4
revised). Full requirements: section-management spec §15 (SEC-22…27),
permission matrix PRM-08, migration plan MIG-09/§2.7 (additive migration 16).
Implementation pending; local/disposable verification only until a separate
production release approval.

**Status 2026-12-22:** implemented locally and fully verified on disposable
databases (PROGRESS.md entry of the same date: 77/77 unit+integration,
67/67 native PostgreSQL, desktop 29/29 + mobile browser suites, production
build on a 16-migration disposable DB). Not pushed or deployed; production
release of migration 16 is gated on the updated migration runner +
maintenance rehearsal. Section-based enrollment automation remains a
separate future amendment (not implemented).
