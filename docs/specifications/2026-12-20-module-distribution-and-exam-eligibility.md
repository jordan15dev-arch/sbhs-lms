# Module distribution and examination eligibility — adviser revision (PROPOSED)

- **Status:** Proposed — not implemented. Nothing in this document is current
  behavior until the owner approves it and the implementation phases in
  [`2026-12-20-adviser-revisions-implementation-roadmap.md`](../superpowers/plans/2026-12-20-adviser-revisions-implementation-roadmap.md)
  land. Current rules remain
  [`academic-workflows.md`](academic-workflows.md) (`CUR-01…08`, `EXM-01…06`),
  which this proposal would amend — not replace silently.
- **Requested:** 2026-12-20 (thesis adviser). The 18 modules per subject are
  divided across the three terms instead of repeated in every term.

## 1. Purpose and scope

Give every subject exactly 18 numbered modules in total — Preliminary
Modules 1–6, Midterm Modules 7–12, Finals Modules 13–18 — with one
examination per term, preserving the six curriculum component types per
module and every existing examination-security, submission, concurrency,
and finalization rule.

In scope: module numbering/validation, curriculum readiness, student
completion counting, examination eligibility and start locks, teacher
authoring, student progress display, performance denominators, demo seed,
tests. Out of scope: grading weights and policy (no school-approved weights
are invented here), exam content/timers/retakes, section-scoped curricula,
and any change to finalized snapshots.

## 2. Current state (verified 2026-12-20)

| Fact | Evidence |
| --- | --- |
| 18 modules **per term** (54 per subject); positions 1–18 in each term | `src/lib/lms/curriculum.ts` `positions` (line 13), `configured` requires `modules.length === 18` with positions 1–18 per term; `AGENTS.md` line 35; `academic-workflows.md` CUR-01/CUR-05 |
| DB: `@@unique([subjectId, term, position])`; trigger `check_module_position` enforces position 1–18 on insert/renumber only | `prisma/schema.prisma` Module; migration `20261208020000_grade10_workflow` |
| Creation fills the lowest free position in the term and refuses a 19th | `teacher/subjects/[subjectId]/terms/[term]/actions.ts` `createModule` |
| Readiness = 18 modules × six slots mapped, ≥1 published+required slot per module, plus a term exam; revision-token guarded | CUR-05, `curriculum.ts` `changeCurriculum` |
| Completion counts published+required slots (108/term in the demo, where all six slots are published+required) | CUR-03/CUR-07, `curriculumProgress` |
| Eligibility recomputed on read and write from the same `curriculumProgress`; start lock `examStartedAt` + `assertNotStarted` freeze curriculum/schedule | EXM-02…05, `curriculum.ts`, `submission-write.ts` |
| Curriculum panel iterates positions 1–18 for the viewed term; term page shows "X of 18 modules" | `curriculum-panel.tsx`, teacher term page |
| Demo seed: 18 topics per term × 3 terms × 3 subjects; scenarios at /108 | `scripts/seed-thesis-demo.ts`, `docs/deployment/thesis-demo-dataset.md` |
| PostgreSQL fixture builds `positions` (1–18) per term; required = 72 under its published/required mix | `tests/concurrency/workflow.postgres-cases.ts` |

**Load-bearing conflict:** a fully built subject today holds the *same*
position in every term (PRELIM 1, MIDTERM 1, FINALS 1). Under the new
distribution each global position exists once, so such a subject cannot be
re-termed in place without choosing which module is canonical per position.
Sparse subjects (the non-demo production subjects recorded three modules in
total on 2026-12-18) have no collisions. See the migration plan
([`2026-12-20-database-schema-and-migration-plan.md`](2026-12-20-database-schema-and-migration-plan.md))
and open decision OD-MOD-1.

## 3. Functional requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| **MOD-01** | **Term module ranges.** PRELIM holds positions 1–6, MIDTERM 7–12, FINALS 13–18. A subject has at most six modules per term and 18 in total. `Module.term` stays the authoritative term; position stays the global module number. | Creating a 7th module in a term is refused; a module can only be created at a free position inside its term's range. |
| **MOD-02** | **Database validation.** The position trigger is extended to check term↔position consistency on insert and on update of `position` **or** `term` (a term-only update must not bypass it). Legacy outliers (e.g. the preserved position-19 fixture row) are untouched: renaming such a row still works, renumbering/re-terming it into the new scheme must satisfy MOD-02. | Insert/renumber/re-term violating the ranges raises a check violation; a title-only update of a legacy outlier succeeds. |
| **MOD-03** | **Creation rule.** `createModule` fills the lowest free position *within the term's range* and refuses when the term already holds six modules, with a term-specific message ("Preliminary can hold at most 6 modules (Modules 1–6)."). | UI/action tests for first, middle-gap, and full-term cases. |
| **MOD-04** | **Readiness (`configured`) is per-term over six modules.** A term is configured iff it holds exactly the six positions of its range, every module has all six slots (`CurriculumSlot` kinds unchanged), and every module has ≥1 published+required slot. Confirm still also requires the term exam and the revision token (CUR-05/CUR-06 unchanged in mechanics). Error copy names the term's range, e.g. "Map all six slots in Modules 1–6…". | Confirm fails for 5 modules, for a missing slot, for a module with no published+required slot; succeeds for a complete six-module term. |
| **MOD-05** | **Slot/component rules unchanged.** The six kinds, compatibility matrix, same-module/same-term targeting, and one-slot-per-target rule (CUR-02) are untouched. Slots are keyed by `moduleId`, so no slot data moves when a module's term changes (see migration plan). | Existing slot-constraint PostgreSQL cases pass with six-module fixtures. |
| **MOD-06** | **Applicability.** Recommended: the distribution applies to every subject (it is the school's Junior High structure; `gradeLevel` already covers 7–10). Non-`juniorHighWorkflow` subjects keep following ordinary assessment rules for exams (CUR-04), but module numbering follows MOD-01…03. Legacy subjects already exceeding six per term become preserved outliers, excluded from `configured`. | See OD-MOD-4 for the alternative (JH-designated only). |

## 4. Completion, eligibility, performance

| ID | Requirement | Acceptance |
| --- | --- | --- |
| **ELG-01** | **Completion denominators become 36 per term at most.** `curriculumProgress` already computes `required` per term from published+required slots; with six modules the maximum is 36 (was 108). Drafts still don't count; `SUBMITTED`/`GRADED` and lesson reads still do (CUR-07). No new completion record is introduced. | Demo-scale check: fully published+required term reports 36 required; a student at 15/36 sees that denominator everywhere (student subject page, exam card, teacher views). |
| **ELG-02** | **Eligibility logic unchanged, inputs re-ranged.** `examEligibility` keeps its reason order (confirmed attempt → finalized → window closed → not open → not confirmed → curriculum incomplete → components incomplete — EXM-02) and its messages interpolate the new counts ("Complete the required components (15/36 completed)."). Eligibility remains server-checked on read and write, for designated subjects only. | Existing gating cases pass per term with six-module denominators; ineligible students still cannot read the exam body. |
| **ELG-03** | **Start locks preserved.** `SubjectTerm.examStartedAt`, `assertNotStarted`, draft-survives-deletion, and concurrent-first-start semantics (EXM-04/EXM-05, CUR-06) are unchanged. A migration must never move modules into/out of a term whose exam has started (migration-plan guard). | PostgreSQL start-lock cases pass unchanged; migration inventory reports zero started terms touched. |
| **ELG-04** | **Grades unchanged.** `computeProvisional`/`computeFinal` (GRD-01…03) operate on a term's assessment list and have no module-count dependency; weights stay the schema defaults 20/20/30/30 (not school policy). With six modules a term still needs ≥1 assessment per nonzero-weight category to finalize — satisfied by the per-module Activity/Quiz/Assignment + term exam pattern, but enforced as today. | Finalization cases pass with six-module terms; no weight values change anywhere. |
| **ELG-05** | **Progress/performance displays re-denominate automatically.** Student dashboard percent (`features/performance/student.ts`), subject-page module bars, and module navigation derive from the current term's modules; labels must read sensibly with global positions (e.g. "Module 7 · 1 of 6 in Midterm", not "Module 7 of 6"). Teacher term page shows "X of 6 modules in Preliminary (Modules 1–6)". | Browser/a11y specs assert the new labels; no "of 18" copy remains in term-scoped surfaces (student help text updates to the distribution). |

## 5. Teacher authoring workflow

| ID | Requirement |
| --- | --- |
| **AUTH-01** | Curriculum panel lists only the viewed term's six positions (missing ones shown as missing within the range). Slot mapping, publish/require flags, schedule, confirm/withdraw behave as today (CUR-02…06), inside `withWritableTerm`. |
| **AUTH-02** | Module creation on the term page offers the term's range implicitly (lowest free position); renumbering UI does not exist today and is not added. |
| **AUTH-03** | A teacher sees a subject inherited from the old structure as: migrated subjects show their re-termed modules; grandfathered/legacy subjects (migration Categories C/D) show their modules read-only in the panel with a "legacy structure" note rather than a broken panel. Panel must never crash on legacy positions outside the range (filter to range, note the rest). |

## 6. Role-based permissions

No change: owner-teacher writes, admin read-only oversight, student
self-only reads/writes (ACC-05). The permission matrix is
[`2026-12-20-role-and-permission-matrix.md`](2026-12-20-role-and-permission-matrix.md).

## 7. Data-model requirements

`Module` needs no new column for the core proposal: `term` + `position` +
the existing `@@unique([subjectId, term, position])` already express the
distribution; only the trigger changes (MOD-02). An `archivedAt` column is
required **only** if OD-MOD-1 chooses canonical-selection for full subjects
instead of rebuild/grandfather — see the migration plan §3. `SubjectTerm`
rows for target terms are created with schema defaults where missing
(migration plan), never with invented weights.

## 8. Validation and edge cases

- Term-scoped queries (`where: { subjectId, term }`) are already the norm;
  the audit in Phase 1 found no query assuming 18 modules except `configured`,
  `positions`, creation, the panel, and copy. Implementation must re-grep
  `18`/`positions`/`108` before finishing.
- Legacy position outside 1–18 (fixture position 19): preserved, excluded
  from `configured`, title edits allowed (MOD-02).
- A migrated student's eligibility **can flip** (denominator and module set
  change). Readiness is cleared for every affected term so no stale
  confirmation survives; see OD-MOD-3.
- Empty terms (subject with modules only in PRELIM) configure/confirm per
  term independently, as today.

## 9. Security and concurrency considerations

- Authorization and `term-write.ts` locking are untouched; module creation
  and curriculum changes stay inside `withWritableTerm` (term row lock →
  subject/actor `FOR SHARE`), so two authors cannot race a seventh module
  past the cap (cap re-checked under lock; unique index is the backstop).
- Exam body disclosure rules (EXM-02) are untouched — only denominators move.
- The data migration runs under the guards in the migration plan; it is an
  owner-approved operations script, not an app write path.

## 10. Acceptance criteria (summary)

1. New subjects: six modules per term at the global positions; seventh refused.
2. Confirm/eligibility/completion behave identically, with 36-max denominators.
3. Start-lock and finalization suites pass; finalized snapshots untouched.
4. No surface still says 18-per-term; `npm test`, PostgreSQL suite, browser
   teacher/student specs, `tsc`, ESLint green (exact suites in the roadmap).

## 11. Dependencies and cross-references

- Current authority: CUR-01, CUR-03…08, EXM-01…06, GRD-01…05 in
  [`academic-workflows.md`](academic-workflows.md).
- Schema/migration: [`2026-12-20-database-schema-and-migration-plan.md`](2026-12-20-database-schema-and-migration-plan.md).
- Demo revision: appendix in [`thesis-demo-dataset.md`](../deployment/thesis-demo-dataset.md).
- Roadmap/tests: [`2026-12-20-adviser-revisions-implementation-roadmap.md`](../superpowers/plans/2026-12-20-adviser-revisions-implementation-roadmap.md).

## 12. Open decisions requiring owner approval

| ID | Decision | Options | Recommendation |
| --- | --- | --- | --- |
| **OD-MOD-1** | Full 18-per-term subjects (position collisions) — currently only the demo dataset is known full | (a) Rebuild demo subjects from the revised seed (FK-safe owner-approved removal, existing runbook rollback path); (b) keep one canonical module per position and archive duplicates (needs `archivedAt`, grade-set surgery); (c) grandfather the subject under legacy rules permanently | **(a) for demo; (c) only if inventory finds a non-demo full subject** — then decide (b) vs (c) with its progress data in view |
| **OD-MOD-2** | Subjects with `examStartedAt` set or a finalized term | (a) Grandfather legacy structure, migration skips and reports them; (b) owner-approved exception moving modules anyway (breaks the freeze promise; snapshots stay but no longer match the assessment grouping) | **(a)** |
| **OD-MOD-3** | Mid-term migration of sparse subjects flips some students' eligibility denominators | (a) Migrate in place, clear readiness on affected terms, communicate; (b) defer each subject's move to its term boundary | **(a)** for sparse subjects with no started exam; the inventory (migration plan M0) confirms none is mid-exam |
| **OD-MOD-4** | Apply ranges to non-designated subjects? | (a) All subjects (MOD-06); (b) `juniorHighWorkflow` subjects only, others keep 18-per-term positions | **(a)** — one numbering scheme school-wide; confirm with adviser |
