# Role and permission matrix — adviser revisions (PROPOSED)

- **Status:** Proposed — reflects the three companion specs as *proposed*
  rules. Current authority remains ACC-01…05 in
  [`academic-workflows.md`](academic-workflows.md); cells marked ★ are new
  or changed by the proposal. "Teacher" everywhere means effective teacher
  (verified, approved `teacherReview`, not actively banned — ACC-01/03);
  pending/rejected teachers have no teacher rights. Impersonated sessions
  are read-only for all academic writes (ACC-05). Password and Google
  sessions are treated identically.
- **Companions:** [`module distribution`](2026-12-20-module-distribution-and-exam-eligibility.md),
  [`section management`](2026-12-20-section-management.md),
  [`teacher students`](2026-12-20-teacher-students.md),
  [`migration plan`](2026-12-20-database-schema-and-migration-plan.md).

## 1. Matrix

Legend: ✔ allowed · R read-only · — denied · ★ new/changed by this proposal.

| Capability | Admin | Teacher (owner) | Teacher (non-owner) | Student | System/job |
| --- | --- | --- | --- | --- | --- |
| Author modules (6/term ranges ★), lessons, assessments in a subject | R (oversight) | ✔ own subjects | — | — | trigger MOD-02 backstop |
| Map curriculum slots, schedule exam, confirm/withdraw readiness | R | ✔ own | — | — | revision token + start lock |
| Grade submissions; edit weights; finalize term | R | ✔ own | — | — | GRD-04 atomic snapshot |
| View subject progress/grades (own / all) | ✔ all (R) | ✔ own | — | own enrolled only | enrollment re-checked |
| Complete lessons / submit work in a subject | — | — | — | ✔ own APPROVED enrollment | EXM-02 eligibility on read+write |
| Start term exam (JH-designated) | — | — | — | ✔ if eligible (36-max term ★) | `examStartedAt` lock |
| **Teacher Students list `/teacher/students` ★** | ✔ all (R) | ✔ own subjects' students | ✔ own only (scope is the point) | — | scoped query TST-01 |
| **Teacher Students detail `/teacher/students/[id]` ★** | ✔ all (R) | ✔ if ≥1 owned-subject enrollment | — (NOT_FOUND) | — | eligibility/progress reuse |
| **Create/edit/archive Section ★** | ✔ audited | — | — | — | partial unique name; creation provisions template offerings |
| **Manage grade levels ★** (create/edit/archive) | ✔ audited | — | — | — | archive-reference guard |
| **Manage subject definitions ★** | ✔ audited | — | — | — | grade guard |
| **Manage grade templates ★** (future sections only) | ✔ audited | — | — | — | active-pair partial unique |
| **Create offering from definition / assign teacher / publish ★** | ✔ audited | — | — | — | publish needs effective teacher |
| **Author/grade/finalize offerings** | R (oversight) | ✔ own offerings only | — | — | offering.teacherId gates (ACC-05) |
| **Assign/remove subject ↔ Section ★** (published + grade-match; backfill) | ✔ audited | — | — | — | active-pair partial unique |
| **Request section enrollment ★** | — | — | — | ✔ own request | one-PENDING partial unique |
| **Approve/reject/reverse section request ★** (approval creates subject enrollments; reversal/transfers revoke solely-section access) | ✔ audited | — | — | — | atomic tx, SEC-13/14/16 |
| **Unassign student ↔ Section ★** | ✔ audited | — | — | — | one-active partial unique; solely-section rows → REVOKED |
| **Individual subject request ★** (retired) | — | — | — | — refused | action refuses; catalogue read-only |
| View sections/rosters | ✔ all | R via Students page (own students' sections) | — | own membership/request state + available sections | — |
| Approve teacher / enrollment requests | ✔ audited | — | — | — | `reviewAccess` txn |
| Manage users/roles/bans/sessions/subjects (publish, reassign) | ✔ audited | — | — | — | last-admin guard |
| Run Category A data move / demo rebuild | ✔ owner-operated script only | — | — | — | dry-run + confirm guards (MIG) |
| Run/re-run revised demo seed | ✔ owner-approved | — | — | — | preserve-first upserts |

## 2. Rules behind the cells

| ID | Rule |
| --- | --- |
| **PRM-01** | Every ★ write re-reads the session and effective role server-side and re-checks inside its transaction (ACC-01/05 house pattern); UI hiding is never the gate. |
| **PRM-02** | Section membership is not an authorization input anywhere: subject access still requires an APPROVED `Enrollment` (SEC-06 revised). The granting path is administrator approval of a section request (SEC-13), which creates those rows atomically — membership alone (e.g. while PENDING) grants nothing. |
| **PRM-06** | Enrollment provenance is system-owned: `source`/`sectionRequestId` are written only by section approval/backfill/transfer/reversal transactions, never from form input (SEC-15). Lifecycle events may revoke (→ REVOKED) only `SECTION_APPROVAL` rows attributed to the ended membership; `LEGACY_INDIVIDUAL` rows and REJECTED rows are never flipped by lifecycle events. Students see status only, never provenance. |
| **PRM-03** | Admin cells are read-only for teaching surfaces (curriculum, grading, finalize, exam config) exactly as today; the only new admin *writes* are section/grade/definition/template/offering management and the existing domain actions, all audited. Offering `teacherId = null` (provisioned, unassigned) passes no teacher gate; admin oversight reads remain. |
| **PRM-07** | Grade/template/definition cells never rewrite existing sections, offerings, or enrollments: templates snapshot at section creation (SEC-19), definition renames do not cascade to offering snapshot titles, and grade archival renders historical names without touching referencing history. |
| **PRM-08** | Academic-year setup (2026-12-22 amendment, SEC-22…27): preview is an administrator-only **read** (no writes, no audit); apply is an administrator-only audited write joining the same ★ cells (template initialization, section creation/provisioning). Repeated setup never rewrites customized templates (once-per-grade initialization), never enrolls students, and never infers `juniorHighWorkflow` (CUR-04). Section adviser is display-only and confers no cell in this matrix. |
| **PRM-04** | Teacher Students detail denial is NOT_FOUND for out-of-scope students (TST-05/OD-TST-2) while subject-page denials keep today's FORBIDDEN/NOT_FOUND split; both are server-enforced. |
| **PRM-05** | Operations scripts (data move, demo seed) are not roles: they require the owner-operated confirmations of the migration plan and leave audited approval events where the app domain owns the decision (demo seed already does). |

## 3. Acceptance criteria

1. Matrix cells encoded as integration/browser cases per release phase (roadmap §Regression): cross-teacher detail NOT_FOUND, admin section writes audited, teacher section-write attempts refused by direct action call, PENDING section membership carries no enrollment, approval creates exactly the section's published subjects, transfer revokes solely-section access (REVOKED) while preserving shared and legacy access, individual student request refused.
2. No proposal cell weakens an existing ACC-05 denial (oversight-access suite stays green).

## 4. Open decisions touching this matrix

OD-SEC-3 is **superseded (owner, 2026-12-21)**: the cells above already
reflect request+approval coupling, PRM-02 as amended, and PRM-06
provenance. Phase 1b OD-GRD-1…6 (grade storage, offering model M1,
template snapshot-only, nullable-teacher provisioning, OD-SEC-1
supersession, definition backfill grouping) were **approved by the owner
2026-12-21**; the ★ cells above reflect the approved options, including
enroll-on-publish (SEC-21). The 2026-12-22 amendment (SEC-22…27,
OD-SET-1…7, PRM-08) was **approved by the owner 2026-12-22** as amended;
its only matrix change is PRM-08 — no existing cell is weakened.
Remaining open items: OD-TST-1/2 (list scope and denial semantics),
OD-MOD-4 (ranges for non-designated subjects). See companion specs.
