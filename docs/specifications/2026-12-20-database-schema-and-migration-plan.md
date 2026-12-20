# Database schema and migration plan — adviser revisions (PROPOSED)

- **Status:** Proposed — no migration exists, none is applied by this
  document. Production data is not modified during planning. Execution
  follows the database-safety rules in `AGENTS.md` and
  [`database-inventory.md`](../deployment/database-inventory.md): identify
  the database by schema profile, verified backup with recorded SHA-256,
  full SQL inspection, rollback path, owner approval at each gate.
- **Covers:** module redistribution (1–18 across terms), sections +
  memberships, audit enum additions. Companion specs:
  [`module distribution`](2026-12-20-module-distribution-and-exam-eligibility.md),
  [`section management`](2026-12-20-section-management.md),
  [`teacher students`](2026-12-20-teacher-students.md).

## 1. Purpose and scope

Land the adviser structure without destroying or rewriting academic
history: existing module/lesson/slot identities, lesson progress,
submissions, scores, attachments, audit events, and finalized snapshots
survive. The plan explicitly separates **demo records** (thesis
demonstration dataset) from **other production records** — they take
different paths (§4).

## 2. Schema changes (proposed)

### 2.1 `Module` — no new columns (core path)

`@@unique([subjectId, term, position])` already expresses the new scheme.
Only the trigger changes: replace `check_module_position()` (migration
`20261208020000_grade10_workflow`) with a term-aware check fired on
`INSERT` and `UPDATE OF position, term`:

```sql
CREATE OR REPLACE FUNCTION check_module_position() RETURNS trigger AS $$
BEGIN
  IF NOT ((NEW.term = 'PRELIM'  AND NEW.position BETWEEN 1 AND 6) OR
          (NEW.term = 'MIDTERM' AND NEW.position BETWEEN 7 AND 12) OR
          (NEW.term = 'FINALS'  AND NEW.position BETWEEN 13 AND 18)) THEN
    RAISE check_violation USING MESSAGE =
      'Module positions must match their term (Preliminary 1-6, Midterm 7-12, Finals 13-18)';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
DROP TRIGGER module_position_bounds ON "Module";
CREATE TRIGGER module_position_bounds BEFORE INSERT OR UPDATE OF position, term
  ON "Module" FOR EACH ROW EXECUTE FUNCTION check_module_position();
```

Legacy outliers (rows already outside the ranges, e.g. the preserved
position-19 fixture) are **not** rewritten by the trigger migration:
title-only updates still pass because the trigger fires only on
`position`/`term` changes; any renumber/re-term must satisfy the new ranges
(module spec MOD-02). Optional `archivedAt` on `Module` is needed **only**
under OD-MOD-1 option (b); it is excluded from the recommended path.

### 2.2 New tables

```prisma
model Section {
  id           String    @id @default(cuid())
  name         String
  gradeLevel   GradeLevel @default(GRADE_10)
  academicYear String            // validated YYYY-YYYY, second = first+1
  archivedAt   DateTime?
  createdById  String?
  createdAt    DateTime  @default(now())
  updatedAt    DateTime  @updatedAt
  memberships  StudentSectionMembership[]
  createdBy    User?     @relation("SectionCreator", fields: [createdById], references: [id], onDelete: SetNull)
  @@index([gradeLevel, academicYear])
  @@index([archivedAt])
}

model StudentSectionMembership {
  id          String    @id @default(cuid())
  studentId   String
  sectionId   String
  assignedById String?
  assignedAt  DateTime  @default(now())
  endedAt     DateTime?
  student     User      @relation(fields: [studentId], references: [id], onDelete: Cascade)
  section     Section   @relation(fields: [sectionId], references: [id], onDelete: Restrict)
  assignedBy  User?     @relation("MembershipAssigner", fields: [assignedById], references: [id], onDelete: SetNull)
  @@index([studentId])
  @@index([sectionId])
  @@index([endedAt])
}
```

Partial unique indexes (raw SQL in the migration; Prisma cannot express
them — noted in a schema comment, the house pattern for DB-only guarantees):

```sql
CREATE UNIQUE INDEX "Section_active_name_key"
  ON "Section" ("gradeLevel", "academicYear", lower("name")) WHERE "archivedAt" IS NULL;
CREATE UNIQUE INDEX "Membership_one_active_per_student"
  ON "StudentSectionMembership" ("studentId") WHERE "endedAt" IS NULL;
```

### 2.3 `AuditAction` enum additions (non-destructive)

`SECTION_CREATED`, `SECTION_UPDATED`, `SECTION_ARCHIVED`,
`STUDENT_SECTION_ASSIGNED`, `STUDENT_SECTION_TRANSFERRED`,
`STUDENT_SECTION_UNASSIGNED`. PostgreSQL `ALTER TYPE … ADD VALUE` inside a
transaction block has textbook restrictions (new values cannot be *used*
in the same transaction in older versions); PG18 allows the add in a
transaction but not its use in that same transaction — the migration file
therefore adds values with no statements consuming them (app code consumes
them only after deploy). The migration SQL must be inspected with this in
mind at review time.

### 2.4 Explicitly unchanged

`User` (relation only), `Enrollment`, `Lesson`, `LessonProgress`,
`SubjectTerm`, `Assessment`, `Submission`, `TermGrade`, `CurriculumSlot`,
`Attachment`, `AuditEvent`, `AccessDecision`: no column changes. Weights,
deadlines, exam windows, and timestamps are never rewritten by the schema
migration.

## 3. Module data redistribution — the hard part

### 3.1 The collision problem (why this is not a simple `UPDATE`)

A subject built under the current scheme can hold position *p* in all
three terms. The new scheme wants position *p* in exactly one term, so a
blunt re-term violates `@@unique([subjectId, term, position])`. Example
(the demo dataset): Mathematics 10 holds PRELIM/MIDTERM/FINALS × 1–18 =
54 modules. Sparse subjects (non-demo production recorded 3 modules total
across 3 subjects on 2026-12-18) have no duplicates and can move in place.

### 3.2 Subject classification (inventory step M0, read-only)

Before any write, an inventory report classifies every subject:

| Category | Test (all counts from the identified production DB, by schema profile) | Path |
| --- | --- | --- |
| **A — Sparse, movable** | No position duplicates across terms; no affected term has `examStartedAt` set, a TERM-exam submission, or `finalizedAt`; subject is not demo-owned | In-place re-term (§3.3) |
| **B — Demo-owned full** | Subject's teacher is the demo teacher (`@thesis-demo.sbhslms.online` account) | Rebuild from revised seed (§4); never migrated in place |
| **C — Frozen** | Any term finalized, `examStartedAt` set, or TERM-exam submission exists (non-demo) | Grandfather: untouched, reported; needs OD-MOD-2 exception to move |
| **D — Colliding non-demo** | Position duplicates across terms (non-demo) | Halt for owner decision OD-MOD-1 (b) vs (c); recommended (c) grandfather |

Demo identification is by the demo email suffix / demo teacher account
(the seed's own marker), never by subject title alone (titles can duplicate
across owners — see the demo runbook's preservation rule).

### 3.3 In-place move for Category A (data script, owner-gated)

Recommended shape (mirrors the thesis-demo seed's safety model): a
one-off operations script with dry-run default, `--execute` to write,
production confirmation env for production-class targets, refusing in-repo
credential paths analogously, printing only counts. The Prisma schema
migration (§2) and this script ship/deploy together; the script runs
immediately after deploy, before the new structure is announced. New code
against un-moved legacy data fails safe (terms show incomplete, never
wrong grades) during that window.

Per eligible subject, in one transaction (`withWritableTerm`-equivalent
locking on each affected `SubjectTerm`, plus readiness invalidation):

1. Ensure the three `SubjectTerm` rows exist (schema defaults; never
   invented weights) — `ON CONFLICT DO NOTHING`.
2. For every module whose `term ≠ targetTerm(position)`:
   `UPDATE "Module" SET term = target` (target = PRELIM 1–6 / MIDTERM 7–12 /
   FINALS 13–18). Category A guarantees no unique collision.
3. Move the module's non-exam assessments with it:
   `UPDATE "Assessment" SET "subjectTermId" = <target term id>
    WHERE "moduleId" = <module id>` (TERM-scope exams have no module and
   stay with their term). Lesson/quiz/activity/assignment identities,
   deadlines, and slots (`CurriculumSlot` keyed by `moduleId`) do not change.
4. Preserve student history untouched: `LessonProgress` (enrollment+lesson),
   `Submission` (assessment+student, scores, feedback), `Attachment`
   (lesson/assessment) rows are not updated at all.
5. Clear readiness on **every** affected source and target term:
   `curriculumReadyAt = NULL, curriculumRevision += 1` (CUR-06 semantics —
   the curriculum demonstrably changed).
6. Guard (asserted in-script and in the transaction): refuse the subject
   if any affected term became started/finalized since inventory
   (`examStartedAt` / any TERM submission / `finalizedAt` checks,
   `assertNotStarted` equivalent), and refuse on any unexpected count.

Effects to communicate (OD-MOD-3): completion denominators and exam
eligibility recompute over the new six-module terms; a student can become
eligible or ineligible. No grade snapshot can exist for Category A
(finalized terms are Category C), so no frozen grade is invalidated.

### 3.4 Phase 0 inventory result (verified 2026-12-20, read-only)

Identity reconfirmed by schema profile before any backup: PG 17.2,
`ppg`+`public`, 23 public tables, 9 enums/48 labels, 14/14 migrations
finished, User 12 / Subject 6 (the intended Dec-18 production fingerprint).

| Subject | Class | Evidence | Expected data change at implementation |
| --- | --- | --- | --- |
| Mathematics 10 | **B** | Demo-teacher-owned; 54 modules (collisions ×3); PRELIM `examStartedAt` 2026-12-16T09:09:18Z, 2 exam submissions; 171 progress / 170 submissions | Rebuild from revised seed (Phase 4) |
| Science 10 | **B** | Demo-teacher-owned; 54 modules; 52 progress / 51 submissions; not started | Rebuild from revised seed |
| English 10 | **B\*** | Demo-seed-created 2026-12-18T09:10:37Z, 5 demo-admin `ENROLLMENT_APPROVED`, seed readiness instant — but `SUBJECT_TEACHER_REASSIGNED` ×1 to the non-demo teacher 2026-12-18T19:33:24Z; 54 colliding modules, 0 progress/submissions | **OD-M0-1 decision required before Phase 4** (see §3.2) |
| Math | **A** | PRELIM positions 1–2 (already in new ranges); 1 MODULE QUIZ, 1 SUBMITTED submission, 1 UNSCANNED lesson attachment; JH-designated, not ready/started/finalized | **None** — verification only |
| Filipino | **A** | PRELIM position 1; 1 TERM exam, 0 submissions | **None** |
| Science | **A** | 0 modules/assessments; enrollments 1 APPROVED (non-demo) + 1 PENDING (demo student) | **None** |

- **C: none** (0 finalized terms, 0 `TermGrade` rows). **D: none** — unless
  English 10 is reclassified non-demo by OD-M0-1, in which case it is
  colliding and Phase 4 halts for that subject.
- Modules outside the new ranges: **108**, all in the three 54-module
  demo-created subjects. Category A therefore needs **no module moves**,
  no readiness clears (already null), and no eligibility re-denomination
  for non-demo students (OD-MOD-3 moot in practice).
- Demo boundary: 7 demo users; 3 demo-created subjects; **16** demo-student
  enrollments (15 APPROVED + 1 PENDING in non-demo `Science`, which must
  survive a demo rebuild). Non-demo preservation baseline: users 5,
  subjects 4, approved enrollments 3, submissions 1, progress 0,
  attachments 1.
- **Students requiring section assignment:** 6 (5 demo + 1 non-demo), all
  holding an APPROVED GRADE_10 enrollment; counts only recorded.
- **Backup:** `../sbhs-backups/2026-12-20-phase0-m0/production-2026-12-20-phase0-m0.dump`
  (162,489 bytes, SHA-256 `5D539440…021C`; `pg_restore --list` clean).
  Isolated restore rehearsal passed on all key counts + module hash via
  PGlite (stock PG18 cluster creation is blocked by Device Guard on this
  host — `initdb.exe` denied direct and via cmd spawn); full
  provider-extension restoration remains unverified (Dec-18 limitation)
  and must be rehearsed on a compatible target before Phase 4 (§6).

| ID | Decision | Options | Recommendation |
| --- | --- | --- | --- |
| **OD-M0-1** | English 10 boundary (demo-created, since reassigned to the non-demo teacher) | (a) Include by explicit subject id in demo rebuild scope (needs the current owner-teacher's subject to be removed/recreated — audited owner action); (b) reassign back to the demo teacher (audited `SUBJECT_TEACHER_REASSIGNED`), then treat as B; (c) grandfather as Category D legacy (colliding 54 modules stay; new authoring constrained by trigger) | **Decision recorded 2026-12-20: (b)** — reassign back to the demo teacher, then rebuild as B in Phase 4. Execution-time owner approval is still required at Phase 4; never delete it silently as "demo-owned" (it currently is not) |

### 3.5 What is *not* migrated

Categories B–D modules (and the position-19 legacy outlier class) keep
their rows exactly. Application reads must tolerate them: `configured`
simply reports false for legacy shapes; the curriculum panel filters to
the term's range and notes legacy rows (module spec AUTH-03).

## 4. Demo dataset revision (Category B)

Full plan: appendix to
[`thesis-demo-dataset.md`](../deployment/thesis-demo-dataset.md). Summary:
revise `scripts/seed-thesis-demo.ts` to 18 modules per subject total
(PRELIM 1–6, MIDTERM 7–12, FINALS 13–18; 36 required/term), remap
scenarios (S2 15/36 in PRELIM; S3/S4/S5 36/36; S5 Science =
PRELIM 1–6 + MIDTERM 7–9), add demo sections/assignments, adapt
`--verify-only` checks and counts, re-verify on a disposable cluster,
then — only with owner approval and a fresh backup — remove the three
demo subjects in the runbook's FK-safe order and re-seed. Demo accounts
and their audited approvals are preserved (seed upserts by email);
progress/submissions on demo subjects are recreated by the revised seed,
which is acceptable **only because these rows are demo records**.

## 5. Sections data migration

Additive only: new tables start empty. No student is auto-assigned
(SEC-07); production assignment is a later, owner-operated admin action.
The revised demo seed creates demo sections and assigns demo students
(demo appendix). If OD-SEC-3 option (b)/(c) were chosen, enrollment
creation would be a separate owner-approved script — not part of this
migration.

## 6. Backup, verification, rollback

Per `AGENTS.md` database safety and the `database-recovery` skill:

1. **Identify** the production database by schema profile (migrations
   finished, table/enum counts) — never by console name (the 2026-12-13
   P3005 lesson). Record the profile in the run log.
2. **Backup**: fresh custom-format dump outside the repo, SHA-256 recorded,
   `pg_restore --list` checked, restore rehearsal into a verified-empty
   disposable destination (provider-extension caveat recorded 2026-12-18).
3. **Disposable rehearsal**: full sequence (migrate deploy → data script
   dry-run/execute → seed verify → test suites) on a throwaway PG18 cluster.
4. **Migration SQL inspected in full**: additive tables/enum values, the
   trigger replacement, partial indexes; the data script's guards reviewed;
   no `DELETE`/`TRUNCATE`/status resets anywhere except the separately
   approved demo-subject removal in §4.
5. **Execute** in the gated order (deploy code+migration together →
   Category A script → demo rebuild), verifying counts at each step:
   module identities preserved for Category A (ids unchanged), progress/
   submission/attachment counts unchanged, snapshots byte-identical,
   `examStartedAt`/finalized rows untouched.
6. **Rollback**: there is no safe automatic down-migration for re-termed
   modules (reverse moves collide with the restored uniqueness meaning,
   and the new trigger would reject old-scheme authoring under old code).
   Rollback = stop, restore the pre-migration backup into a verified-empty
   distinct destination, wipe `Session`/`Verification` at cutover, and
   redeploy the prior code — the documented recovery path, each step
   owner-gated. Additive section tables are harmless under old code but do
   not make a code-only rollback safe (trigger coupling, §2.1).

## 7. Functional requirements (migration)

| ID | Requirement | Acceptance |
| --- | --- | --- |
| **MIG-01** | Inventory (M0) classifies every subject A/B/C/D with counts, read-only, before any write. | Report reviewed by owner; zero writes on dry-run. |
| **MIG-02** | Schema migration is additive except the trigger replacement; partial uniques created; enum values added unused-in-transaction. | `prisma migrate deploy` on disposable; `\d` inspection matches §2. |
| **MIG-03** | Category A move follows §3.3 guards; B/C/D untouched. | Post-move verification: ids/counts/snapshots preserved; readiness cleared exactly on affected terms. |
| **MIG-04** | Demo path follows §4 only with backup + approval; non-demo rows never deleted. | Verify-only passes; preservation check on non-demo ids/counts. |
| **MIG-05** | Sections tables land empty; no auto-assignment. | Counts = 0 post-migration (prod); demo assignments only via revised seed. |
| **MIG-06** | Backup/rollback per §6 with SHA-256 recorded (hash outside repo logs per house rules — recorded in PROGRESS as truncated fingerprint/digest as previous entries did). | Runbook entry written before execution. |

## 8. Security and concurrency considerations

- The data script is owner-operated break-glass tooling (production
  credentials owner-only; never recorded). It reuses the seed's target
  guards (loopback/demo/test vs production-class + confirm env).
- In-place moves lock `SubjectTerm` rows in `PRELIM→MIDTERM→FINALS` order
  to match the app's lock order and avoid deadlocks with live traffic;
  run in a quiet window with the app's writes effectively drained
  (thesis-demo deployment context), and re-assert started/finalized guards
  inside the transaction (TOCTOU between inventory and execute).
- Trigger replacement is atomic DDL in the migration transaction.

## 9. Acceptance criteria (summary)

1. Disposable rehearsal: schema + Category A move + demo rebuild + seeds all verified; suites green.
2. Production: inventory → backup → gated execution → post-verification (counts, snapshots, eligibility spot-checks, 7/7 demo sign-ins) → PROGRESS entry.
3. Rollback path rehearsed on disposable (restore), not merely documented.

## 10. Dependencies and cross-references

- `AGENTS.md` (database safety), `docs/deployment/database-inventory.md`,
  `docs/deployment/recovery-2026-12-13-p3005.md`, `docs/deployment/operations.md`.
- Module/section/teacher specs (§ header), roadmap
  [`2026-12-20-adviser-revisions-implementation-roadmap.md`](../superpowers/plans/2026-12-20-adviser-revisions-implementation-roadmap.md).

## 11. Open decisions requiring owner approval

| ID | Decision | Recommendation |
| --- | --- | --- |
| OD-MOD-1 (in module spec) | Colliding full subjects: rebuild (demo) vs archive vs grandfather | Rebuild demo; grandfather any non-demo full subject pending its own decision |
| OD-MOD-2 | Started/finalized subjects | Grandfather (Category C) — migration must report, not touch |
| OD-MOD-3 | Eligibility flips on Category A move | Accept with readiness clear + communication; inventory confirms no mid-exam term |
| **OD-MIG-1** | Data-move mechanism | (a) Guarded one-off script after deploy (§3.3, recommended); (b) all-in-one migration SQL with baked-in subject list | 
| **OD-MIG-2** | Execution window | Quiet window with traffic drained (recommended) vs live with lock-order care |

OD-MIG-1 recommendation: **(a)** — mirrors the demo seed's proven
dry-run/guard pattern and keeps the Prisma migration purely additive +
trigger, which is far easier to inspect.
