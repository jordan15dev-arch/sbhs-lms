# Section management and section-based enrollment — adviser revision (PROPOSED, Phase 1 revision 2026-12-21)

- **Status:** Proposed — specification revision only; **not implemented**. Current
  behavior remains [`academic-workflows.md`](academic-workflows.md) §7 ("no
  sections") and ACC-04 (individual subject requests). This proposal extends
  ADR 0001's domain model; it does not amend it until implemented (an ADR 0001
  amendment recording this revision was added 2026-12-21).
- **Requested:** 2026-12-20 (thesis adviser): students must belong to sections.
- **Phase 1 revision (2026-12-21):** owner instruction supersedes the previously
  recommended **OD-SEC-3(a)** (sections independent of enrollment). The
  intended workflow is **section-based enrollment**: administrators configure
  sections, assign subjects to each section; students request enrollment in a
  section; administrator approval atomically creates the corresponding subject
  enrollments. Decisions **R1(a), R2(a), R3(a), R4(a), R5(a)** were approved as
  proposed, and **R6/R7 were revised** by the owner (enrollment provenance,
  atomic audited reversal, transfer revocation with shared-subject
  preservation, a dedicated inactive status instead of administrative
  rejection). Recorded in §13.
- **Phase 1b multi-grade revision (2026-12-21, for owner review):** the LMS is
  **not** Grade-10-only (Grade 10 is the research-respondent focus, not a
  functional limitation). Supported grade levels become administrator-
  configurable (SEC-18); reusable **subject definitions** are distinguished
  from section-specific **subject offerings** (SEC-20 — the existing `Subject`
  row becomes the offering, §7/§14 of this revision); per-grade subject
  **templates** provision a new section's offerings (SEC-19) without ever
  modifying existing sections implicitly. OD-SEC-1 (Grade-10-only) is
  superseded; new decisions OD-GRD-1…6 in §13. **Phase 2 has not
  started** (verified: no section code/schema/routes at `5f310b7`).
- **Approvals + clarifications (2026-12-21):** owner approved **all
  recommended OD-GRD-1…6 outcomes** (§13). Clarified before implementation:
  (1) **newly publishing** a section-assigned offering automatically enrolls
  its section's existing approved members (SEC-21); (2) transfers between
  distinct offerings preserve previous academic records with **no automatic
  merging** of grades/submissions across offerings (SEC-14: each offering's
  records stay under its own ids; a REVOKED enrollment's progress/submissions
  remain readable history, never carried into the new offering); (3) all
  Phase 1 provenance/revocation safeguards (SEC-15/16) are unchanged.

## 1. Purpose and scope

Administrators configure supported grade levels, define reusable subjects per
grade level, set grade-level subject templates, and create sections per
academic year and grade level. Creating a section provisions its subject
offerings from the grade's template; administrators customize offerings per
section (including assigning a different teacher per offering). Students
enroll **by section**: a student requests a section, an administrator approves
or rejects that request, and approval atomically creates the student's subject
enrollments for the section's **published** offerings. Membership history,
transfers, unassignment, and approval reversal are fully audited. Teachers
manage only their assigned offerings' students, materials, assessments, and
grades. In scope: all administrator-configured grade levels (seeded
Grade 7–10 at migration). Out of scope: schedules, attendance, capacity
limits, guardian views, student withdrawal of a pending request,
administrator-direct assignment without a student request (R2a), bulk
approval/rejection (ADR 0001 §7), any student-facing individual subject
request (R1a), shared/copied curriculum between offerings of the same
definition (each offering's curriculum is independently authored — §3), and
automatic template synchronization into existing sections (OD-GRD-3).

## 2. Current state (verified 2026-12-20/21)

- No `Section`/`Membership` model exists (Prisma schema; grep for `section`
  in `src/` finds only HTML `<section>` elements). ROADMAP lists sections as
  deferred/planned.
- `Subject` today conflates catalogue subject and offering: one row carries
  `title`, `description`, `gradeLevel` (enum `GRADE_7…10`, default
  `GRADE_10`), `juniorHighWorkflow`, `published`, and the single
  `teacherId`; modules, terms, enrollments all hang off it.
  `src/lib/lms/grade-level.ts` hardcodes the four enum values and labels;
  ~15 query sites read `subject.gradeLevel`.
- Subject access is enrollment-gated (`Enrollment` `@@unique([studentId,
  subjectId])`, APPROVED required — ACC-04). The catalogue action
  `enrollInSubject` creates PENDING rows for published subjects; approval
  runs through `reviewAccess` (subject `FOR NO KEY UPDATE`, actor re-read,
  guarded status transition, one `AuditEvent`).
- Administrator writes follow one audited pattern:
  `requireAdminActor` + row locks + `writeAuditEvent` in the same transaction
  (`src/lib/lms/admin-domain.ts`, ADR 0001 §5).
- Existing students have no section; "unassigned" is a normal state (SEC-07).
  Their enrollments are **legacy individual enrollments**, grandfathered (§5).

## 3. Approaches considered (academic structure)

| Approach | Sketch | Disposition |
| --- | --- | --- |
| Keep `Subject` as-is; one row per section offering by copying | Same-title rows per section/teacher; grade stays a hard-coded enum. | Rejected: no reusable definition/template identity; duplicate detection and grade configuration impossible cleanly. |
| **M1 (recommended): `Subject` row = offering; add `SubjectDefinition` + `GradeLevel` + template** | Definitions hold reusable catalog identity (title, grade). Offerings (existing rows, ids/FKs downstream unchanged) reference a definition, carry their own teacher/curriculum/terms/enrollments, and join one section via `SectionSubject`. Templates snapshot-provision offerings at section creation. | Recommended (OD-GRD-2a): minimal structural change — downstream FKs (`Module.subjectId`, `SubjectTerm.subjectId`, `Enrollment.subjectId`) keep pointing at offering rows; curriculum per offering is independent (teachers in different sections never share editable content — desired isolation). |
| M2: Full split | New `SubjectOffering` table; repoint Module/SubjectTerm/Enrollment FKs to it; `Subject` becomes the definition. | Cleaner naming, but a wide FK migration + query refactor for no functional gain over M1 in v1 (ids in URLs/audit snapshots churn). Deferred unless owner prefers rename purity (OD-GRD-2c). |
| Shared curriculum on the definition | Offerings of one definition share modules/assessments/terms. | Rejected for v1: two teachers would co-edit one curriculum, and shared assessment rows would mix sections' submissions/grading queues. Copy-curriculum is a possible follow-up, not v1. |

Enrollment coupling (from Phase 1) is unchanged in substance: approach C′ in
the Phase 1 revision of this spec — *request + approval* creates enrollments;
subject assignment alone creates nothing except the SEC-11 backfill.

## 4. Functional requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| **SEC-18** | **Configurable grade levels (new).** `GradeLevel` rows (`code` immutable unique e.g. `GRADE_7`, `name` e.g. "Grade 7", `sortOrder`, `archivedAt?`) are administrator-managed (create/edit name+order/archive; audited `GRADE_LEVEL_CREATED/UPDATED/ARCHIVED`). Seeded at migration with the four current enum values. Only non-archived grade levels appear in pickers, student section browsing, and template management. Archive is refused while any non-archived section or subject definition references the grade. Sections/subjects organize and filter by grade (sortOrder, then name) and by academic year. | Admin adds "Grade 11", creates Grade-11 sections/definitions/templates with no code change; archived grade disappears from pickers but historical rows still render its name. |
| **SEC-19** | **Grade-level subject templates + provisioning (new).** `GradeSubjectTemplate` rows (grade, definition, history via `endedAt`) mark a grade's **default subjects**. Creating a section (SEC-01) **atomically provisions** one offering per currently-templated definition of the section's grade: new `Subject` offering (`subjectDefinitionId`, title/description **snapshot** from the definition, `academicYear` = section's year, `teacherId = null`, `published = false`, three `SubjectTerm` rows seeded as today) + active `SectionSubject` row. Provisioning is audited in the section-create transaction (counts + definition ids in `SECTION_CREATED`; per-offering `SUBJECT_CREATED` with null target). **Template changes never modify existing sections** — no implicit sync; customization happens per section (SEC-11/20). Duplicate prevention: partial uniques in §7 (template pair; active section+definition; active offering). | Creating a Grade-10 section with a 6-subject template yields 6 draft, teacher-less offerings in its roster; editing the template afterwards leaves the section untouched; double-provisioning the same definition is impossible. |
| **SEC-20** | **Definitions vs offerings; teacher assignment (new).** `SubjectDefinition` = reusable catalog identity (title, description, grade). **Offerings** are the existing `Subject` rows: each references exactly one definition, has its own teacher, curriculum, terms, assessments, and enrollments, and is actively assigned to at most one section (`SectionSubject`). A definition may have many offerings across sections/years/grades-**matching** sections, with **different teachers per offering**. Administrators manage definitions (create/edit title/description/grade; grade change rules in SEC-09) and offerings (create from a definition, assign/reassign teacher — including first assignment from null — publish/unpublish). Publishing requires a non-null **effective** teacher (existing `requireEffectiveTeacher` rule extended to null). Teacher reads/writes resolve only through `offering.teacherId` (ACC-05 unchanged in substance): a teacher manages only assigned offerings' students, materials, assessments, and grades, in every section. | Two sections defined from "Mathematics 10" have independent offerings and teachers; teacher A cannot open, grade, or finalize teacher B's offering by any id; an unpublished/teacher-less offering enrolls nobody. |
| **SEC-01** | **Section = grouping for one academic year and a configured grade level.** Fields: `name`, `gradeLevelId → GradeLevel`, `academicYear`, `archivedAt?`, timestamps, `createdById`. Administrator-only creation (which also provisions per SEC-19), audited (`SECTION_CREATED`). | Duplicate active name in same grade+year refused (SEC-09). |
| **SEC-02** | **Edit and archive, never delete.** Rename anytime; correct grade/year only while the section has no memberships **and no active section-subject assignments** (identity for provisioning history). Archive sets `archivedAt`; archived sections leave pickers; memberships, assignments, requests, offerings, and audit remain. No delete path. | Historical rows still render; nothing is deleted. |
| **SEC-03** | **Assignment is membership history.** `StudentSectionMembership`: student, section, `sourceRequestId` (granting request), `assignedById`, `assignedAt`, `endedAt?`. At most **one active** per student. Created **only** by approved section request (SEC-13). A student's current grade is *derived* from the active membership's section grade — no `User.gradeLevel` column (OD-SEC-5 revised, §13). | Second active membership refused by app and DB. |
| **SEC-04** | **Transfer = approved request for the new section (SEC-13/14).** Approval ends the current membership and starts the new one atomically, revoking solely-previous-section access (subject **offerings**), preserving offerings shared by both sections. | Exactly one active membership after concurrent transfers; shared-offering access continuous. |
| **SEC-05** | **Unassign** ends the active membership (`STUDENT_SECTION_UNASSIGNED`) and revokes solely-section enrollments (SEC-14/15); legacy enrollments unaffected. | Section-granted offerings inaccessible afterwards; legacy ones remain; records unchanged. |
| **SEC-06** | **Membership alone never grants academic access (revised).** Reads/writes require APPROVED `Enrollment` (ACC-04 gates unchanged). Approval of a section request creates those rows (SEC-13). | PENDING member still cannot open any offering. |
| **SEC-07** | **Unassigned is valid and visible.** No backfill invents memberships (migration adds tables/columns only, §7). Lists offer "Unassigned" filter. | Pre-migration students verify as unassigned with legacy access intact. |
| **SEC-08** | **Views.** Admin: `/admin/sections` (sections grouped by academic year, then grade `sortOrder`; rosters; offerings per section; grade-level + template management panels), `/admin/subjects` evolved (definitions catalog + offerings grouped by definition/section/year/teacher), section-request queue in `/admin/reviews`. Student: `/student/sections` (sections grouped by year/grade with their **published** offerings' titles+teachers, own state, request/re-request). Teacher Students read-only section column. | Route gates as today; students see no unpublished offerings; teachers see no other teacher's offerings as manageable. |
| **SEC-09** | **Validation.** Grade level must exist and be non-archived. Name ≤60 trimmed; `academicYear` `YYYY-YYYY`. Definition grade must be non-archived for new assignments. **Grade coherence:** an offering's definition grade must equal the section's grade for assignment/provisioning (SEC-11/19/20) — enforced in app under subject locks; DB backstop is the active-pair uniques. Offering assignment requires **published** (SEC-11). Template eligibility requires definition grade = template grade. Definition grade edits allowed only while it has no offerings (identity). Grade archive refused while referenced by non-archived sections/definitions (SEC-18). Target student stored role `student`. Archiving sections etc. as before (OD-SEC-4). | Each bad input refused specifically, zero writes. |
| **SEC-10** | **Audit.** All admin writes above audit in-tx (SEC-20/18 values: `GRADE_LEVEL_CREATED/UPDATED/ARCHIVED`, `SUBJECT_DEFINITION_CREATED/UPDATED`, `GRADE_TEMPLATE_UPDATED` (one per template save, payload lists added/removed definition ids), offering teacher assignment reuses `SUBJECT_TEACHER_REASSIGNED` with `before.teacherId` possibly null — display renders "assigned" vs "reassigned"). Phase 1 values retained: `SECTION_CREATED/UPDATED/ARCHIVED`, `SECTION_SUBJECT_ASSIGNED/REMOVED`, `SECTION_ENROLLMENT_APPROVED/REJECTED/REVERSED`, `STUDENT_SECTION_UNASSIGNED`, `ENROLLMENT_REVOKED`, plus per-offering `ENROLLMENT_APPROVED` on grants. Student request creation: no audit (house pattern). | History survives renames/archival via snapshots; failed provisioning rolls back section + offerings + audits together. |
| **SEC-11** | **Section offerings: assign/remove/customize (revised).** `SectionSubject` assigns an **offering** to a section. Manual assignment requires: offering's definition grade = section grade, offering **published**, offering has no other active section, and section has no other active offering of the same definition. New offerings may be created directly for a section (definition + teacher chosen; starts draft). Assignment **backfills** current active members (SEC-13 rules, attributed to each member's `sourceRequestId`, SEC-17 reporting). Removal ends the join row (`SECTION_SUBJECT_REMOVED`): the offering row, its curriculum, and existing enrollments persist (access preserved until lifecycle events, SEC-14); the offering becomes unsectioned and may be assigned elsewhere later. | Duplicates (same offering twice, or two offerings of one definition in one section) refused in app and DB; removal never destroys records. |
| **SEC-12** | **Student section request (R1a/R2a).** Effective-student (not impersonated) requests one non-archived section at a time: already-active member → idempotent no-op; existing PENDING request → refused; REJECTED for same section → guarded flip to PENDING (refresh `requestedAt`); else new PENDING row. Individual subject-request action retired; catalogue read-only. | One PENDING front per student (partial unique backstop). |
| **SEC-13** | **Atomic approval with automatic offering enrollment (R4a).** One tx: request APPROVED; end prior membership (SEC-14); create membership; for each **actively assigned, still-published offering** of the section (subject-id order) apply the Phase 1 row-rules table (create/flip PENDING/revive REVOKED/skip APPROVED/reattribute shared/preserve REJECTED/skip unpublished), with SEC-17 preview + named-skip reporting. Teacher-less or draft offerings are unpublished by construction until assigned+published, hence skipped+reported. | All-or-nothing across request+membership+enrollments+audits. |
| **SEC-14** | **Transfer/unassign/reversal lifecycle (revised R6/R7).** Membership end ⇒ APPROVED `SECTION_APPROVAL` enrollments attributed to its `sourceRequestId` → **REVOKED**, except transfer-shared offerings (actively assigned to **both** sections at transfer) keep APPROVED and reattribute to the new request. Legacy rows never touched; rows never deleted. Clarification (2026-12-21, M1): an offering belongs to at most one section, so a subject shared by both sections continues via the **new section's offering of the same definition** (granted per SEC-13) while the old offering's enrollment is revoked; grades/submissions are **never merged** across distinct offerings. | A→B transfer: A-only offerings close, A∩B stay open, B-only open per SEC-13. |
| **SEC-15** | **Provenance + REVOKED (revised R6).** `Enrollment.source` (`SECTION_APPROVAL` \| `LEGACY_INDIVIDUAL`, default legacy backfills existing rows) + `sectionRequestId`. `ReviewStatus.REVOKED` = lifecycle withdrawal, distinct from `REJECTED` (admin denial). Gates remain APPROVED-only. | Queue/history distinguish REVOKED; provenance immutable by students. |
| **SEC-16** | **Atomic reversal (revised R6).** Reverse an APPROVED request **while its membership is still active** (confirmation + reason): request→REVOKED, membership ended, attributed APPROVED→REVOKED, audited. Superseded approvals: refused with guidance. REVOKED request = terminal history; rejoin via new request. | No partial access remains from reversed grant. |
| **SEC-17** | **Skipped/rejected reporting.** Approval/backfill/transfer returns structured outcomes; dialogs preview per-offering results for the student; notices name skipped titles (use definition title snapshot + offering teacher when present). Counts in audit payloads. | Admins never infer skips from rosters. |
| **SEC-21** | **Enroll-on-publish (clarified 2026-12-21).** When an offering actively assigned to a section transitions `published: false → true` (the only enrollment-relevant publish; unpublish/republish is idempotent through the same row rules), the publish transaction also enrolls every **active member** of that section under the SEC-13 row rules (create / flip legacy PENDING / revive REVOKED, attributed to the member's `sourceRequestId`; REJECTED preserved+reported; already-APPROVED no-op), with per-enrollment `ENROLLMENT_APPROVED` audits and counts in the `SUBJECT_PUBLISHED` audit payload. Unsectioned offerings have no members to enroll. Lock order for the sync follows §10 (students before the offering row) with serialization retry. | Publishing a provisioned offering enrolls exactly its section's current members atomically with the publish; a failed sync rolls back the publish too. |

**SEC-13 per-offering row rules** — unchanged from Phase 1 (create / flip PENDING
/ revive REVOKED / skip APPROVED-legacy / reattribute shared / preserve
REJECTED / skip unpublished), now read over the section's assigned **offerings**.

## 5. Business rules

- **Preservation invariant:** lifecycle events never delete enrollments or
  change statuses except SEC-13 grants/flips/revivals, SEC-11 backfill,
  SEC-14 sole-section revocations, SEC-16 reversal, and explicit per-subject
  queue decisions. Submissions, grades/feedback, progress, attachments are
  keyed to assessment/student/enrollment/offering rows that lifecycle events
  never rewrite (GRD-04/05 unchanged).
- **Access = APPROVED enrollment in an offering, from any source.** Section
  offerings are the guaranteed granted set, not an exclusive roster; legacy
  and unsectioned-offering enrollments keep granting access.
- **Offering isolation:** curriculum, terms, assessments, exam start locks,
  finalization rosters, grading queues, and performance counters are all
  **per offering**. The same definition in two sections is two independent
  courses with possibly two teachers — by design (§3).
- **Template snapshot:** templates describe *future* sections only. Existing
  sections change only by explicit per-section actions (SEC-11/20).
- Grade coherence lives at definition↔section. A student's grade is derived
  from the active membership's section (SEC-03) for display/filtering; no
  student grade column is introduced.
- One active section per student school-wide across years/grades; changing
  grade level = transfer (SEC-04). Billing/year rollover remains operational.

## 6. Role-based permissions

| Action | Admin | Teacher (approved) | Student | System |
| --- | --- | --- | --- | --- |
| Manage grade levels (create/edit/archive) ★ | ✔ audited | ✘ | ✘ | archive-reference guard |
| Manage subject definitions ★ | ✔ audited | ✘ | ✘ (read titles via catalogue/sections) | grade guards |
| Manage grade templates ★ (future sections only) | ✔ audited | ✘ | ✘ | pair unique |
| Create/archive section (provisions offerings) ★ | ✔ audited | ✘ | ✘ | template snapshot in-tx |
| Assign/remove offerings ↔ section; create offering for section ★ | ✔ audited (backfill) | ✘ | ✘ | published/grade/dupe guards |
| Assign teacher to offering; publish/unpublish offering | ✔ audited | ✘ (publish is admin today) | ✘ | publish requires effective teacher |
| Author/grade/finalize **own assigned offerings only** | R oversight | ✔ own offerings | ✘ | ACC-05 gates on offering.teacherId |
| Request section enrollment | — | — | ✔ own | one-PENDING unique |
| Approve/reject/reverse section request (auto-enroll/revoke) | ✔ audited | ✘ | ✘ | atomic tx (§10) |
| Unassign student | ✔ audited | ✘ | ✘ | sole-section → REVOKED |
| Individual subject request | — | — | ✘ retired | refuses |
| Decide legacy individual enrollment rows | ✔ audited | ✘ | ✘ | unchanged queue |

Full matrix: [`2026-12-20-role-and-permission-matrix.md`](2026-12-20-role-and-permission-matrix.md).

## 7. Data-model requirements

Existing tables keep their ids and downstream FKs. Additions/changes:

- `GradeLevel { id, code @unique, name, sortOrder, archivedAt?, createdAt, updatedAt }`; index `(archivedAt, sortOrder)`. Seeded `GRADE_7…GRADE_10` at migration.
- `SubjectDefinition { id, title, description?, gradeLevelId → GradeLevel (Restrict), createdById? → User (SetNull), createdAt, updatedAt }`; index `gradeLevelId`.
- `GradeSubjectTemplate { id, gradeLevelId → GradeLevel (Cascade), subjectDefinitionId → SubjectDefinition (Cascade), assignedById?, assignedAt, endedAt? }`; partial unique `(gradeLevelId, subjectDefinitionId) WHERE endedAt IS NULL`.
- `Subject` **(offering)** gains: `subjectDefinitionId → SubjectDefinition (Restrict, NOT NULL after backfill)`, `academicYear String?` (snapshot; null for legacy), `teacherId` becomes **nullable** (`→ User? (Cascade→SetNull?)` — see note), title/description retained as offering snapshots. `Subject.gradeLevel` enum column **dropped** (grade via definition join). Indexes: `subjectDefinitionId`, `(published, subjectDefinitionId)`.
  - *Nullable teacher FK:* existing `onDelete: Cascade` from teacher would cascade-delete offerings if a teacher user were deleted; guarded delete already blocks teachers owning subjects. With nullable `teacherId`, use `onDelete: Restrict` (provisioned offerings with null teacher have no owner to delete; assigned offerings block via guarded delete first). Decide at migration review (OD-GRD-4 note).
- `Section { …, gradeLevelId → GradeLevel (Restrict), … }` (no enum column).
- `StudentSectionMembership { …, sourceRequestId → SectionEnrollmentRequest (Restrict), … }` as Phase 1.
- `SectionSubject { id, sectionId (Restrict), subjectId → Subject/offering (Restrict), subjectDefinitionId → SubjectDefinition (Restrict, denormalized at assign for the DB unique), assignedById?, assignedAt, endedAt? }`; partial uniques: `(sectionId, subjectId)`, `(sectionId, subjectDefinitionId)`, `(subjectId)` — all `WHERE endedAt IS NULL`.
- `SectionEnrollmentRequest` as Phase 1.
- `Enrollment` provenance + `ReviewStatus.REVOKED` as Phase 1 (SEC-15).
- Enums: `AuditAction` gains SEC-10/18/19/20 values; `GradeLevel` **enum type dropped** after the column drop (audit JSON history unaffected). `User`/`Subject` relations only otherwise.

ERD (proposed):

```mermaid
erDiagram
  GradeLevel ||--o{ SubjectDefinition : "has catalog subjects"
  GradeLevel ||--o{ Section : "groups sections"
  GradeLevel ||--o{ GradeSubjectTemplate : "defaults"
  SubjectDefinition ||--o{ GradeSubjectTemplate : "default for grade"
  SubjectDefinition ||--o{ Subject : "offerings of"
  Section ||--o{ SectionSubject : "offers"
  Subject ||--o{ SectionSubject : "assigned via"
  Section ||--o{ StudentSectionMembership : "members"
  Section ||--o{ SectionEnrollmentRequest : "requests"
  User ||--o{ StudentSectionMembership : "student"
  User ||--o{ Subject : "teacher of offering (nullable)"
  SectionEnrollmentRequest ||--o{ StudentSectionMembership : "grants via sourceRequestId"
  SectionEnrollmentRequest ||--o{ Enrollment : "provenance sectionRequestId"
  User ||--o{ Enrollment : "student"
  Subject ||--o{ Enrollment : "offering enrolled"
  Subject ||--o{ SubjectTerm : "terms (offering)"
  Subject ||--o{ Module : "curriculum (offering)"
```

## 8. User workflows

**Administrator — structure setup:** (1) Grades panel: confirm/add/reorder
grade levels. (2) Subjects: create definitions per grade (title/description).
(3) Templates: per grade, check which definitions are defaults for new
sections (existing sections unaffected — copy says so). (4) Sections: create
section (name/year/grade) → offerings auto-provisioned draft + teacher-less →
roster shows placeholders. (5) Assign a teacher per offering; publish offerings
(publish blocked until teacher assigned). (6) Customize: add offering
(definition+teacher) or assign an existing unsectioned published offering;
remove assignment (records/access preserved). (7) Reviews: approve student
requests with SEC-17 previews/notices.

**Student:** Sections page groups available sections by academic year, then
grade order; each card lists published offerings (definition title + teacher
name). Request → PENDING chip → on approval, offerings appear in My Learning;
on rejection, re-request; on transfer approval, old-only offerings close
(REVOKED — shown as no longer enrolled, never as "rejected"), shared stay open.

**Teacher:** Teaching surfaces unchanged in shape, now explicitly per
**offering**: subjects list shows definition title + section/year when
section-assigned; only own offerings manageable; Teacher Students scopes to
own offerings' students (deduped across offerings they own).

## 9. Validation and edge cases

- Provisioning with an empty template → section with zero offerings (allowed;
  admin adds manually). Template edited mid-creation: creation tx reads the
  template under the grade-row lock ordering in §10 so the snapshot is one
  consistent set.
- Template save that would orphan nothing: templates have no retroactive
  effect, so no member-impact guard is needed; the save is audited with
  added/removed definition ids.
- Assign offering whose definition grade ≠ section grade → refused (also
  impossible via provisioner). Two offerings of one definition in one section
  → refused (app message + DB partial unique).
- Publish teacher-less offering → refused ("assign a teacher first").
  Teacher banned/rejected after assignment: publish revalidation (existing)
  refuses; already-published offering keeps enrollments; authoring gates
  handle teacher effectiveness as today.
- Definition renamed after provisioning: offerings keep snapshot titles
  (documented tradeoff); section cards show offering titles, catalogue groups
  by offering snapshot title. Definition grade edit with offerings → refused.
- Grade archived while sections reference it → refused until sections
  archived/transferred. Students in archived-grade sections keep memberships;
  grade name still renders from the archived row.
- Finalization/approval races, guarded-delete cascades, rollover visibility:
  as Phase 1 (§§9–10 of the prior revision, retained).

## 10. Security and concurrency considerations

- Section/offering/template/grade writes: `section-domain.ts` (new) following
  `admin-domain.ts`/`access-review.ts` — admin-guard advisory → primary row
  locks (`User FOR UPDATE` for student decisions; `GradeLevel`/`Section`/
  `Subject` rows `FOR SHARE`/`FOR UPDATE` in id order) → actor re-read →
  guarded transitions → audits, one ReadCommitted tx. Provisioning locks the
  grade row then creates offerings/joins in definition-id order.
- Approval/backfill/transfer locking as Phase 1 (subjects = offerings
  `FOR NO KEY UPDATE` by id), preserving finalization ordering. Teacher
  assignment to an offering locks the offering `FOR UPDATE` (as
  `reassignSubjectTeacher` today). Null-teacher offerings: no teacher passes
  `requireSubjectTeacher`; admin oversight reads unchanged.
- **Enroll-on-publish (SEC-21)** keeps the same global order inside
  `setSubjectPublished`: discover the offering's active section + memberships,
  lock member students `FOR UPDATE` in id order, section `FOR SHARE`, then the
  offering `FOR UPDATE` (transition + teacher revalidation), then grants —
  wrapped in the house serialization-retry (fresh tx, fresh checks) so a
  deadlock with a concurrent approval retries instead of failing the publish.
- Provenance/template/grade fields are never student-writable. Student
  section cards expose only published offerings' definition titles + teacher
  names (already-visible data class). ACC-01/05 gates unchanged in substance.

## 11. Acceptance criteria (summary)

1. Multi-grade: admin configures grades/definitions/templates; section
   creation provisions exactly the template snapshot as draft offerings;
   template edits never alter existing sections; duplicates refused (app+DB).
2. Offerings: same definition in two sections with different teachers works;
   each teacher manages only own offerings (direct-call refusals); publish
   blocked without effective teacher.
3. Enrollment lifecycle (Phase 1 SEC-12…17) preserved over offerings:
   atomic approval, provenance, REVOKED transfers/reversal, shared
   preservation, named skips, records byte-identical under lifecycle events.
4. Compatibility: all pre-existing ids/rows preserved; legacy offerings and
   enrollments function unchanged; demo + suites green on disposable DB.
5. Organization: sections/offerings/memberships list/filter by grade
   (sortOrder) and academic year in admin and student surfaces.

## 12. Dependencies and cross-references

Consolidated plan [`2026-12-21-student-sections-and-teacher-students-plan.md`](2026-12-21-student-sections-and-teacher-students-plan.md) ·
ADR 0001 (2026-12-21 amendment) · [`academic-workflows.md`](academic-workflows.md) §7A ·
[`2026-12-20-database-schema-and-migration-plan.md`](2026-12-20-database-schema-and-migration-plan.md) ·
[`2026-12-20-role-and-permission-matrix.md`](2026-12-20-role-and-permission-matrix.md) ·
[`2026-12-20-teacher-students.md`](2026-12-20-teacher-students.md).

## 13. Open decisions requiring owner approval

| ID | Decision | Recommendation |
| --- | --- | --- |
| **OD-GRD-1** | Grade storage | **Approved (a) 2026-12-21:** `GradeLevel` table + FKs. |
| **OD-GRD-2** | Offering model | **Approved (a) 2026-12-21:** M1 — `Subject`=offering + definition FK + `SectionSubject` join (denorm definition id). |
| **OD-GRD-3** | Template sync | **Approved (a) 2026-12-21:** snapshot-only in v1; customize per section manually. |
| **OD-GRD-4** | Provisioned teacher | **Approved (a) 2026-12-21:** nullable `teacherId`; assign-then-publish; FK `Restrict`. |
| **OD-GRD-5** | OD-SEC-1/5 disposition | **Approved 2026-12-21:** OD-SEC-1 superseded (all configured grades); OD-SEC-5 revised (student grade derived from active section). |
| **OD-GRD-6** | Definition backfill grouping | **Approved (a) 2026-12-21:** one definition per existing subject. |
| **OD-SEC-3** | Section ↔ enrollment | **Superseded (owner, 2026-12-21)** — request+approval auto-enroll (Phase 1, retained). |
| **R1–R5, R6/R7** | Phase 1 enrollment decisions | Approved/revised as recorded in Phase 1 §13 — **unchanged by this revision** (now over offerings). |
| **OD-SEC-2/4/6** | Membership model / archive / year string | (a) history join / refuse-until-emptied / `YYYY-YYYY` string — unchanged |
