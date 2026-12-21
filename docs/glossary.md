# SBHS LMS glossary

Canonical domain language. Where everyday words conflict with these
definitions, these definitions win. Mangled synonyms to avoid are listed
per term. Decisions behind contested terms live in
[decisions/0001-unified-admin-domain-model.md](decisions/0001-unified-admin-domain-model.md).

## People and roles

| Term | Meaning | Avoid |
| --- | --- | --- |
| **Administrator** | The everyday school admin: holds the single role `admin`. Approves/rejects teacher and enrollment requests, manages users and roles (audited), creates/assigns/publishes subjects, and has read-only Academic Oversight of every subject. Never authors, grades, configures examinations, changes weights, or finalizes terms. Granted only via the bootstrap script (first admin) or an audited UI grant — never via onboarding. | "Platform admin" (implies a separate break-glass tier; there is none), "superuser" |
| **Teacher** | Holds the single role `teacher` **and** `teacherReview = APPROVED`, verified email, not actively banned. Only then effective; writes only to subjects they own. | Calling a pending/rejected applicant a teacher |
| **Academic oversight** | The Administrator's read-only, school-wide view (the `/teacher` routes labelled "Academic Oversight" for admins): subject progress, assessments, grading queues, examination configurations, and finalized results. No academic writes; impersonated sessions are likewise read-only for writes. | "Admin teaching", "super-teacher" |
| **Student** | Holds the single role `student`. Self-service choice at onboarding; grants no subject access by itself. | — |
| **Single role** | Exactly one of `student` / `teacher` / `admin` per person. Changing role replaces the old one; legacy comma-separated role strings are migration debt, not a feature. | "Roles" as a set a person accumulates; "student-teacher" |
| **Effective role** | What `academicRoles()` derives from the stored record: empty unless email is verified and no active ban; `teacher` additionally requires `teacherReview = APPROVED`. Stored role ≠ effective role whenever a gate fails. | Treating the raw `role` string as permission |
| **Teacher request** | A person's request for teacher authority, recorded as `teacherReview` (`PENDING` → `APPROVED`/`REJECTED`) before any `teacher` role exists. Approval sets role `teacher` + `APPROVED`; the request grants nothing while pending. | "Teacher application" used interchangeably with the role itself |

## Requests and decisions

| Term | Meaning | Avoid |
| --- | --- | --- |
| **Enrollment request** | One student's request for one published subject (`@@unique([studentId, subjectId])`). Only `APPROVED` grants subject access. Pending/rejected = no access. | "Enrollment" unqualified — always say request or approved enrollment |
| **Decision** | An administrator's APPROVED/REJECTED outcome on a teacher or enrollment request, recorded as an audit event. A decision on a pending request is a decision; changing a decided request is a **reversal**. | "Approval" for both directions |
| **Reversal** | Changing an APPROVED↔REJECTED decision after it was made. Requires confirmation and an internal reason (ADR 0001 §3). Reversing a teacher is a role switch and obeys reassign-subjects-first. | "Flip", "toggle", "undo" as if it were a correction with no trace |
| **Re-request** | A rejected request returning to `PENDING` (teacher re-applies or chooses Student; enrollment re-requests). Prior decisions stay in history. | "Reopen" (reserved: finalized terms are never reopened) |
| **Audit event** | The unified, append-only record of an admin action: actor, action, target, subject if relevant, internal reason, before/after, timestamp (displayed in `Asia/Manila`). Supersedes `AccessDecision` once built; legacy `AccessDecision` rows are preserved/migrated. | "History" for the UI and the record interchangeably; "log" implying throwaway diagnostics |
| **AccessDecision** *(legacy)* | Pre-ADR-0001 table: reviewer/target email snapshots, subject snapshot, `ReviewStatus` decision. No kind, reason or previous status — teacher vs enrollment is inferred from `subject = null`. Immutable; migration source for audit events. | Writing new code against it as if it were the permanent model |

## Powers and guardrails

| Term | Meaning | Avoid |
| --- | --- | --- |
| **Impersonation** | An administrator acting through another person's session (never an administrator's; server-blocked by the missing `impersonate-admins` permission). Every use is audited; `Session.impersonatedBy` is the session-level marker. | "Login as" in user-facing copy; "su" |
| **Guarded delete** | Deleting a user account only when the person has no subjects, submissions or grades, behind strong confirmation. Otherwise refused — ban instead. Protects historical records and finalized snapshots from cascade deletion. | Unqualified "delete user" as a routine action |
| **Ban** | Suspending an account (`banned`, optional reason/expiry). A banned person has no effective role while the ban is active, whatever their stored role. The ordinary alternative to guarded delete. | "Deactivate" (implies a soft, reversible-by-default state with different semantics) |
| **Bootstrap exception** | `scripts/set-role.ts` directly setting a role in the database. Sanctioned **only** to create the first administrator; unaudited by necessity. Every later grant goes through the audited UI path. | Using the script for routine role changes |
| **Last active admin guard** | Refusal to demote, ban or delete the last administrator who could still sign in (verified, not banned, role `admin`). Prevents permanent lockout of the school. | Relying on not-yourself UI guards alone |

## Subjects

| Term | Meaning | Avoid |
| --- | --- | --- |
| **Subject creation** | Administrator creates a subject and assigns exactly one approved teacher (`Subject.teacherId`). One teacher per subject; no sections. | "Course creation" by teachers (no such UI); claiming subjects come from the admin panel before the build lands |
| **Reassign subjects first** | A teacher's role cannot change away from `teacher` (including via reversal) until each owned subject is reassigned to another approved teacher. Student-side history (submissions, snapshots) is preserved, access simply ends. | Silent orphaning of subjects onto a non-teacher |

## Cross-cutting (pre-existing terms, kept for continuity)

| Term | Meaning |
| --- | --- |
| **Published / required** | Curriculum flags: completion and exam eligibility count only work that is both. See `CUR-03`. |
| **Finalized term** | A term locked by atomic finalization; its `TermGrade` snapshots are immutable and never backfilled for late enrollees. See `GRD-04`/`GRD-05`. |
| **Completion ≠ grade** | Lesson reads + confirmed submissions track learning separately from scores. See `CUR-07`. |

## Proposed terms (2026-12-20 adviser revisions, not yet canonical)

| Term | Meaning | Avoid |
| --- | --- | --- |
| **Section** *(proposed)* | A grouping for one configured grade level + `academicYear` (any supported grade; Grade 10 is the demo/research focus) with assigned subject **offerings**. Administrator-managed, archived not deleted. Membership alone grants no subject access; approving a student's section request creates the subject enrollments. See [section management](specifications/2026-12-20-section-management.md). | "Class offering", "Grade-10-only class" |
| **Grade level** *(proposed)* | An administrator-configured school grade (seeded Grade 7–10). Sections and subject definitions belong to exactly one; archived grades leave pickers but historical names remain. | The hard-coded enum of four values (pre-revision) |
| **Subject definition** *(proposed)* | A reusable catalog subject (title, description, grade level) with no teacher or curriculum of its own. | "Subject" unqualified |
| **Subject offering** *(proposed)* | One section/year's concrete instance of a definition: the existing `Subject` row with its own teacher, curriculum, terms, assessments, and enrollments. Different sections can offer the same definition through different teachers. | Assuming two offerings share curriculum or students |
| **Grade template** *(proposed)* | The default set of subject definitions provisioned when a new section of that grade is created. Snapshot-only: later edits never modify existing sections. | "Template sync" (does not happen automatically) |
| **Section membership** *(proposed)* | One student's assignment history to a section: at most one active (`endedAt IS NULL`), started only by an approved section request (`sourceRequestId`); transfers end/start atomically and are audited. | "Enrollment" unqualified (that is the subject-level grant/record — ACC-04) |
| **Section enrollment request** *(proposed)* | A student's PENDING/APPROVED/REJECTED/REVOKED request to join a section — the only student-facing enrollment method. Approval atomically creates the membership and subject enrollments; reversal (REVOKED) undoes a current approval. | "Section assignment" (admin-direct assignment does not exist) |
| **Enrollment origin** *(proposed)* | Whether an `Enrollment` was granted by a section approval (`SECTION_APPROVAL`, attributed to its request) or predates section enrollment (`LEGACY_INDIVIDUAL`). Only solely-section grants are revoked (→ REVOKED) by transfers/unassign/reversal. | Treating every APPROVED row as section-granted |
| **Revoked enrollment** *(proposed)* | An enrollment whose granting section membership ended (transfer/unassign/reversal): status REVOKED, row and all academic records preserved. Distinct from **Rejected** (an administrator denied a pending request). | Calling a transfer outcome a "rejection" |
| **Module distribution** *(proposed)* | 18 modules per subject split Preliminary 1–6 / Midterm 7–12 / Finals 13–18 (vs. today's 18 per term). | "18 modules per term" once the proposal is adopted |
| **My students** *(proposed)* | Unique students with ≥1 enrollment (any status) in subjects a teacher owns — the Teacher Students page scope; distinct from the dashboard's "approved enrollments" row count. | "Enrollment count" for unique students |
