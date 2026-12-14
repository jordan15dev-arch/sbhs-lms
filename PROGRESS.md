# SBSH-LMS progress

Last documentation update: **2026-12-14** (Phase 3 visual hierarchy and component consistency on `feat/unified-admin`: F5/F6/F8/F20 implemented and committed, suites re-run — see the 2026-12-14 log entry). Unified-admin migrations 11/12 remain undeployed in current production.

This file records evidence, not intentions. Status labels:

`Implemented` · `Automatically verified` · `Deployed` · `Manually verified` · `Pending operational configuration` · `Planned` · `Known limitation`

“Deployed” refers to application revision `2274bb9`. Automated tests recorded here were **not rerun** during the documentation alignment; the results are the last recorded evidence. **Superseding note (2026-12-13):** current production is revision `fc6c942` (deployment `dpl_GcFqGsDoUi8YarmSx5WDHvBQkTH1`) on the December 8 recovery database migrated to the 10-migration `fc6c942` schema — see the 2026-12-13 log entry and `docs/deployment/recovery-2026-12-13-p3005.md`.

## Current status

| Priority | Implementation | Automated verification | Deployed | Manual verification |
| --- | --- | --- | --- | --- |
| 1 — Academic access and approval | Implemented | 34/34 regression suite includes access review | Yes, `2274bb9` | No production workflow recorded |
| 2 — Submission reliability and deadlines | Implemented | Regression and PostgreSQL suites | Yes, `2274bb9` | No recorded browser walkthrough |
| 3 — Finalization and snapshots | Implemented | 51/51 PostgreSQL suite | Yes, `2274bb9` | No recorded browser walkthrough |
| 4 — Grade 10 workflow and exams | Implemented | 51/51 PostgreSQL suite | Yes, `2274bb9` | No recorded browser walkthrough |
| 5 — Reporting and performance | Not started | — | — | — |

**Operational state remains pending:** the last recorded database review left teacher and enrollment requests awaiting an administrator; seeded Grade 10 subjects still need explicit designation and slot mapping; browser UAT is not signed off. The production health endpoint `https://sbhs-lms-six.vercel.app/api/auth/ok` returned `{"ok":true}` on 2026-12-09. That confirms reachability only, not the serving commit, sign-in, email delivery or UAT.

## Verification ledger

| Recorded | Check | Recorded result |
| --- | --- | --- |
| Before 2026-12-08 | Regression baseline before hardening | 25/25 passed |
| 2026-12-08 (commit `78c920d`) | Access review implementation | 32/32 passed; TypeScript, targeted ESLint and Prisma validation passed |
| Before 2026-12-09 (commit `9455cf5`) | Submission integrity and Manila deadlines | 34/34 passed with the process timezone set to `America/New_York`; TypeScript and Prisma validation passed |
| Before 2026-12-09 (commit `9455cf5`) | Priority 3 finalization | 34/34 regression; PostgreSQL 18: 32 subtests passed (33/33 including their parent) |
| Before 2026-12-09 (commit `9455cf5`) | Priority 4 workflow | 34/34 regression; 51/51 PostgreSQL 18 subtests; TypeScript, targeted ESLint, Prisma validation and a production build against a disposable database passed |
| 2026-12-09 | Production build and deployment | Build passed against a disposable database; deployment reached `https://sbhs-lms-six.vercel.app` |

The original log did not date each run; the dates shown are the associated commits. The commands are documented in [docs/deployment/operations.md](docs/deployment/operations.md). Concurrent browser workflows, live Google OAuth and live email delivery were not exercised.

## Revision and deployment record

| Revision | Date | Scope |
| --- | --- | --- |
| `78c920d` | 2026-12-08 | Academic access review system for teacher onboarding and subject enrollment. |
| `9455cf5` | 2026-12-09 | Priorities 1–4 complete; UAT preparation. |
| `1e23626` | 2026-12-09 | Merge of `origin/main` Prisma Cloud setup; no migration file changed. |
| `2274bb9` | 2026-12-09 | **Application revision promoted to production.** Adds the preview migration guard. |
| `2258764` | 2026-12-09 | **Documentation commit** recording the deployment. It did not change application behavior. |
| `fc6c942` (redeployed) | 2026-12-13 | **Production recovery cutover.** After the 2026-12-12 credential loss (original DB unreachable; wrong-database credential then caused P3005), production was restored from the Dec 8 dump into a dedicated recovery DB, migrated to this revision's 10 migrations, sessions wiped, and this revision redeployed unchanged (build: "No pending migrations"). Dec 10 DB preserved untouched as fallback. Full record: `docs/deployment/recovery-2026-12-13-p3005.md`. |

At the start of this documentation update, local `HEAD` and remote `main` were both `2258764`; the new documentation changes are uncommitted. Production deploys from `main`. The custom-domain hostname is configured in Vercel but is not recorded in this repository, so it was not verified here.

## Dated implementation log

### 2026-12-13 — Production recovery (credential loss + P3005) and hardening Phase 0

- **Outage:** from 2026-12-12T21:37Z the production `DATABASE_URL` credential was rejected by the Prisma Postgres proxy ("credentials are incorrect"); sessions/sign-in failed behind `src/app/error.tsx`. No deployment or Vercel env change preceded it; the original database's credential (or the database) was removed Prisma-side. A replacement credential generated for the wrong database (the `cloud/` Course DB) then failed builds with P3005 (non-empty schema, no migration history).
- **Recovery:** December 10 state restored into `sbhs-lms-prod` (preserved fallback: User 6, AccessDecision 24, content tables empty, 10 migrations), and — per owner preference — the December 8 dump restored into a separate recovery database and migrated with exactly the 5 pending `fc6c942` migrations (no destructive operations; teachers/enrollments reset to PENDING by design). All pre-existing record counts preserved (User 21, Subject 9, Module 12, Lesson 38, Enrollment 13, Assessment 15, Submission 5, TermGrade 2, 1 finalized term); sessions/verification wiped at cutover. Production cut over to the Dec 8 recovery DB at `fc6c942`; owner manually confirmed existing accounts recovered. Backups + hashes: `docs/deployment/recovery-2026-12-13-p3005.md`.
- **Verified current production state:** schema = `fc6c942` 10 migrations (`prisma migrate status` up to date); roles student 8 / teacher 6 / admin 4 / no-role 3 (verified 7, banned 0); teacherReview PENDING 6; enrollments PENDING 13 awaiting admin re-approval; subjects 9 (8 published, all `GRADE_10`, none junior-high-designated yet). Unified-admin migrations 11/12 are **not** in current production (they exist only in the unreachable original DB's Dec 10 history; the preserved `sbhs-lms-prod` restore predates them at 10 migrations) and remain deferred until hardening completes.
- **Hardening:** roadmap approved 2026-12-13 (`docs/deployment/hardening-roadmap-2026-12-13.md`); Phase 0 executed (database inventory, `database-recovery` skill, AGENTS.md database-safety rules, this entry). Phase 1 (automated encrypted daily backups) is planned in `docs/superpowers/plans/2026-12-13-daily-backups.md` and not yet implemented.

### 2026-12-14 — Phase 3 visual hierarchy and component consistency (F5/F6/F8/F20)

- **Decisions:** owner-approved D1-A (neutral navigation selection; indigo only for committing actions), D2-A (labelled pending counts; status-chip counts removed from the UI only — queries untouched), D3-A (explicit Manage buttons; Impersonate surfaced in Security), D4-A (badge standardisation on existing tokens + DESIGN.md mapping note), D5-A (shared shell greeting unchanged), D6 modified-B (strong ring-2/outline focus preserved everywhere; standardised with existing tokens without weakening). Historical baseline is the original Impeccable critique snapshot (latest-target lookup no longer resolves after Phases 1–2); no new full critique was run, per instruction.
- **F5+F6 (`8242a8a`):** section/status selection is now neutral mist fill + medium weight (never indigo; inactive hover one step lighter than selected), queue selector became underline tabs, and both now sit with search in one flex-wrap toolbar with DOM/tab order and every href unchanged. Pending numbers are explicit everywhere (“Reviews · N pending”, “Teacher requests (N pending)”); the duplicated default-view count is gone. Reversal dialog-openers are outline (they commit nothing); pending-row Approve, Create User/subject, and dialog confirms keep the single indigo voice. Extracted `nav-chip.ts` chrome class (3 former copies), keeping the strong ring-2 focus.
- **F8 (`a0d6459`):** Users gains an Actions column with an explicit outline Manage button per row (`aria-label` names the person); row-click, pointer cursor, name-as-link, and invalid row `aria-selected` removed (name is plain text); skeleton/empty-state column spans updated; the outer bordered table wrapper removed so focus rings cannot be clipped. Impersonate moved from the one-item `⋯` menu into the Security section as a labelled button with its Phase 2 disabled-reason hint inline (menu + imports deleted); the inspector's duplicated Account-information status badge removed. Focus returns to the correct Manage button 150 ms after the inspector closes, falling back to the Users heading when that user is no longer on the visible page (e.g. after deletion).
- **F20 (`a3215ca`):** shared `status-badge.tsx` components enforce the D4 mapping at all sites (outline facts/statuses, secondary Active/Draft, destructive-tint Banned) with text always carrying meaning; the duplicated native-select class (2 copies, 4 selects) extracted to `select-class.ts`; `WorkflowForm` gained an optional `buttonVariant` (Admin subject row actions outline; teacher curriculum panel defaults byte-identical); SortButton and text links (Clear, Sign Out, DashboardNav) gained strong themed `focus-visible` styles. Shared `src/components/ui` primitives, tokens, routes, and the shell greeting are untouched.
- **Verification:** `tsc --noEmit` clean; `prisma validate` valid; scoped ESLint on touched files 0 errors (1 pre-existing warning in the untouched profile-form effect; full-repo lint debt unchanged and excluded per scope); `npm test` **46 pass / 1 fail** — sole failure remains the pre-existing reset-password SBHS/SBSH subject string, baseline re-confirmed pre-change this session; PostgreSQL concurrency suite **51/51** on a disposable trust-auth UTF-8 cluster (created, run, stopped, and deleted; no production/recovered database touched); Impeccable detector `[]` over all Phase 3 files (layout scope also `[]` at baseline). **Browser/visual verification not run:** `impeccable shot` was assessed and captures a URL only — it cannot carry an authenticated admin session or drive the sign-in form, and the repo has no browser harness — so the dashboard was not rendered. Manual UAT still pending on a disposable DB with synthetic accounts: squint hierarchy, narrow-width/200%-zoom toolbar and table, keyboard-only walk incl. Manage focus-return and heading fallback after delete, screen-reader spot-check of pending labels/Manage labels/`aria-current`. No visual or WCAG claim is made from source inspection.
- **Compatibility/scope:** production unchanged (`fc6c942`, 10 migrations); Phase 1 safeguards (combined-save atomicity, canonical grants, delete preflight) and Phase 2 patterns (decision focus-advance selector unchanged, aria-sort, disabled-action reasons, ban validation) preserved by diff review plus the unchanged suites. Next on approval: execute the manual browser checklist, then Phase 4 planning (not started; no full critique run during Phase 3).

### 2026-12-14 — Phase 2 feedback and accessibility (F4/F7/F13/F14/F17/F18/F21)

- **F4+F17 (`a64e63e`):** named Sonner success announcements only after server-confirmed commits (deduped by operation id; installed Sonner verified to expose a polite live region, so no parallel announcer), focus advances to the next pending row or the queue heading (incl. empty-queue), reversal dialog names the person+decision, reason is controlled (preserved on failure) with discard confirmation.
- **F7+F18 (`59d565c`):** shell greeting demoted to a paragraph and missing page `<h1>`s added by tag-promotion only (teacher pages; redirect-only subject page needs none) — exactly one `<h1>` per shell page; `DashboardNav` labelled with `aria-current`; visible reasons for impersonate/self-role/save/subject-create disabled states. No visual redesign.
- **F13+F14 (`600d7a7`):** ban-duration parsing extracted to `src/lib/lms/admin-ban.ts` (blank = permanent ban preserved) with inline `aria-describedby`-linked validation; new admin `loading.tsx` skeleton with status semantics; `aria-busy` + sr-only status on Users table/detail skeletons. New unit tests (5) cover blank/valid/zero/negative/decimal/non-numeric/huge durations.
- **F21 (`b877ae5`):** `aria-sort` on sortable Users headers; sort buttons carry sr-only direction text and aria-hidden arrows. Sorting behavior unchanged.
- **Verification:** `tsc --noEmit` clean; `prisma validate` valid; scoped ESLint 0 errors (1 pre-existing warning in an untouched effect; full-repo lint debt unchanged); `npm test` **46 pass / 1 fail** (47 total incl. +5 admin-ban tests; sole failure remains the pre-existing reset-password SBHS/SBSH string, baseline-confirmed); PostgreSQL concurrency suite **51/51** on a disposable UTF-8 cluster (deleted after; no recovered/production DB touched). No component/browser harness exists in-repo, so UI-state logic is verified by types/lint/source review plus the unit/integration suites — **manual UAT still pending**: keyboard-only queue walk incl. last-item focus, reversal discard flow, ban validation, 200% zoom, screen-reader spot-check — on a disposable DB with synthetic accounts only. No WCAG conformance claim is made from source inspection.
- **Compatibility/scope:** production unchanged (`fc6c942`, 10 migrations); Phase 1 safeguards intact (combined-save atomicity, canonical grants, delete preflight all re-verified by unchanged suites). Communication preferences (two-level reporting) recorded in AGENTS.md in the same docs commit. Next on approval: Phase 3 (navigation, hierarchy, layout, consistency).

### 2026-12-14 — Phase 1 functional integrity (F1–F3) implemented and verified

- **F1 (`a1ceaa3`):** Users-inspector Save is one domain transaction (`updateAdminUserProfile`): shared `applyRoleTransition` extracted from `changeUserRole` (same lock order/guards/audit), allowlisted profile fields, `USER_UPDATED`/`ROLE_CHANGED` audits in the same tx, no-op saves write nothing. Regression cases prove both-direction rollback (role-guard refusal and duplicate-email profile failure), stale-role rejection, audit-write-failure rollback (proxy-injected), unauthorized actor, and concurrent-save consistency.
- **F2 (`bcf61dc`):** canonical authority grants only — Create User is Student-only in UI (consequence copy added) and server (plugin before-hook rejects any non-student top-level role in scalar/array/invalid forms; DB create-hook backstop; auto-approve after-hook removed). `data.role` smuggle rejection, disabled `/admin/set-role`, Reviews approval, and domain promotions unchanged; bootstrap `scripts/set-role.ts` exception untouched.
- **F3 (`f3645d6`):** guarded-delete preflight (`getDeleteBlockersAction`, admin-only, read-only) drives all dialog states — checking (confirm disabled), blocked (named blockers, Delete disabled, “Ban instead” in place), preflight-failed (retry, still disabled), permitted (consequence copy), in-progress, and server-rejection race (Ban steering appears). Server-side blocker revalidation at delete time unchanged.
- **Verification (isolated DBs only; no recovered/production DB touched):** `tsc --noEmit` clean; `prisma validate` valid; scoped ESLint on unified-admin files 0 errors (1 pre-existing warning in an untouched effect; full-repo lint debt remains the pre-existing copied-component set); `npm test` **41 pass / 1 fail** — sole failure identical to pre-implementation baseline (`reset-password.test.ts` SBHS/SBSH subject string, confirmed by isolated rerun 3 pass/1 fail); PostgreSQL concurrency suite **51/51** on a disposable UTF-8 cluster created for the run and deleted after. Cumulative Phase 1 diff (`e3a499c..HEAD`, 6 files) reviewed: no authorization bypass, transaction inconsistency, duplicate audit, or unintended change introduced.
- **Compatibility:** unchanged — production remains `fc6c942` on the Dec 8 recovery DB (10 migrations); this branch requires migrations 11/12 at its own future deploy. Hardening Phases 1–7 remain deferred (Phase 1 backups planned, not implemented). Next on approval: Phase 2 (feedback, accessibility, loading states, error recovery).

### 2026-12-13 — Unified-admin checkpoint on `feat/unified-admin` (not merged)

- **Branch/commits:** `feat/unified-admin` (base `291e26c`, predates `fc6c942` merge) — `2b8275d` Phase 0 docs/recovery skill, `eb83587` unified-admin checkpoint, plus this documentation commit. Not pushed or merged in this checkpoint; production (`fc6c942`, 10 migrations) unchanged and incompatible with this code until migrations 11/12 deploy together with it.
- **Implemented (checkpoint scope):** `AuditEvent`/`AuditAction` schema + migrations `20261210140000` (one-time AccessDecision copy; legacy table frozen) and `20261210140100` (single-role normalization); audited domain transactions (role changes with last-admin advisory lock + reassign-first guards, subject create/reassign/publish, guarded delete blockers in `src/lib/lms/admin-domain.ts`); Better Auth audit plugin + database-hook guards (`src/server/auth/admin-audit-plugin.ts`, `/admin/set-role` disabled); admin UI shell (Reviews/Users/Subjects/History, paged queues, reversal dialogs, subject forms); onboarding single-role flow (rejected teachers may re-apply or choose Student).
- **Verification (2026-12-13, isolated DBs only):** `tsc --noEmit` clean; `prisma validate` valid; scoped ESLint on unified-admin files clean (full-repo lint: 62 pre-existing problems in copied Better Auth UI components, unchanged); `npm test` **41 pass / 1 fail** — the sole failure is the pre-existing `reset-password.test.ts` "SBSH" vs "SBHS" subject-string mismatch (same as Dec 10 baseline); PostgreSQL concurrency suite **51/51** on a disposable UTF-8 cluster (created for the run, deleted after). Neither recovered production/fallback database was used or written.
- **Known issues / remaining:** (1) fix the one-line reset-password test expectation; (2) branch base predates `fc6c942` — integration requires merge/rebase onto current `main` with conflict review (auth/curriculum overlap possible) and re-test on the merged tree; (3) browser UAT of admin UI not run (no authenticated-session screenshot tooling; Dec 10 record) — manual walkthrough needed; (4) full-repo lint debt in copied auth UI components; (5) `skills-lock.json` not updated for the local `database-recovery` skill (no fabricated hash — regenerate via skills CLI if the team uses it); (6) production re-approvals pending (6 teachers, 13 enrollments PENDING in current prod DB) are operational, not code.
- **Deferred:** hardening Phases 1–7 (roadmap approved, Phase 0 done, Phase 1 planned in `docs/superpowers/plans/2026-12-13-daily-backups.md` but not implemented); unified-admin deployment until hardening + merge readiness reviewed.

### 2026-12-10 — Unified admin workspace (ADR 0001)

- **Decision record:** `docs/decisions/0001-unified-admin-domain-model.md` + `docs/glossary.md` (grilling session; surface brief `.impeccable/surfaces/src-app-protected-admin-page-tsx.md`, confirmed).
- **Schema:** migrations `20261210140000_unified_audit_event` (`AuditEvent` + one-time copy of `AccessDecision`; legacy table frozen) and `20261210140100_single_role_users` (legacy comma roles normalized: admin > approved-teacher > student > first parseable; `teacherReview` cleared unless teacher survives). Both replay cleanly from empty in the PGlite integration suites. **Applied to the configured persistent database on 2026-12-10** via manual `prisma migrate deploy` after a verified `pg_dump` backup (custom format, restore listing readable); pre-checks: 6 users, 24 `AccessDecision` rows, 0 comma-separated roles (normalization no-op on current data); post-checks: 24 `AuditEvent` rows copied, legacy table intact, 12/12 migrations applied. Application code is **not yet deployed** — production still runs the pre-ADR revision until the next deploy.
- **Domain:** `reviewAccess` assigns the single `teacher` role (never appends), requires an internal reason to reverse a decision, and refuses to reverse a teacher who still owns subjects. New audited operations in `src/lib/lms/admin-domain.ts`: role changes (last-active-admin lock, reassign-first, optimistic guard), subject create (draft, approved teacher)/reassign/publish, guarded-delete blockers. Re-requests shipped: rejected teacher applicants may re-apply or choose Student; rejected enrollments return to `PENDING`.
- **Auth layer:** `src/server/auth/admin-audit-plugin.ts` audits ban/unban, impersonate/stop, session revoke, password set, user create/update/delete via Better Auth hooks; database-hook guards enforce single-role normalization, last-admin, reassign-first, and guarded delete. `/admin/set-role` is disabled; the Users UI forks role changes to the audited domain action. Failed endpoint calls write no audit row; passwords/tokens are never logged.
- **UI:** one `/admin` shell with Reviews | Users | Subjects | History (pending counts in nav), paged pending-first queues with search/status filters and reversal dialogs, subject creation/assignment/publish, Manila-formatted audit history, Administration link in the main nav, double shell on `/admin/users` removed, copied users UI swept to square corners.
- **Verification (this change):** `npm test` 41 pass / 1 fail — the failure is the pre-existing `reset-password.test.ts` subject-string mismatch (“SBHS” vs “SBSH”), present before this change. `tsc --noEmit` clean; ESLint 0 errors on touched files (4 pre-existing warnings in the copied users component); impeccable detector `[]`. Production `next build` passed against a disposable PGlite database (all 12 migrations applied over the `pg` driver — Prisma CLI’s engine cannot connect to a PGlite socket server, so the `migrate deploy` step itself was exercised only via the same SQL replay in the integration suites; the configured remote `DATABASE_URL` was never used). A disposable local PostgreSQL 18 cluster (created for this verification, then removed) additionally proved: real-engine `prisma migrate deploy` applies all 12 migrations; concurrent cross-admin ban/demote races serialize on the admin advisory lock (exactly one winner, one active admin preserved, exactly one `USER_BANNED` audit row); and the PostgreSQL concurrency suite passed 51/51 (`npm run test:postgres`) with the advisory-lock-first review path. **Not run:** browser screenshots/UAT (the screenshot tool cannot carry an authenticated session, so visual verification is deferred to UAT). Finish review: initial disposition `fix` (five material fixes) → verdict pass scored four resolved and the atomicity fix partial under PGlite’s single-session socket server; the residual was then closed by the real-PostgreSQL proof above plus snapshot-after-lock ordering and bounded lock waits.

### 2026-12-09 — deployment and preview safety

- Pushed the development branch and fast-forwarded `main` from `bec6ce0` to `2274bb9`; no force-push and no protection bypass.
- The public deployment answers at `https://sbhs-lms-six.vercel.app`.
- `npm run build` now runs `prisma generate`, `node scripts/migrate-deploy.mjs`, then `next build`.
- `scripts/migrate-deploy.mjs` skips `prisma migrate deploy` when `VERCEL_ENV=preview`, unless `ALLOW_PREVIEW_MIGRATIONS=true`. This prevents a preview deployment from migrating the production database. It logs the target host and database, never credentials.
- A `.gitattributes` rule (`prisma/migrations/** -text`) keeps migration line endings stable on Windows.
- Verified on disposable PostgreSQL: the preview path skipped an empty database, the normal path applied 8/8 migrations, and build, TypeScript, Prisma validation and 34/34 tests passed.
- `.gitignore` also excludes database dumps, archives, `.bak` files and local logs. `.env.example` documents every required variable without values.
- The `prisma-deploy` GitHub workflow provisions the separate Prisma Cloud service database and builds the app with a throwaway `localhost` URL. It never reads `DATABASE_URL`, never runs `prisma migrate deploy`, and is not the application deployment path.

### 2026-12-09 — Priority 4 verification

- 34/34 regression tests and 51/51 PostgreSQL 18 subtests passed.
- PostgreSQL coverage included all three terms; the legacy migration fixture; module and type constraints; cross-module and cross-term mapping; duplicate mapping; schedule bounds; inclusive opening and cutoff instants; pending enrollment; a non-owner manager; draft deletion; two concurrent first starts; marker rollback when a draft insert fails; instruction preservation; stale-form rejection; and both commit orders for withdrawal against start, draft, submit and finalization.
- TypeScript, targeted ESLint, Prisma validation and a production build (`prisma migrate deploy` plus `next build`) against a disposable database passed.
- **Build status:** the production build must not be pointed at the persistent database without a fresh backup.

### 2026-12-08–09 — Priorities 1–4 implementation

- **Access:** teacher onboarding and subject enrollment now create review requests. Administrators approve, reject or reverse decisions at `/dashboard/admin`; each decision and its history are saved together. Academic reads and actions use current server-side roles, verified email and an approved enrollment regardless of sign-in provider.
- **Migration:** `20261208000000_academic_access_review` marks existing Teacher roles and enrollments pending. It retains accounts, Admin roles, submissions and grades. Tested on disposable PostgreSQL (PGlite) only.
- **Submission integrity:** assessments take an optional `acceptUntil` hard cutoff, validated as not earlier than `dueAt`. With no cutoff, late work is accepted until finalization. A cutoff equal to the due date is a strict deadline; a later cutoff is a grace period. The first confirmed submission wins; repeat submissions return `already-submitted` without changing answers, timestamp or grade, and drafts cannot overwrite confirmed work.
- **Priority 2 review:** confirmed retries check enrollment and acknowledge stored work before enforcing cutoff or finalization. Writes hold a shared enrollment lock through commit; conflicting inserts retry in a fresh transaction. The inclusive grace cutoff still counts as late.
- **Deadline timezone:** teachers enter due dates and cutoffs in Philippine Standard Time (UTC+8); students see stored deadlines in `Asia/Manila` with the timezone labeled. Storage and enforcement remain UTC. All 34 regression tests passed with the process timezone set to `America/New_York`, including millisecond round-trips and an inclusive cutoff at Manila midnight on New Year's Day.
- **Finalization:** academic writes and finalization use explicit PostgreSQL row locks at `READ COMMITTED` through `src/lib/lms/term-write.ts`, replacing the previous serializable-only check. Lock order is term, subject, actor, then academic rows. Serialization and deadlock errors retry in a fresh transaction that repeats authorization and state checks. Legacy lesson progress coordinates on the subject without creating term records.
- **Snapshot accuracy:** finalization reads weights, assessments, per-assessment/student scores and approved enrollment in the same transaction as the finalization marker and snapshot inserts. `computeFinal` is unchanged. Pending submissions block finalization. Duplicate snapshot inserts fail and roll back; existing snapshots are never overwritten.
- **Priority 3 verification:** PostgreSQL 18 passed independent-connection and observed-lock-queue tests. Both orderings covered grading, submission, drafts, assessment/module/lesson creation and edits, lesson progress, weights, roster decisions and competing finalizers. Also checked distinct, missing and zero scores, post-finalization retries, snapshot rollback, stale manager authority and fresh-transaction retry after a forced serialization failure. Assessment deletion has no application entry point.
- **Grade 10 workflow:** `Subject.grade10Workflow` is set only by an explicit manager action; no title or position inference. Each term tracks module slots 1–18 (a database trigger rejects other positions and `createModule` fills the lowest free slot) and six typed component slots per module (Term Activity, Learning Material, Analysis & Application, Generalization, Evaluation, Assignment) with published and required flags. Completion counts only lesson reads and `SUBMITTED`/`GRADED` submissions for published, required slots, keyed per lesson and assessment so duplicate mappings cannot inflate it; ungraded zeroes count and drafts do not.
- **Exam eligibility:** `src/lib/lms/curriculum.ts` is the single server-side check, used by the student assessment read and by draft, start and submit writes inside `withTermTransaction`. Teachers confirm readiness explicitly; mapping, publication, required-flag or exam-schedule changes clear it and bump a revision, so a stale form is rejected. The lock explains itself: attempt used, finalized term, closed window, opening time (inclusive), missing readiness, incomplete curriculum, or incomplete components. List queries no longer select the exam body; it is disclosed only after an explicit start while still eligible.
- **Start lock:** `startExam` creates a draft that does not consume the attempt and records `SubjectTerm.examStartedAt` in the same transaction. `assertNotStarted` checks that marker as well as term-exam submission rows, so deleting or resetting a draft cannot reopen mappings, flags or the schedule. Concurrent first starts keep the earliest marker, and a failed draft insert rolls the marker back. Confirmed retries stay read-only. The term page prefills exam instructions so saving its form cannot erase them; an update that omits `instructions` keeps the stored body, and a stale `updatedAt` token is refused rather than overwriting a newer edit.
- **Migration:** `20261208020000_grade10_workflow` adds nullable or defaulted columns, the `ComponentKind` enum, `CurriculumSlot` with composite keys and the position trigger. A term holding a module at position 19 and an existing grade snapshot migrates unchanged; no subject is designated and no slot is inferred.

### 2026-12-08 — Persistent database migration and auth outage (resolved)

- Every authentication request failed with `internal_server_error`. The generated Prisma client expected `User.teacherReview` while the persistent database still stopped at `20261205000000_add_terms_assessments_grading`. Better Auth's adapter reads the whole user row, so PostgreSQL rejected the query (`P2022: The column User.teacherReview does not exist`). No application-code defect was found.
- `DATABASE_URL` is the only database variable the app and `prisma.config.ts` read. `PRISMA_DATABASE_URL` and `POSTGRES_URL` point to an unrelated, older Prisma Postgres database and are unused.
- A `pg_dump` custom-format backup was taken and proven restorable into a throwaway cluster with matching counts and grade digest. `prisma migrate deploy` then applied the three pending migrations; Prisma Client was regenerated and `migrate status` reported 8/8 applied.
- Post-migration columns exist: `User.teacherReview`, `Enrollment.reviewStatus`, `Assessment.acceptUntil`, `Subject.grade10Workflow`, the four `SubjectTerm` workflow columns, `ComponentKind` and `CurriculumSlot`.
- Record counts were unchanged: 21 users, 13 enrollments, 27 terms, 12 modules, 38 lessons, 15 assessments, 5 submissions, 2 term grades. The `TermGrade` digest matched the pre-migration baseline, so historical snapshots were intact.
- Authentication then returned `401 INVALID_EMAIL_OR_PASSWORD` for bad credentials instead of `internal_server_error`, and admin dashboard queries succeeded.
- As designed, 6 teacher accounts and all 13 enrollments remained `PENDING`; no decision was recorded.

### 2026-12-04 — Approved design and implementation plan

- Milestone 1 design approved: the complete author → submit → grade → provisional grade → finalize loop on Science 10, reusable for other Grade 10 subjects.
- The original design and plan are archived at [docs/superpowers/specs/2026-12-04-student-dashboard-lms-design.md](docs/superpowers/specs/2026-12-04-student-dashboard-lms-design.md) and [docs/superpowers/plans/2026-12-04-student-dashboard-lms-plan.md](docs/superpowers/plans/2026-12-04-student-dashboard-lms-plan.md). Several rules were later hardened; use the current [workflow specification](docs/specifications/academic-workflows.md).

## Migration history

| Migration | Purpose |
| --- | --- |
| `20261126165943_init` | Initial Better Auth and LMS tables. |
| `20261127163828_add_user_roles` | User roles. |
| `20261201155549_add_course_models` | Course, module, lesson, enrollment, progress. |
| `20261202000000_rename_course_to_subject` | Rename Course to Subject. |
| `20261205000000_add_terms_assessments_grading` | Terms, assessments, submissions, grades and constraints. |
| `20261208000000_academic_access_review` | `ReviewStatus`, teacher review, enrollment review, `AccessDecision`. |
| `20261208010000_add_assessment_accept_until` | Nullable `Assessment.acceptUntil`. |
| `20261208020000_grade10_workflow` | Workflow flag, term readiness/start/schedule columns, `ComponentKind`, `CurriculumSlot`, position trigger. |
| `20261210140000_unified_audit_event` | `AuditEvent` + `AuditAction`; one-time copy of `AccessDecision` rows (ADR 0001 OPEN-3). |
| `20261210140100_single_role_users` | Normalize legacy comma-separated roles to a single role (ADR 0001 OPEN-1). |

Ten application migrations existed before 2026-12-10; twelve exist now. The persistent database recorded 8/8 applied through 2026-12-09, then 10/12 when checked on 2026-12-10, and is now 12/12 after the manual migrate deploy above. All remain unchanged after landing; Git stores them as LF. The `cloud/migrations` directory is a separate Prisma Cloud service database and is not part of the application migration history. **2026-12-13 correction:** the original persistent DB above has been unreachable since 2026-12-12 (credential rejected; existence unknown). Current production is the Dec 8 recovery DB at **10/10** `fc6c942` migrations; the preserved `sbhs-lms-prod` restore also holds 10 (dump predates unification). Unified migrations 11/12 are therefore not present in any restored database — see `docs/deployment/database-inventory.md`.

## Verified backup and restoration

- A custom-format `pg_dump` backup was taken before the 2026-12-08 persistent migration and was proven restorable into a throwaway cluster, with matching record counts and a matching `TermGrade` digest.
- That verification establishes the restore procedure worked once. It does **not** establish a current backup or current recoverability. No backup schedule is documented in this repository.

## Historical grade accuracy warning

Earlier finalizations occurred before the finalization hardening. They could have used another student's score or stale weights. No historical grades were inspected or repaired. A records review or correction requires separate authorization and must not be performed as part of routine maintenance. Finalized grade snapshots must remain immutable. See [docs/deployment/operations.md](docs/deployment/operations.md#historical-grades).

## Outstanding items

| Item | Status |
| --- | --- |
| Approve 6 teachers and 13 enrollments at `/admin` | **Pending operational configuration**; numbers are the last recorded state, not verified current |
| Designate Grade 10 subjects and map 18 modules × 6 slots per term | **Pending operational configuration** |
| Confirm curriculum readiness and create/verify the term exam | **Pending operational configuration** |
| Live browser UAT of cutoff field, curriculum panel, start-exam flow and approval flow | **Pending** |
| Live Google OAuth and Resend email delivery | **Not manually verified** |
| Custom-domain verification | **Not verified from this repository** |
| Two of four admin accounts email-unverified at the last review | **Known limitation**; verify current state before relying on them |
| Priority 5 reporting/performance | **Not started** |
| Deferred uploads, auto-grading, notifications, reopening, sections, report cards | **Planned** (see [ROADMAP.md](ROADMAP.md)) |

## Documentation ownership

`README.md` introduces the project; `docs/architecture/overview.md` owns structure and guarantees; `docs/specifications/academic-workflows.md` owns current requirements; `docs/deployment/operations.md` owns procedures; this file owns dated evidence; `ROADMAP.md` owns priorities and deferred scope. Historical files under `docs/superpowers/` and `login-flowchart.html` are archived in place with notices.
