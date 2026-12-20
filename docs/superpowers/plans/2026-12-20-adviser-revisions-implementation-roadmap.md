# Adviser revisions (module distribution, sections, Teacher Students) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Divide the 18 modules per subject across Preliminary/Midterm/Finals (6 each), add administrator-managed student sections, and give teachers a dedicated Students page — without altering examination security, grading, finalization, or historical records.

**Architecture:** Keep the existing domain seams. Module ranges live in `src/lib/lms/curriculum.ts` (per-term position sets) with the DB trigger as backstop; production data moves via a guarded one-off script (dry-run default, thesis-demo-seed safety pattern) after an additive schema migration; sections are a new audited domain module mirroring `admin-domain.ts`; Teacher Students is a read-only query module over existing enrollment/progress/submission data joined to current section membership.

**Tech Stack:** Next.js 16 App Router (see `node_modules/next/dist/docs/` before framework-level changes), React 19, TypeScript, Prisma 7 / PostgreSQL, Better Auth, Tailwind/sign shell (`DashboardShell` variant), Node test runner (`tsx --test`), Playwright (disposable PG18 harness).

**Spec:** `docs/specifications/2026-12-20-module-distribution-and-exam-eligibility.md`, `docs/specifications/2026-12-20-section-management.md`, `docs/specifications/2026-12-20-teacher-students.md`, `docs/specifications/2026-12-20-database-schema-and-migration-plan.md`, `docs/specifications/2026-12-20-role-and-permission-matrix.md` (all **Proposed** until Phase 0 approval)

## Global Constraints

- Planning approval first: Phase 0 owner decisions (OD-MOD-1…4, OD-SEC-1…6, OD-TST-1…4, OD-MIG-1/2) are gates, not defaults to assume silently.
- Preserve: finalized terms + `TermGrade` snapshots immutable (GRD-05); exam start locks (EXM-05); ACC-04 enrollment approval; ACC-05 owner-teacher-only writes / admin read-only oversight; all academic writes through `src/lib/lms/term-write.ts`.
- No invented policy: grading weights stay schema defaults 20/20/30/30; no DepEd transmutation; no production sections or enrollments are invented by migrations.
- Database safety (`AGENTS.md`): identify DB by schema profile; verified backup + SHA-256 recorded; migration SQL inspected in full; no `migrate reset`/`db push`/`migrate resolve` without explicit owner consent; production build tested only against disposable DBs; code + migrations deploy together.
- Existing test suites must stay green: `npm test`, `npm run test:postgres`, `npm run test:browser`, `tsc --noEmit`, scoped ESLint (exact test updates per phase below).
- Commit checkpoints are local commits; push/deploy only on separate owner approval (house practice). Each phase ends with a PROGRESS.md entry.

## Review Focus

1. A renamed (title-only) legacy outlier module (position 19) must survive every phase — trigger fires only on `position`/`term`.
2. A student mid-exam on a started term must never be re-denominated — Category C subjects are untouched by the data script (guard re-asserted in-transaction).
3. Cross-teacher student-detail URLs must return NOT_FOUND and leak nothing (existence, subject titles of colleagues, progress).
4. Two admins transferring the same student concurrently must leave exactly one active membership and one audit-consistent history.
5. A seventh-module race (two teachers/forms, stale panel) must fail at the cap check under lock or the unique index — never create position 7 in PRELIM via any path (UI next-free, demo seed, data script).

## File structure

**Create:**
- `src/lib/lms/section-domain.ts` — audited section/membership writes (SEC-01…10)
- `src/lib/lms/teacher-students-queries.ts` — scoped list/detail reads (TST-01…05)
- `src/app/(protected)/admin/sections/page.tsx` (+ actions) — section admin (SEC-08)
- `src/app/(protected)/teacher/students/page.tsx`, `src/app/(protected)/teacher/students/[studentId]/page.tsx`
- `src/components/lms/teacher/students-table.tsx` (or inline server-rendered form+table per house pattern)
- `scripts/migrate-module-distribution.ts` — guarded Category A data move (MIG-03)
- `tests/integration/section-domain.test.ts`, `tests/integration/teacher-students.test.ts` (or extend existing suites)
- Prisma migration `prisma/migrations/<timestamp>_adviser_revisions_sections_modules/migration.sql`

**Modify:**
- `src/lib/lms/curriculum.ts` (term ranges: `positionsForTerm`, `termForPosition`, `configured`, confirm copy), `src/lib/lms/curriculum-actions.ts` (copy only)
- `src/app/(protected)/teacher/subjects/[subjectId]/terms/[term]/actions.ts` (`createModule` range cap), `.../terms/[term]/page.tsx` ("X of 6" copy), `src/components/lms/teacher/curriculum-panel.tsx` (range iteration + legacy note)
- `src/lib/lms/teacher-queries.ts` (additive queries), `src/lib/lms/access.ts` (scoped helpers if needed), `src/components/layouts/teacher-shell.tsx` (Students nav item)
- `prisma/schema.prisma` (Section, StudentSectionMembership, AuditAction values, User relations)
- `scripts/seed-thesis-demo.ts` (18 total/subject, /36 scenarios, demo sections) + `docs/deployment/thesis-demo-dataset.md` (executed-history preserved; revision becomes new dated section)
- `tests/concurrency/workflow.postgres-cases.ts` (six-module fixtures; required recount), browser specs (`teacher.spec.ts`, shell specs)
- Docs at cutover only (Phase 5): `academic-workflows.md` (CUR-01/05 amended, SEC/TST domains added), `AGENTS.md` line 35, `docs/architecture/overview.md`, `docs/README.md`, `ROADMAP.md`, `docs/glossary.md`, `PROGRESS.md`

---

## Phase 0 — Approval and inventory (no code)

**Files:** none modified except PROGRESS entry. Specs: the five `2026-12-20-*` documents.

- [ ] Owner records decisions on OD-MOD-1…4, OD-SEC-1…6, OD-TST-1…4, OD-MIG-1/2 in the specs (status flips Proposed → Approved per item approved).
- [ ] Read-only inventory against the identified production DB (schema-profile check first): per subject — modules per term/position (collisions), `examStartedAt`, TERM-exam submissions, `finalizedAt`/`TermGrade` counts, progress/submission counts, demo-owned flag (demo teacher account/suffix). Classify A/B/C/D (migration plan §3.2).
- [ ] Acceptance: owner's intended structure confirmed (esp. OD-MOD-4 universal ranges, OD-SEC-1 Grade-10-only); inventory shows zero Category A subjects with started/finalized terms, or they are reclassified C.
- [x] **M0 executed 2026-12-20** (owner-approved, read-only): identity reconfirmed (14/14 migrations, Dec-18 fingerprint); classification **A:** Math/Filipino/Science (zero moves needed), **B:** Mathematics 10/Science 10, **B\*:** English 10 (demo-created, reassigned to non-demo teacher — new **OD-M0-1** in the migration plan §3.4, required before Phase 4), **C/D:** none; fresh backup verified + isolated restore rehearsal passed on counts/hash (PGlite; stock-cluster `initdb` Device-Guard-blocked — see migration plan §3.4/§6). Details in PROGRESS.md 2026-12-20 entry. **OD-M0-1 decided 2026-12-20: reassign English 10 back to the demo teacher (audited), then rebuild as B in Phase 4** (execution-time approval still required). **Phase 1 approved 2026-12-20.**
- [ ] Commit: `docs: adviser revisions proposal and Phase 0 inventory` (local only).

## Phase 1 — Module distribution core

**Depends on:** Phase 0 (OD-MOD-1…4). **Migration:** trigger replacement only (in the combined migration of Phase 2, or its own migration if Phase 2 slips — trigger + code must ship together; data script in Phase 4).

- [ ] `curriculum.ts`: replace exported `positions` (1–18) with `positionsForTerm(term)` / `termForPosition(position)`; `configured` = exactly the term's six positions + slots rules (MOD-04); confirm error names the range.
- [ ] `createModule`: lowest free in-range position; cap 6/term with term-specific message (MOD-03), still inside `withWritableTerm`.
- [ ] `curriculum-panel.tsx`: iterate range; legacy out-of-range modules noted, never crash (AUTH-03). Term page copy "X of 6 modules in {term}" (ELG-05); student help + module-nav labels updated.
- [ ] Grep sweep: `18`, `108`, `positions`, "of 18" across `src/`, `scripts/`, `tests/`, `docs/` — every hit dispositioned.
- [ ] Tests: unit (range helpers), PostgreSQL workflow fixture → 6 modules/term (required recount from the fixture's published/required mix: 4/module × 6 = 24), eligibility/start-lock/finalize cases re-run; browser teacher+student term specs assert /36 denominators and range copy.
- [ ] Acceptance: new subject builds 6+6+6; seventh refused in action and DB; suites green; `tsc`/ESLint clean.
- [ ] Commit: `feat(lms): distribute 18 modules across terms (6 per term)` (+ trigger migration if split).

## Phase 2 — Sections backend and admin UI

**Depends on:** Phase 0 (OD-SEC-1…6). **Migration:** additive (Section, StudentSectionMembership, partial uniques, AuditAction values) — one inspected SQL file; enum values added without in-transaction use.

- [ ] Schema + migration (§2.2/2.3 of migration plan); disposable `migrate deploy` rehearsal.
- [ ] `section-domain.ts`: create/edit(rename)/archive/assign/transfer/unassign per SEC-01…10 — `requireAdminActor` re-read, lock order student `FOR UPDATE` → section `FOR SHARE`, optimistic expected-section guard, `writeAuditEvent` same-tx; export the admin-actor helper from `admin-domain.ts` rather than duplicating it.
- [ ] `/admin/sections` page: grouped by grade+year, roster, assign/transfer/unassign/archive actions (server actions, sign/admin shell patterns from `/admin/subjects`).
- [ ] Tests: integration (validation matrix SEC-09, audit shape, idempotent same-section assign, archive refusal with members), PostgreSQL concurrency (concurrent transfers → one active membership; duplicate-name race), browser (admin flows; teacher/student direct-URL refusals).
- [ ] Acceptance: PRM-01…05 section cells; guarded-delete interaction checked; suites green.
- [ ] Commit: `feat(admin): section management with audited memberships`.

## Phase 3 — Teacher Students page

**Depends on:** Phase 2 (section column/filter). No migration.

- [ ] `teacher-students-queries.ts`: scoped, paginated-first queries (TST-01/02 performance rule); detail via enrollment join (NOT_FOUND semantics TST-05).
- [ ] Routes + `TeacherShell` Students nav (Teaching group; admin label "Academic Oversight" comes from existing shell logic); search/filter/sort/pager via searchParams; sign styling, `aria-sort`, focus-visible.
- [ ] Detail reuses `curriculumProgress`/`examEligibility`/`computeProvisional`/snapshot reads; submission rows link to existing assessment pages (no duplicated grading write).
- [ ] Tests: integration (cross-teacher isolation, admin read-only, pending-status display, multi-teacher slicing), browser (search/filter/sort/paginate, detail parity with student pages, grading-link round trip), a11y (axe 0 serious/critical desktop+mobile, keyboard).
- [ ] Acceptance: TST-01…05; unique-student semantics vs dashboard enrollment-rows explicitly distinct in copy.
- [ ] Commit: `feat(teacher): dedicated Students roster and detail pages`.

## Phase 4 — Demo revision and production data execution

**Depends on:** Phases 1–3 verified on disposable. **Owner gates at every step** (migration plan §6).

- [ ] Revise `scripts/seed-thesis-demo.ts`: topics flattened to 18/subject (PRELIM slice 1–6, MIDTERM 7–12, FINALS 13–18), scenarios to /36 (S1 0/36; S2 15/36; S3 36/36 ready; S4 36/36 submitted; S5 36/36 graded 87; S5 Science = PRELIM 1–6 + MIDTERM 7–9), demo sections + assignments (e.g. two Grade-10 SY2026-2027 sections across S2–S5, S1 unassigned to demo the filter — final split per OD-SEC-1/demo appendix), adapted `--verify-only` (structure 18/subject, 36/term; section checks added).
- [ ] Disposable rehearsal: fresh PG18 → migrate deploy → dry-runs → seed execute ×2 (idempotent) → `--verify-only` → data-script Category A rehearsal on a synthetic sparse subject → `npm test` + `test:postgres` + browser spot suites. Restore-from-backup rehearsal for rollback proof.
- [ ] Production: schema-profile identification → fresh verified backup (SHA-256 recorded) → deploy code+migration → Category A script `--execute` (quiet window; in-tx guards) → demo rebuild (FK-safe demo-subject removal + revised seed, preservation check on non-demo ids/counts) → verify-only vs production → live sign-ins (7/7 demo) → runtime-error watch.
- [ ] Acceptance: MIG-01…06; no started/finalized subject touched; snapshots byte-identical; PROGRESS entry with evidence (no credentials, no full digests beyond house truncation practice).
- [ ] Commit: `feat(seed): revise thesis demo to 18 modules per subject` then docs commit for execution evidence. Push/deploy only when the owner approves the release (push triggers production deployment).

## Phase 5 — Documentation cutover (to Current)

**Depends on:** Phase 4 verification. Only now may docs describe the structure as current.

- [ ] `academic-workflows.md`: amend CUR-01/CUR-05/ELG denominators, add SEC/TST requirement domains with sources/tests, update §7 limitations (sections no longer deferred).
- [ ] `AGENTS.md` line 35 rewritten to the distribution; `docs/architecture/overview.md` route/data-model sections; `docs/README.md` proposed table → current; `ROADMAP.md` deferred rows updated; `glossary.md` proposed terms promoted; demo runbook's executed-history section gains the new execution record (history preserved, not rewritten).

---

## Regression and acceptance matrix (deliverable: testing)

| Layer | Suite/command | Must prove (new or changed) |
| --- | --- | --- |
| Unit/integration | `npm test` | Range helpers; provisional/final grades unchanged; section validation+audit; teacher-students scoping/isolation; finalization prerequisites with 6-module terms |
| PostgreSQL concurrency | `npm run test:postgres` (disposable PG18) | Six-module curriculum/exam cases; start-lock races; concurrent section transfers; name-unique race; migration preserves legacy outlier + snapshots (existing case, updated) |
| Browser | `npm run test:browser` (disposable harness) | Teacher term "6 modules" + panel ranges; student /36 progress + eligibility copy; admin section flows; Teacher Students search/filter/sort/paginate/detail→grading link; role-aware nav (Students item); direct-URL refusals |
| Accessibility/visual | axe (in browser specs) + visual specs | 0 serious/critical on new pages desktop+mobile; sign-shell consistency screenshots for `/teacher/students*` and `/admin/sections` |
| Disposable production rehearsal | `prisma migrate deploy` + scripts on throwaway PG18; `npm run build` only vs disposable DB (house rule) | Full Phase 4 sequence + restore rehearsal (rollback proof) |
| Production acceptance | Owner-run: demo sign-ins, eligibility spot-checks (S1 locked /36, S2 15/36, S3 ready, S4/S5 exam states), admin section assignment on a test student | Recorded in PROGRESS with evidence, distinguished from automated results |

Known pre-existing gaps carried, not created here: no screen-reader manual pass,
production attachment scanner gate (FIL-03) and Priority 5 reporting remain
separate workstreams.

## Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Eligibility flips mid-term for Category A students | Inventory+guards (Phase 0/4), readiness cleared, OD-MOD-3 owner call, communication in PROGRESS/release notes |
| Trigger/code skew during deploy window | Code+migration ship together; failure mode is "incomplete curriculum" (safe), script runs immediately post-deploy |
| Colliding non-demo subject found in inventory | Phase 0 halts that subject (Category D); OD-MOD-1 decision before any write |
| Section auto-enrollment scope creep (OD-SEC-3 b/c) | Explicitly out of v1 recommendation; any adoption re-opens ACC-04/GRD design |
| Demo rebuild mistaken for production data loss | Demo-marker classification (email suffix/demo teacher), preservation checks, fresh backup, separate approval step |

## Execution handoff

Plan complete and saved to `docs/superpowers/plans/2026-12-20-adviser-revisions-implementation-roadmap.md`. Please review the plan. Which execution approach would you prefer?

- **Subagent-driven** - A fresh subagent implements each task and a fresh reviewer checks it before the next one starts, then a whole-branch review at the end. Most thorough; costs a fresh context per task and per review.
- **Native** - I implement every task myself in this session, the way this harness runs work, then one fresh reviewer on the most capable model checks the whole branch. Cheapest and fastest; no independent review until the end. Runs well with a mid-tier session model, since the plan carries the design.

**For this plan I recommend Subagent-driven**, because the phases touch authorization, concurrency, and production data migration in separate risk classes — independent per-phase review is worth the cost before anything reaches production. Does the plan capture what you want, and which approach should we use?

**This session stops at planning** (per request): no application code, migration, seed execution, push, or deploy is part of this deliverable.
