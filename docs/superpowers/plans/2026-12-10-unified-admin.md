# Unified Admin Workspace (ADR 0001) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the two contradictory admin surfaces with one audited workspace (Reviews | Users | Subjects | History), single-role users, a unified `AuditEvent` log, guided re-requests, guarded delete, and admin subject creation — exactly as decided in ADR 0001 and the confirmed surface brief.

**Architecture:** Schema first (`AuditEvent` + copy-migration + single-role normalization), then domain functions in `src/lib/lms/` that write audit rows inside the same transaction as the change (extending the `reviewAccess` pattern), then a Better Auth audit plugin (`hooks.before/after` matchers + `databaseHooks` guards + `disabledPaths: ["/admin/set-role"]`) so the copied users UI keeps working for ban/impersonate/revoke/set-password while every use is audited and role changes fork to the audited server action. UI is a refinement inside the incumbent "Class Register" world (Operate, code-led).

**Tech Stack:** Next.js 16.4.6 (App Router, server actions), Prisma 7.10.1 (PostgreSQL, PGlite in tests), Better Auth 1.7.28 + `@better-auth-ui` 1.7.34 copied components, Tailwind v4 square primitives (`src/components/ui`), `node:test` via `tsx`.

**Spec:** `docs/decisions/0001-unified-admin-domain-model.md` (ADR 0001) + `.impeccable/surfaces/src-app-protected-admin-page-tsx.md` (confirmed surface brief, incl. OPEN-1…4 resolutions) + `docs/glossary.md`.

## Global Constraints

- AGENTS.md: reuse `(protected)` dashboards, shared UI, `src/lib/lms` logic, existing Prisma models; preserve historical records; never invent production data or grading weights.
- Finalized terms / grade snapshots immutable; academic writes that need subject locks keep existing locking (`reviewAccess` subject `FOR NO KEY UPDATE` order preserved).
- Checks on the server, using trusted DB records (never JWT claims/form data) — same rules password + Google sessions.
- Stored `role` ≠ effective role: `academicRoles()` derivation (verified, not banned, teacher ⇒ `teacherReview=APPROVED`) remains the only authority source.
- `npm run build` runs `prisma migrate deploy` first — **never run it against the configured (remote) `DATABASE_URL`**; production-build testing only against a disposable DB (AGENTS.md). Migrations must replay cleanly from empty (PGlite integration tests replay all of them).
- New test files must be added to the explicit file list in `package.json:12` or they never run.
- Baseline before changes: `npm test` = 34 pass / 1 pre-existing fail (`reset-password.test.ts:216` "SBHS" vs "SBSH" subject string) — do not let the count get worse; that failure is out of scope unless touched incidentally.
- UI: square corners (`rounded-none`) on shared/copied primitives, Register Indigo only for the one primary/active state, `Asia/Manila` display via `formatDateTime` (`src/lib/lms/format.ts`), WCAG 2.2 AA incumbent patterns (`aria-current`, labels, visible focus) preserved. No bulk approve/reject. Internal reasons never shown to applicants.

## Review Focus

1. **Two admins demote/ban each other concurrently** → last-active-admin guard must lock admin rows inside the transaction, not a racy count-then-write.
2. **Role smuggled via `/admin/update-user` (`data.role`) or create-user `data`** → must be rejected/normalized+audit​ed; the UI never sends it, the endpoint allows it.
3. **Reversing a teacher approval while they own subjects** → subjects orphaned onto a non-teacher unless reassign-first blocks in the domain tx.
4. **Guarded delete bypassed by cascade** (remove-user, or ban-then-delete races) → blocker check server-side on every admin delete path; self-delete (`/delete-user`) behavior decided explicitly (unaffected).
5. **Audit written for failed endpoints, or secrets logged** → after-hooks run even on handler `APIError` (skip those), and `newPassword`/session tokens/password hashes must never enter an audit row.
6. **Migration on real legacy data** → comma roles + `teacherReview` pairings normalized per OPEN-1 without locking anyone out; `AccessDecision` rows copied verbatim (snapshots), never rewritten.

---

### Task 1: Schema — `AuditEvent`, copy migration, single-role normalization

**Files:**
- Modify: `prisma/schema.prisma` (`AccessDecision` L266–278 stays, frozen legacy; add `AuditEvent` after it; fix stale "may hold both roles" comment L41–42)
- Create: `prisma/migrations/20261210140000_unified_audit_event/migration.sql`
- Create: `prisma/migrations/20261210140100_single_role_users/migration.sql`
- Test (reuses replay): `tests/integration/access-review.test.ts` (replays all migrations on PGlite)

**Interfaces:**
- Produces: `model AuditEvent { id String @id @default(cuid()), actorId String, actor String, action AuditAction, targetId String?, target String?, subjectId String?, subject String?, reason String?, before Json?, after Json?, createdAt DateTime @default(now()) }` + indexes on `createdAt`, `targetId`, `actorId`.
- Produces enum `AuditAction`: `TEACHER_APPROVED TEACHER_REJECTED ENROLLMENT_APPROVED ENROLLMENT_REJECTED ROLE_CHANGED USER_CREATED USER_UPDATED USER_BANNED USER_UNBANNED USER_DELETED SESSION_REVOKED SESSIONS_REVOKED PASSWORD_SET IMPERSONATED IMPERSONATION_STOPPED SUBJECT_CREATED SUBJECT_TEACHER_REASSIGNED SUBJECT_PUBLISHED`.
- Consumes: OPEN-1 precedence + OPEN-3 copy-once from the brief §7.

- [x] **Step 1: Add `AuditEvent` + `AuditAction` to `schema.prisma`** (after `AccessDecision`, with the legacy comment extended: "Frozen legacy — superseded by AuditEvent (ADR 0001 OPEN-3); no new writes."). Run `npx prisma format` + `npx prisma validate` (no DB connection needed for validate with `prisma.config.ts` present — if it demands `DATABASE_URL`, set a dummy `postgresql://u:p@localhost:5432/db` for the command only).
- [x] **Step 2: Write `20261210140000_unified_audit_event/migration.sql`** in house style (`BEGIN; … COMMIT;`, quoted PascalCase): create enum, create table + 3 indexes, then copy:
  `INSERT INTO "AuditEvent" (...) SELECT gen_random_uuid()::text, "reviewerId", "reviewer", CASE WHEN "subjectId" IS NULL THEN (CASE "decision" WHEN 'APPROVED' THEN 'TEACHER_APPROVED' ELSE 'TEACHER_REJECTED' END) ELSE (CASE "decision" WHEN 'APPROVED' THEN 'ENROLLMENT_APPROVED' ELSE 'ENROLLMENT_REJECTED' END) END, "targetId", "target", "subjectId", "subject", NULL, NULL, jsonb_build_object('decision', "decision"), "decidedAt" FROM "AccessDecision";`
- [x] **Step 3: Write `20261210140100_single_role_users/migration.sql`** as a PL/pgSQL `DO` block (algorithm the signature can't express): for each user with non-null role, parse the comma array (trim, keep known roles in stored order), choose by OPEN-1 — `admin` if present; else `teacher` if present and `teacherReview='APPROVED'`; else `student` if present; else first known role in stored order; else `NULL` — then `UPDATE "User" SET role=chosen, "teacherReview" = CASE WHEN chosen='teacher' THEN "teacherReview" ELSE NULL END`. No-op on empty DB (replay-safe).
- [x] **Step 4: Regenerate client** `npx prisma generate`; run `npm test` — replay must pass (the pre-existing reset-password failure may remain; nothing else may break). Fix migration SQL until replay is green.

### Task 2: Single-role runtime helpers (`src/lib/roles.ts`)

**Files:**
- Modify: `src/lib/roles.ts` (keep `parseRoles`, `academicRoles`, `hasAnyRole`, `onboardingChange` signatures)
- Create: `tests/unit/roles.test.ts`; register in `package.json:12`

**Interfaces:**
- Produces: `singleRole(role: unknown, teacherReview: string | null): AppRole | null` — OPEN-1 precedence over `parseRoles` output (`admin` > approved-`teacher` > `student` > first parseable > `null`); `onboardingGate(user: {role, teacherReview}): { canChooseStudent: boolean, canRequestTeacher: boolean, parked: "PENDING" | null }` — `canChooseStudent` when `teacherReview` is `null|REJECTED` and no effective role; `canRequestTeacher` when `teacherReview` is `null|REJECTED`; `parked:"PENDING"` only while a teacher request awaits decision. Used by Task 4 page+action.
- Produces: `academicRoles` returns at most one role (`[singleRole(...)]` filtered by existing verified/ban/teacherReview gates) — behavior change intended: `admin,teacher`+APPROVED now yields `["admin"]` (was both).

- [x] **Step 1: Write failing unit tests** — precedence table: `("admin,teacher",APPROVED)→admin`, `("teacher,student",APPROVED)→teacher`, `("teacher,student",PENDING)→student`, `("teacher",PENDING)→teacher` (fallthrough first-parseable), `("student,teacher",null)→student`… wait: student present + teacher-not-approved → `student` per precedence; `(null,*)→null`, `("bogus",*)→null`, `(" teacher ",APPROVED)→teacher` (trim). `academicRoles({role:"admin,teacher",teacherReview:"PENDING"})→["admin"]`, `({role:"admin,teacher",teacherReview:"APPROVED"})→["admin"]`, `({role:"teacher",teacherReview:"APPROVED"})→["teacher"]`, banned/unverified → `[]`. `onboardingGate` matrix for `(null,null)`, `(null,PENDING)`, `("teacher",REJECTED)`, `(null,REJECTED)`, `("student",null)`.
- [x] **Step 2: Run** `npx tsx --test tests/unit/roles.test.ts` → FAIL (functions missing).
- [x] **Step 3: Implement** in `roles.ts`; add test file to `package.json` test list.
- [x] **Step 4: Run** both the new test and `npm test` (update `access-review.test.ts:34` expectation only if it now fails on the multi-role assertion — it expects `["admin"]` for PENDING which still holds; add the APPROVED case there or in the unit file).

### Task 3: Audited domain core — `reviewAccess` upgrade + role/subject/delete operations

**Files:**
- Create: `src/lib/lms/admin-domain.ts` (new audited operations; `access-review.ts` keeps `parseReview`/`reviewAccess` orchestration)
- Modify: `src/lib/lms/access-review.ts` (single-role assign, reason, `AuditEvent` write, reassign-first, last-admin where applicable)
- Test: extend `tests/integration/access-review.test.ts`; create `tests/integration/admin-domain.test.ts` (PGlite pattern from `access-review.test.ts:37-86`: dynamic prisma import after env overwrite, replay migrations, seed via prisma)

**Interfaces:**
- Consumes: `AuditEvent`/`AuditAction` (Task 1), `singleRole`/`academicRoles` (Task 2), `writeAuditEvent` (this task).
- Produces: `writeAuditEvent(tx, {actorId, actorEmail, action, targetId?, targetEmail?, subjectId?, subjectTitle?, reason?, before?, after?})`.
- Produces: `AccessReview` gains `reason: string | null`; `parseReview` returns `null` when the change is a **reversal** (`expected ∈ {APPROVED, REJECTED}`) without a non-empty trimmed `reason` (max 500 chars), or when `reason` exceeds that. Decisions from `PENDING`/`null` need no reason.
- Produces: `changeUserRole(db, actorId, {targetId, role, expectedRole, reason?})` — transactional: subject-lock ordering n/a; `SELECT … FOR SHARE` on actor + all active-admin rows, `FOR UPDATE` on target; re-verify actor effective admin; guard (a) last-active-admin demotion → throw, (b) effective-teacher → non-teacher while `Subject.teacherId=target` count > 0 → throw "Reassign subjects first…", (c) optimistic `updateMany({id, role: expectedRole})` count 0 → stale-form throw. Sets `teacherReview`: `APPROVED` iff new role is `teacher`, else `null`. Writes `ROLE_CHANGED` audit (before/after include role + teacherReview) in-tx.
- Produces: `createAdminSubject(db, actorId, {title, description?, gradeLevel, teacherId})` — validates non-empty trimmed title, `isGradeLevelValue`, target teacher effective via `academicRoles(target).includes("teacher")`; creates draft (`published:false, juniorHighWorkflow:false` defaults), no term rows (lazy backfill exists); audits `SUBJECT_CREATED`.
- Produces: `reassignSubjectTeacher(db, actorId, {subjectId, teacherId})` — subject `FOR NO KEY UPDATE` lock, new teacher effective, no-op-safe if same teacher (no audit on no-op); audits a changed assignment `SUBJECT_TEACHER_REASSIGNED` with before/after teacherId.
- Produces: `setSubjectPublished(db, actorId, {subjectId, published})` — subject lock, no-op if already in that state (no audit on no-op), audits `SUBJECT_PUBLISHED` with before/after. This toggle is new: `Subject.published` today has no writer in `src/` (seed-only), so without it admin-created drafts could never be published — creation stays draft-per-OPEN-2, publishing becomes an explicit later admin act.
- Produces: `deleteBlockers(tx, targetId): Promise<string[]>` — labels for: subjects owned, submissions as student, submissions as grader, term grades, finalized terms (`SubjectTerm.finalizedById`), enrollments with `LessonProgress` or submissions. Bare PENDING/REJECTED enrollments do not block. `assertDeletable(tx, targetId)` throws with the joined labels.
- `reviewAccess` changes: teacher approval sets `role="teacher"` (assign, not append); reversal APPROVED→REJECTED blocked by reassign-first check; audit row via `writeAuditEvent` with before `{role, teacherReview: expected}` after `{role, teacherReview: decision}` + `reason`; **remove** `accessDecision.create` (OPEN-3: new writes only to `AuditEvent`).

- [x] **Step 1: Failing tests first** in `access-review.test.ts` (update L115–117 `accessDecision` assertions → `auditEvent` action/snapshots; approval of `student`-roled applicant yields role exactly `"teacher"`) and `admin-domain.test.ts`: reversal without reason → `parseReview` null; reversal with reason → audit row carries reason + before/after; teacher with subject reversed → throws reassign-first; `changeUserRole` last-admin demotion throws (seed 2 admins: demote one OK, demote last throws; ban-path guard is Task 5); `changeUserRole` to teacher sets review APPROVED, to student clears it; `deleteBlockers` matrix (one fixture per blocker + bare-enrollment non-blocker); `createAdminSubject` rejects pending/unapproved teacher + bad grade, creates draft + audit; `setSubjectPublished` flips draft→published + audit, no-op when unchanged; `reassignSubjectTeacher` happy path + audit + rejects student target.
- [x] **Step 2: Run** `npm test` → new tests FAIL.
- [x] **Step 3: Implement** `admin-domain.ts` + `access-review.ts` changes. Keep lock order: enrollment reviews lock subject then actor (existing); teacher/role ops lock actor-share then target-update.
- [x] **Step 4: Run** `npm test` → green except baseline failure.

### Task 4: Re-request transitions (onboarding + enrollment)

**Files:**
- Modify: `src/app/onboarding/role/actions.ts`, `src/app/onboarding/role/page.tsx`
- Modify: `src/app/(protected)/student/subjects/actions.ts` (`enrollInSubject`)
- Test: unit tests for `onboardingGate` (Task 2); DB-level guard behavior covered by code inspection against `updateMany` counts (actions need session headers — not unit-importable today; do not build a session harness for this)

**Interfaces:**
- Consumes: `onboardingGate` (Task 2).
- Produces: `chooseRole` — student: `updateMany` where `{id, emailVerified:true, teacherReview: {in:[null,"REJECTED"]}, role: {in:[null,"teacher"]}}` set `{role:"student", teacherReview:null}`; teacher re-request: where `{id, emailVerified:true, teacherReview:"REJECTED"}` set `{teacherReview:"PENDING"}` (role untouched); first-time paths unchanged. Zero-count → redirect back to `/onboarding/role` (no silent success).
- Produces: onboarding page — `parked:"PENDING"` keeps awaiting copy; `REJECTED` renders the choice cards again with neutral copy ("Your teacher request was not approved. You can request again or continue as a student.") — no reason shown (ADR §3 internal-only).
- Produces: `enrollInSubject` — find existing; none → create; `REJECTED` → `updateMany({where:{id, reviewStatus:"REJECTED"}, data:{reviewStatus:"PENDING", enrolledAt:new Date()}})`; `PENDING|APPROVED` → no-op. Published-subject check unchanged.

- [x] **Step 1: Implement** the three files per interfaces (no new tests beyond Task 2's gate matrix; verify `npx tsc --noEmit` clean for these files).
- [x] **Step 2: Run** `npm test` (no regression) + `npx eslint` on touched files.

### Task 5: Auth-layer audit + guards (`src/server/auth/`)

**Files:**
- Create: `src/server/auth/admin-audit-plugin.ts`
- Modify: `src/server/auth/auth.ts` (register plugin after `admin(...)`; add `disabledPaths: ["/admin/set-role"]`; extend `databaseHooks` L191–205)
- Test: create `tests/integration/admin-audit-hooks.test.ts` (register in `package.json`); may be reduced to exported-pure-helper tests if full dispatch harness proves disproportionate — decide at spike, record why

**Interfaces:**
- Produces: `AUDITED_ADMIN_PATHS` (the 10 paths: set-role[disabled], update-user, ban-user, unban-user, remove-user, impersonate-user, stop-impersonating, revoke-user-session, revoke-user-sessions, set-user-password, create-user) and `adminPathToAction(path): AuditAction | null` (pure, exported for tests).
- Produces: plugin `{id:"sbhs-admin-audit", hooks:{before, after}}`:
  - *before* (matcher path ∈ set): resolve actor via `getAuthoritativeSessionFromCtx`; capture target snapshot (`prisma.user.findUnique` select id/email/role/teacherReview/banned) into a `WeakMap` keyed by `ctx.context` (spike first — see Step 1); for `revoke-user-session` resolve `body.token → session.userId`; reject smuggles: `update-user` with `data.role` present → `APIError BAD_REQUEST`; `create-user` with `data.role` in additional fields → same (top-level `role` from the UI dialog is allowed and handled below).
  - *after*: skip if result is `APIError`/non-200 `Response` (reimplement `getEndpointResponse` check); write `AuditEvent` via root prisma (actor from `ctx.context.session.user`, action from map, target from body/returned, before from stash or `null`, after = sanitized returned user/session subset — **never** `newPassword`, tokens, or hashes). For `create-user` returning role `teacher`: also set `teacherReview="APPROVED"` via prisma before writing audit (audited direct grant per ADR §3), after-state includes it. Audit-write failure throws (documented semantics: visible error > silent unaudited change).
- Produces: `databaseHooks.user.update.before(data, ctx)` — only when `ctx.path` is an admin path and `data` touches `role|banned`: normalize comma role via `singleRole` (needs current `teacherReview` — read row by `ctx.body.userId`); last-active-admin guard on demote/ban (throw `APIError`); teacher-with-subjects block on role-away-from-teacher (throw `APIError`). Return `{data}` merged when normalized. Discriminator-check `ctx.path` always (ban internally deletes sessions — no double audit).
- Produces: `databaseHooks.user.delete.before(entity, ctx)` — only `ctx.path==="/admin/remove-user"`: `assertDeletable` (Task 3), throw `APIError` with blocker labels. Self-delete path unaffected.
- Consumes: `disabledPaths` closes HTTP `POST /admin/set-role` (404); server-side `auth.api.setRole` bypass is closed by never calling it (Task 6 forks the UI to `changeUserRole`) + update-hook above as backstop.

- [x] **Step 1: Spike (timebox ~30 min):** minimal test instance (PGlite prisma + `prismaAdapter` + admin plugin + stub audit plugin) dispatched via `auth.api.*` with real session headers — verify: before-hook `ctx.context` stash survives to after-hook, `getAuthoritativeSessionFromCtx` works pre-middleware, db-hook `ctx.path`/`ctx.body.userId` present on ban/set-role paths. Record findings in the test file header comment; fall back to `{before:null}` snapshots if the stash fails.
- [x] **Step 2: Failing tests** for `adminPathToAction` mapping (pure) + dispatch-level cases from the spike: ban writes `USER_BANNED` audit with actor/target; failed ban (non-admin actor) writes **no** audit; set-password audit contains no password material; last-admin ban blocked; remove-user with subject blocked with blocker label; create-user with role teacher ends `teacherReview=APPROVED` + `USER_CREATED` audit.
- [x] **Step 3: Implement** plugin + `auth.ts` wiring exactly per interfaces.
- [x] **Step 4: Run** `npm test` (+ new file) green except baseline.

### Task 6: Admin queries + unified workspace UI

**Files:**
- Create: `src/lib/lms/admin-queries.ts`
- Create: `src/components/lms/admin/admin-section-nav.tsx`, `src/components/lms/admin/review-decision.tsx`, `src/components/lms/admin/subject-forms.tsx`, `src/components/lms/admin/pager.tsx`
- Modify: `src/app/(protected)/admin/layout.tsx`, `src/app/(protected)/admin/page.tsx`, `src/app/(protected)/admin/actions.ts`, `src/app/(protected)/admin/[path]/page.tsx`
- Create: `src/app/(protected)/admin/subjects/page.tsx`, `src/app/(protected)/admin/history/page.tsx`
- Modify: `src/components/dashboard/nav.tsx`, `src/components/layouts/academic-shell.tsx`, `src/components/auth/admin/admin-users.tsx` (rounded→square sweep + set-role fork), `src/components/auth/admin/admin.tsx` (rounded sweep if present)
- Test: none new at UI level (domain covered in Tasks 3/5); typecheck + lint + detector are the gates

**Interfaces:**
- Consumes: Task 3 domain (`reviewAccess`, `changeUserRole`, `createAdminSubject`, `reassignSubjectTeacher`), `formatDateTime`, `GRADE_LEVELS`/`isGradeLevelValue`/`gradeLevelLabel`, `Empty`/`Badge`/`Table`/`Dialog` primitives.
- Produces: `admin-queries.ts` — `PAGE_SIZE = 20`; `teacherQueue({page, status, q})` / `enrollmentQueue({page, status, q})` returning `{rows, total, page, pageCount}` (status filter validated against `ReviewStatus`, default `PENDING`; pending ordered `createdAt/enrolledAt asc`, decided `desc`; `q` = case-insensitive contains on name/email [+ subject title for enrollments]); `pendingCounts()` → `{teachers, enrollments}`; `auditHistory({page, q, action?})` (action validated against `AuditAction` values, `createdAt desc`, q matches actor/target/subject/action); `adminSubjects()` (title, grade, published, teacher name, enrollment count, `createdAt asc` by grade then title); `approvedTeachers()` (effective teachers via `academicRoles` filter over `role:"teacher"` users — post-migration single role).
- Produces: `admin/actions.ts` — `decideAccess` (existing form-post entry, updated to pass `reason`), `decideAccessState(prev, formData)` (`useActionState` twin for dialogs, returns `{error}` via `action-result.ts` pattern), `changeRoleAction(targetId, role)` (plain server action throwing guard errors, for the users-UI fork), `createSubjectState` + `reassignSubjectState` + `setPublishedState` (`useActionState` twins, form-post simple submit for publish). All re-check `academicPageSession(["admin"])`; all `revalidatePath("/home","layout")` on success.
- Produces layout: async `admin/layout.tsx` = academic shell + `AdminSectionNav` (client, `usePathname`, `aria-current="page"`, links Reviews `/admin`, Users `/admin/users`, Subjects `/admin/subjects`, History `/admin/history`; Reviews label carries pending-count badges from `pendingCounts()` queried in layout) — active = exact for `/admin`, prefix otherwise (student-workspace recipe).
- Produces Reviews page: `?queue=teachers|enrollments` (default teachers), each with status chip nav (Pending/Approved/Rejected/All + counts), GET search form (`q`), paged rows oldest-pending-first. Row decision UI (`review-decision.tsx`, client): pending → inline Approve/Reject submit buttons; decided → opposite-direction button opens `Dialog` with required reason `Textarea` + confirm (Register Indigo only on… the dialog's confirm is the primary action on that surface). Teacher-row label shows **name + email** (ADR §2 identity evidence); enrollment rows show student name/email + subject title.
- Produces Subjects page: create form (`WorkflowForm`-style `useActionState`: title `Input`, optional description `Textarea`, grade native `<select>` hand-cloned with Input classes per `assessment-form.tsx` precedent, teacher `<select>` from `approvedTeachers()`), draft note ("Starts as a draft. Publish it here when the assigned teacher's curriculum is ready — students can only request published subjects."); list rows with teacher `<select>` + "Reassign" submit (`reassignSubjectState`), Publish/Unpublish submit (`setSubjectPublished`, no confirm — reversible), and `Badge`s (grade, Draft when unpublished). Empty states via `Empty`.
- Produces History page: GET filters (action `<select>`, `q` search), `Table` rows: `formatDateTime(createdAt)`, actor, action label (humanized enum), target, subject, reason (admin-only surface), before→after summary truncated. Pager: prev/next `Link`s preserving params + `tabular-nums` range text (no shared pager exists — `pager.tsx` is new, link-based, params-preserving).
- Produces Users fork: in `admin-users.tsx` profile submit (~L1132–1142, read before editing): replace role mutation with `await changeRoleAction(userId, newRole)` when role changed (sequentially, then profile `updateUser` mutation as before); errors surface via the component's existing error rendering. Sweep `rounded-lg|rounded-md|rounded-xl|rounded-sm` → `rounded-none` in `admin-users.tsx`/`admin.tsx` only (leave `rounded-full` avatars/switch per DESIGN exceptions); delete inner shell/header block in `admin/[path]/page.tsx` L57–75 (keep `HydrationBoundary`, `Admin`, gating).
- Produces nav: `DashboardNav` gains `showAdmin` prop (mirror `showTeaching`); `academic-shell.tsx` passes `roles.includes("admin")`; link `{href:"/admin", label:"Administration"}` after Teaching.

- [x] **Step 0 (impeccable):** append `## Direction contract` to the surface brief (THESIS/OWN-WORLD/STORY/FIRST VIEWPORT/FORM with `seed: none (pinned)` + quoted pin from brief §3/DESIGN.md "Class Register" + FINISH verbatim line); re-read brief; read `reference/craft-floor.md` immediately before first UI edit. Operate/code-led, established world — no concept roll.
- [x] **Step 1:** `admin-queries.ts` + `pager.tsx` + section nav + layout (counts) + nav link. Typecheck.
- [x] **Step 2:** Reviews page + `review-decision.tsx` + actions wiring.
- [x] **Step 3:** Subjects page + forms; History page.
- [x] **Step 4:** Users fork + rounded sweep + `[path]` shell removal.
- [x] **Step 5:** `npx tsc --noEmit`, `npx eslint` on touched files, `npm test` (no regression), impeccable `detect` on changed UI files (fix mechanical findings). Screenshots only if a disposable DB + seeded admin session is available locally — **never** against configured remote DB; otherwise record as deferred-to-finish-review explicitly.

### Task 7: Docs — specs, ADR resolutions, PROGRESS

**Files:**
- Modify: `docs/specifications/academic-workflows.md` (ACC-02 L74, ACC-03 L75, ACC-04 L76; stale `/dashboard/admin` L39)
- Modify: `docs/architecture/overview.md` (route-map `/dashboard/admin` row L63; `AccessDecision` rows L94/L101/L112/L135 → AuditEvent + legacy note), `docs/deployment/operations.md` (L213 `/dashboard/admin`)
- Modify: `docs/decisions/0001-unified-admin-domain-model.md` (mark OPEN-1…4 resolved → brief §7; Status note "Implemented 2026-12-10" only after Task 6 lands)
- Modify: `PROGRESS.md` (dated entry `2026-12-10 — unified admin workspace (ADR 0001)` + last-updated line), `ROADMAP.md` (L37 stale path)
- Leave: `docs/user-manual/login-flowchart.html` (archived per `docs/README.md`), `src/proxy.ts` matcher (functional legacy redirect)

- [x] **Step 1:** ACC-02 add re-request (rejected teacher may re-apply or choose Student); ACC-03 rewrite: single role, approval assigns `teacher` + APPROVED, reversal needs confirmation+reason and reassign-first, decisions append `AuditEvent` (legacy `AccessDecision` copied once, frozen), update Sources/Tests columns to final file/test names; ACC-04: rejected enrollment re-request returns to PENDING (amend "never change an existing decision" → "never changes a PENDING/APPROVED decision silently; REJECTED re-requests reset to PENDING").
- [x] **Step 2:** Fix the three `/dashboard/admin` references + PROGRESS/ROADMAP entries; ADR open-details section → resolved with brief pointer; PROGRESS dated entry with honest verification ledger (what ran, what was deferred — screenshots/disposable-DB build if applicable).

### Task 8: Verification + finish review

- [x] **Step 1:** `npx prisma validate`, `npm test` (expect: baseline 1 pre-existing fail only), `npx tsc --noEmit`, `npx eslint` touched files. `npm run build` **only** if a disposable local Postgres is available (it runs `migrate deploy` against `DATABASE_URL` — remote configured DB is forbidden); otherwise `npx next build` alone may be attempted and its result reported literally.
- [x] **Step 2:** Impeccable detector over changed UI (`detect --json` on changed targets); fix mechanical findings once.
- [x] **Step 3:** Fresh finish-reviewer subagent (no forked history) with: original request, confirmed answers, brief + direction contract, changed-file list, detector findings, explicit note that screenshots were deferred (no disposable DB) or paths if captured. Act on disposition (fix batch → re-review verdict pass; one correction round in this session).
- [x] **Step 4:** Report honestly: verdict at its scope, test counts, deferred items (screenshots, production build, concurrency postgres suite not run without local PG).

## Self-Review

1. **Spec coverage:** ADR §1 one shell/nav/subjects → Task 6; §2 single role/everyday admin/identity/reassign-first → Tasks 1–3, 6; §3 audited path/reversal/re-request/internal reasons → Tasks 3–6; §4 kept powers/guarded delete → Tasks 3, 5, 6; §5 unified audit/Manila/searchable → Tasks 1, 3, 5, 6; §6 bootstrap/last-admin → Tasks 3, 5 (+ `set-role.ts` untouched); §7 paged pending-first no-bulk → Task 6. Brief OPEN-1…4 → Tasks 1 (OPEN-3, OPEN-1 SQL), 2 (OPEN-1 runtime), 3 (OPEN-4, OPEN-2), 6 (OPEN-2 UI). Docs §Consequences-5 → Task 7. No gaps found.
2. **Step scan:** Steps name exact files/signatures; the two determined algorithms (copy SQL, PL/pgSQL normalization) are sketched in Task 1 because no interface expresses them. The Task 5 spike is a genuine unknown with a named fallback, not a TBD.
3. **Type consistency:** `AuditEvent` fields, `AuditAction` values, `writeAuditEvent` shape, `changeUserRole`/`createAdminSubject`/`reassignSubjectTeacher`/`deleteBlockers` names and `AccessReview.reason` are used identically across Tasks 3/5/6. `singleRole` (Task 2) is the runtime mirror of the Task 1 SQL rule. `adminPathToAction` (Task 5) is the only place path→action mapping lives.
4. **Review Focus:** (1) last-admin race → Task 3 lock + Task 5 db-hook, tests both; (2) smuggle paths → Task 5 before-hook rejection + update-hook normalization, dispatch tests; (3) reversal orphaning → Task 3 integration test; (4) delete cascade → Task 3 `deleteBlockers` matrix + Task 5 delete hook test; (5) failed-endpoint audit/secrets → Task 5 after-hook skip rule + no-secret-fields test; (6) legacy migration → Task 1 replay + OPEN-1 unit table (Task 2). All six have owning tests.
5. **Proportion:** plan is long because the ADR spans schema, domain, auth hooks, four UI sections, and docs; no task body is transcribed beyond signatures and the two SQL algorithms.
