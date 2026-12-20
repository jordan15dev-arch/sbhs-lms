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
| **Create/edit/archive Section ★** | ✔ audited | — | — | — | partial unique name |
| **Assign / transfer / unassign student ↔ Section ★** | ✔ audited | — | — | — | one-active partial unique |
| View sections/rosters | ✔ all | R via Students page (own students' sections) | — | own label at most | — |
| Approve teacher / enrollment requests | ✔ audited | — | — | — | `reviewAccess` txn |
| Manage users/roles/bans/sessions/subjects (publish, reassign) | ✔ audited | — | — | — | last-admin guard |
| Run Category A data move / demo rebuild | ✔ owner-operated script only | — | — | — | dry-run + confirm guards (MIG) |
| Run/re-run revised demo seed | ✔ owner-approved | — | — | — | preserve-first upserts |

## 2. Rules behind the cells

| ID | Rule |
| --- | --- |
| **PRM-01** | Every ★ write re-reads the session and effective role server-side and re-checks inside its transaction (ACC-01/05 house pattern); UI hiding is never the gate. |
| **PRM-02** | Section membership is not an authorization input anywhere: no cell above grants subject access because of a section (SEC-06, OD-SEC-3 option (a)). |
| **PRM-03** | Admin cells are read-only for teaching surfaces (curriculum, grading, finalize, exam config) exactly as today; the only new admin *writes* are section management and the existing domain actions, all audited. |
| **PRM-04** | Teacher Students detail denial is NOT_FOUND for out-of-scope students (TST-05/OD-TST-2) while subject-page denials keep today's FORBIDDEN/NOT_FOUND split; both are server-enforced. |
| **PRM-05** | Operations scripts (data move, demo seed) are not roles: they require the owner-operated confirmations of the migration plan and leave audited approval events where the app domain owns the decision (demo seed already does). |

## 3. Acceptance criteria

1. Matrix cells encoded as integration/browser cases per release phase (roadmap §Regression): cross-teacher detail NOT_FOUND, admin section writes audited, teacher section-write attempts refused by direct action call, student section assignment carries no enrollment.
2. No proposal cell weakens an existing ACC-05 denial (oversight-access suite stays green).

## 4. Open decisions touching this matrix

OD-SEC-3 (section↔enrollment coupling would add admin auto-enrollment cells
and change PRM-02), OD-TST-1/2 (list scope and denial semantics),
OD-MOD-4 (ranges for non-designated subjects). See companion specs.
