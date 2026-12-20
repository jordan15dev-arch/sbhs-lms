# Section management — adviser revision (PROPOSED)

- **Status:** Proposed — not implemented. Current behavior remains
  [`academic-workflows.md`](academic-workflows.md) §7 ("no sections") and the
  CUR-08 known limitation (a subject's `gradeLevel` is a catalogue label; no
  student grade/section attribute exists). This proposal extends ADR 0001's
  domain model; it does not amend it until approved and implemented.
- **Requested:** 2026-12-20 (thesis adviser). Students must belong to sections.

## 1. Purpose and scope

Add homeroom-style sections for students: administrators create/edit/archive
sections per academic year, assign students to sections, and transfer them,
with full audit history. Teachers see their students' sections (read-only,
via the Teacher Students page). In scope for v1: Grade 10 sections (see
OD-SEC-1). Out of scope: schedules, attendance, section-specific curricula,
section-scoped subjects, guardian views, and automatic enrollment changes
(unless OD-SEC-3 chooses otherwise).

## 2. Current state (verified 2026-12-20)

- No `Section`/`Membership` model exists (Prisma schema; grep for
  `section` in `src/` finds only HTML `<section>` elements). ROADMAP lists
  sections as deferred/planned.
- `User` has no grade or section attribute (CUR-08 limitation). `Subject.gradeLevel`
  (GRADE_7…10, default GRADE_10) labels the subject only.
- Access is enrollment-gated (`Enrollment` `@@unique([studentId, subjectId])`,
  APPROVED required — ACC-04). Section membership must not weaken this.
- Administrator writes follow one audited pattern:
  `requireAdminActor` + row locks + `writeAuditEvent` writing an `AuditEvent`
  (actor/target/subject snapshots, before/after, internal reason) in the same
  transaction (`src/lib/lms/admin-domain.ts`, ADR 0001 §5). New `AuditAction`
  enum values are additive in PostgreSQL.
- Existing students (production and demo) have no section; "unassigned" must
  be a normal, displayable state (SEC-07).

## 3. Approaches considered

| Approach | Sketch | Trade-off |
| --- | --- | --- |
| **A (recommended v1)** | Independent homeroom sections + membership-history model. Section ≠ enrollment; assignment never grants or removes subject access. | Preserves ACC-04/GRD-04 exactly; teacher students page gains a section column/filter. Does not auto-enroll anyone. |
| B | `User.sectionId` single FK, overwritten on transfer; history only in `AuditEvent`. | Smaller schema, but loses structured membership history and academic-year memberships; complicates a later history need the adviser already hints at ("historical records"). |
| C | Sections own subject offerings; assignment auto-creates enrollments (PENDING or APPROVED). | Changes the approved-enrollment model, finalization rosters, and demo approval story; needs a much larger decision. Only with explicit owner approval (OD-SEC-3). |

## 4. Functional requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| **SEC-01** | **Section = homeroom grouping for one academic year and grade.** Fields: `name` (e.g. "Mabini"), `gradeLevel`, `academicYear`, `archivedAt` (nullable), timestamps, `createdById`. Section creation is administrator-only and audited (`SECTION_CREATED`). | Admin creates a section; duplicate active name in same grade+year is refused (SEC-09). |
| **SEC-02** | **Edit and archive, never delete.** Admin may rename a section and correct grade/year only while it has no memberships (grade/year are identity for history; renaming labels is safe anytime). Archive sets `archivedAt`; archived sections disappear from pickers/list defaults but their memberships and audit history remain. No delete path exists. | Archived section still shows on historical memberships/audit; no UI or action deletes a section. |
| **SEC-03** | **Assignment is membership history.** `StudentSectionMembership` rows: student, section, `assignedAt`, `assignedById`, `endedAt` (nullable). A student has **at most one active membership** (`endedAt IS NULL`), enforced by a partial unique index (DB) and a locked check (app). | Second active assignment without transfer is refused; DB rejects a forced duplicate. |
| **SEC-04** | **Transfer = end + assign, atomically.** Transfer ends the current membership (`endedAt = now`) and creates the new one in one transaction, audited as `STUDENT_SECTION_TRANSFERRED` with before/after section snapshots and optional internal reason. Assigning the section the student already actively belongs to is an idempotent no-op (no audit row, mirroring `setSubjectPublished`). | Concurrent transfers leave exactly one active membership; history shows both memberships ending/starting. |
| **SEC-05** | **Unassign** ends the active membership without a successor (`STUDENT_SECTION_UNASSIGNED`, optional reason). The student returns to the SEC-07 unassigned state. | Teacher Students page then shows "No section assigned". |
| **SEC-06** | **Section membership never grants academic access.** Subject reads/writes still require an APPROVED `Enrollment` (ACC-04) and owner-teacher gates (ACC-05). Transfers do not touch enrollments, progress, submissions, grades, or attachments. | A sectioned student without enrollment still cannot open the subject; a transferred student's graded work and snapshots are unchanged. |
| **SEC-07** | **Unassigned is valid and visible.** Students with no active membership (all current production/demo students at migration time) display as unassigned; lists offer an "Unassigned" filter. No backfill invents assignments. | Migration adds tables only; existing students verify as unassigned. |
| **SEC-08** | **Views.** Admin section management page (`/admin/sections`, proposed): list (grade, academic year, name, active member count, archived shown separately), create/edit/archive, per-section roster with assign/transfer/unassign actions. Teacher Students page shows section read-only (see teacher-students spec). Student-facing section display is optional/minimal in v1 (own section name at most; no writes). | Admin-only route gates like `/admin/*`; teachers/students cannot open it. |
| **SEC-09** | **Validation.** Name: trimmed non-empty, ≤60 chars. `academicYear`: `YYYY-YYYY` with second = first + 1 (e.g. `2026-2027`). Grade: valid `GradeLevel`. Target user must hold stored role `student` (effective-role bans do not block assignment data). Section must not be archived for assignment/transfer. Archive with active members is **refused** until they are transferred/unassigned (OD-SEC-4). Name uniqueness is case-insensitive among non-archived sections of the same grade+year (partial unique index on `lower(name)`; app check gives the friendly error). | Each bad input is refused with a specific message and zero writes. |
| **SEC-10** | **Audit.** Every create/edit/archive/assign/transfer/unassign writes one `AuditEvent` in the same transaction (ADR 0001 §5 shape: actor email snapshot, target student email, before/after `{sectionId, name, gradeLevel, academicYear}`, internal reason where supplied, never secrets). New enum values: `SECTION_CREATED`, `SECTION_UPDATED`, `SECTION_ARCHIVED`, `STUDENT_SECTION_ASSIGNED`, `STUDENT_SECTION_TRANSFERRED`, `STUDENT_SECTION_UNASSIGNED`. | History page shows section events; a failed write rolls back its audit row too. |

## 5. Business rules

- One active section per student, school-wide, across years: starting a new
  academic year's section requires ending the old membership (transfer flow).
  Bulk year rollover is an operations procedure, not v1 automation.
- Grade coherence is **not** enforced in v1 (students carry no grade
  attribute — CUR-08). If SEC sections are Grade-10-only (OD-SEC-1), the UI
  restricts creation to `GRADE_10`; the model still stores `gradeLevel`.
- Section ≠ class offering: two sections' students in the same subject share
  the same modules, assessments, and exam. Ordering/grouping only.

## 6. Role-based permissions

| Action | Admin | Teacher (approved) | Student | System |
| --- | --- | --- | --- | --- |
| Create/edit/archive section | ✔ audited | ✘ | ✘ | — |
| Assign / transfer / unassign student | ✔ audited | ✘ | ✘ | locks + partial unique |
| List sections & rosters | ✔ all | read-only, only sections of students enrolled in owned subjects (via Teacher Students page; no standalone section admin) | own section label at most | — |
| See a student's section | ✔ | ✔ if student enrolled in owned subject (any status per teacher-students spec) | self only | — |

Full matrix: [`2026-12-20-role-and-permission-matrix.md`](2026-12-20-role-and-permission-matrix.md).

## 7. Data-model requirements

- `Section { id, name, gradeLevel, academicYear, archivedAt?, createdById?, createdAt, updatedAt }`;
  indexes `(gradeLevel, academicYear)`, `archivedAt`; partial unique
  `(gradeLevel, academicYear, lower(name)) WHERE archivedAt IS NULL` (raw SQL
  in migration — Prisma cannot express it; documented in schema comment).
- `StudentSectionMembership { id, studentId → User (Cascade), sectionId → Section (Restrict), assignedById → User? (SetNull), assignedAt, endedAt? }`;
  indexes `studentId`, `sectionId`, `endedAt`; partial unique
  `studentId WHERE endedAt IS NULL`.
- `User` gains a `sectionMemberships` relation only (no column). `AuditAction`
  gains the SEC-10 values. No change to `Enrollment`, `Submission`,
  `TermGrade`, `LessonProgress`, `CurriculumSlot`, `Attachment`.
- Section rows are never deleted; membership ended rows are the history.

## 8. User workflows

1. **Admin creates sections** for the year, then assigns students from the
   section roster (or a student picker): pick student → assign → audited.
2. **Transfer:** on a roster row, choose new section (+optional reason) →
   membership ends/starts atomically; teacher views update immediately.
3. **Archive:** empty section → archive → hidden from pickers, history kept.
4. **Teacher:** opens Students, filters by section, opens a student whose
   section label confirms homeroom placement (read-only).

## 9. Validation and edge cases

- Assign to archived section → refused. Archive with members → refused (SEC-09).
- Assign a teacher/admin user → refused (stored role must be `student`).
- Same-section assign → no-op success, no audit dup (SEC-04).
- Student deleted (guarded delete) with memberships → memberships cascade
  (bare accounts only; guarded delete already blocks academic history).
- Academic-year rollover: old memberships remain active until ended; the
  admin page groups by year so stale actives are visible, not silent.

## 10. Security and concurrency considerations

- Writes live in a new domain module (proposed `src/lib/lms/section-domain.ts`)
  following `admin-domain.ts`: `requireAdminActor` re-read inside the
  transaction, lock order **student `User` row (`FOR UPDATE`) → section row
  (`FOR SHARE`) → memberships**, audit in the same transaction. Two admins
  transferring one student serialize on the user lock; the partial unique
  index is the backstop. Optimistic guard: transfer form carries the
  expected current section id; mismatch → "changed, refresh" (house pattern).
- Form identifiers are never trusted; every action re-reads the session and
  effective role (ACC-01), identical for password/Google sessions.
- No PII beyond existing patterns: teacher views already expose student
  name/email to the owning teacher (grading queues); section adds a label,
  not a new data class.

## 11. Acceptance criteria (summary)

1. Admin CRUD/archive + assign/transfer/unassign with audit; teachers/students denied server-side.
2. One-active-membership invariant holds under concurrent transfers (PostgreSQL test).
3. Transfers never alter enrollments/progress/grades (regression assertions).
4. Unassigned state renders correctly for pre-migration students.

## 12. Dependencies and cross-references

- ADR 0001 (audit, single role, guarded delete) —
  [`0001-unified-admin-domain-model.md`](../decisions/0001-unified-admin-domain-model.md).
- ACC-01…05, CUR-08 in [`academic-workflows.md`](academic-workflows.md).
- Schema/migration: [`2026-12-20-database-schema-and-migration-plan.md`](2026-12-20-database-schema-and-migration-plan.md).
- Teacher surface: [`2026-12-20-teacher-students.md`](2026-12-20-teacher-students.md).

## 13. Open decisions requiring owner approval

| ID | Decision | Options | Recommendation |
| --- | --- | --- | --- |
| **OD-SEC-1** | Section scope | (a) Grade 10 only in v1 (UI restricts; model keeps `gradeLevel`); (b) all Junior High grades 7–10 at once | **(a)** — matches the adviser request as stated; (b) is a config/presentation widening later |
| **OD-SEC-2** | Membership model | (a) History join model (SEC-03); (b) `User.sectionId` overwrite | **(a)** |
| **OD-SEC-3** | Section ↔ enrollment coupling | (a) Independent (SEC-06); (b) assignment creates PENDING enrollments for the grade's published subjects; (c) assignment auto-APPROVES enrollments | **(a)**. (b)/(c) change ACC-04 and finalization rosters — only on explicit approval with demo/seed changes |
| **OD-SEC-4** | Archive with active members | (a) Refuse until emptied; (b) auto-unassign all members | **(a)** |
| **OD-SEC-5** | Student grade attribute | (a) None in v1 (grade coherence unenforced); (b) add `User.gradeLevel` now and enforce section/subject grade matching | **(a)**, revisit with OD-SEC-1(b) |
| **OD-SEC-6** | Academic year representation | (a) Validated `YYYY-YYYY` string on Section; (b) `AcademicYear` table + FK | **(a)** for v1 scale |
