# Database inventory

Last verified: **2026-12-15** (Unified Admin production deployment, `faaa47f`; migrations 11/12 applied — see `PROGRESS.md` deployment entry). Previous verification: 2026-12-13 (production recovery cutover). No credential
values, credential hashes, or password material are recorded here — identify
databases by schema profile, never by name alone. Incident record:
`recovery-2026-12-13-p3005.md`. Hardening roadmap:
`hardening-roadmap-2026-12-13.md`. Recovery playbook skill:
`.agents/skills/database-recovery/SKILL.md`.

## Addendum — 2026-12-20 (Phase 0 M0 re-identification)

A read-only profile probe on 2026-12-20 reconfirmed the **intended
production database** as the thesis-demo target identified 2026-12-18:
PostgreSQL 17.2, schemas `ppg`+`public` only, 23 public tables, 9 enums
(48 labels), **14/14 migrations finished** (through
`20261216180000_attachment_demo_status`), User 12 / Subject 6 (post demo
seed). That profile supersedes the DB1/DB2 mapping below for the local
`DATABASE_URL` (which reached this database in the Dec-18/19 evidence and
again in this probe); the Dec-15 entries below are retained as history and
their `RECOVERY_DATABASE_URL` profile was **not** re-probed in M0. Fresh
backup: `sbhs-backups/2026-12-20-phase0-m0/` (see PROGRESS.md). Rule
unchanged: identify by schema profile, never by name alone.

## Databases

### 1. Current production — December 8 recovery DB (ACTIVE)

- Role: production since 2026-12-13 cutover. Console name: dedicated
  recovery database created 2026-12-13 (confirm exact Console name — do not
  guess from this doc).
- Schema profile: PostgreSQL 17.2; schemas `ppg`, `prisma_contract`,
  `public`; 22 public tables (incl. `_prisma_migrations` and the auth-store
  tables carried in the Dec 8 dump); **12 migrations**
  (`fc6c942` set + `20261210140000_unified_audit_event` +
  `20261210140100_single_role_users`, all finished; deployed 2026-12-15);
  8 enums (incl. `AuditAction`); `check_module_position()` +
  `Module.module_position_bounds` trigger. `AuditEvent` holds the 6 copied
  legacy `AccessDecision` rows; `AccessDecision` itself is frozen/read-only.
- Baseline counts at cutover: User 21 (student 8, teacher 6, admin 4,
  no-role 3; emailVerified 7; banned 0), Account 22, Subject 9 (8 published,
  all `GRADE_10`, `juniorHighWorkflow` false ×9), Module 12, Lesson 38,
  LessonProgress 26, SubjectTerm 27 (1 finalized), Enrollment 13 (all
  PENDING), Assessment 15, Submission 5, TermGrade 2, Session 0 (wiped at
  cutover), Verification 0, AccessDecision 0, CurriculumSlot 0.
- Credential: direct connection string created 2026-12-13. Stored in:
  Vercel Production `DATABASE_URL` (sensitive, created 2026-12-13T08:56:54Z),
  local `.env` as `RECOVERY_DATABASE_URL` (owner break-glass only).
- Consumers: Vercel production deployment `dpl_5hvXEbyELbW1mEfoB7m9kyS9hNxT`
  (`faaa47f`, READY 2026-12-15; previous `fc6c942` deployment retained for
  rollback); owner break-glass local access. Pre-deploy backup:
  `sbhs-backups/2026-12-15-predeploy/sbhs-lms-prod-predeploy-20261215.dump`
  (SHA-256 `2EDBF241…FC20C`, plus hash-identical copy).
- Backups: source Dec 8 dump (SHA-256 `90B3EF79…2DA9`), migrated dump
  `sbhs-lms-recovery-migrated-backup-20261213.dump` (`EEED191E…51EB52E`,
  pre-session-wipe), pre-cutover dump
  `sbhs-lms-recovery-precutover-backup-20261213.dump` (`F18D874E…A4EA5F`,
  post-wipe) — all in `sbhs-backups/2026-12-13-recovery/` outside the repo.

### 2. Preserved fallback — `sbhs-lms-prod` (December 10 restore, DO NOT overwrite)

- Role: rollback target. Restored 2026-12-13 from the Dec 10 dump
  (predates unified-admin application; no `AuditEvent`).
- Schema profile: 20 LMS tables + `_prisma_migrations` (10, `fc6c942` set);
  counts: User 6 (admin 2, student 4; all 6 emailVerified, banned 0),
  Account 7, Session 6, AccessDecision 24 (20 APPROVED / 4 REJECTED;
  11 teacher / 13 enrollment), all content tables 0 rows.
- Credential: local `.env` `DATABASE_URL` plus preserved private copy
  `sbhs-backups/2026-12-13-recovery/sbhs-lms-prod-rollback-url.txt`.
  Not wired to any live deployment (Vercel prod points at DB 1; the Dec 10
  READY deployment's env snapshot holds the dead original credential —
  rollback requires env swap + redeploy, see procedure below).
- Retention: preserve untouched until Dec 8 re-approvals are complete and
  owner reviews dependencies (roadmap decision, 2026-12-13). Read-only
  probes only.

### 3. Cloud service DB — Prisma Console database `db` (DO NOT point LMS at it)

- Role: serves the separate `cloud/` Prisma service deployed by
  `.github/workflows/prisma-deploy.yml`.
- Schema profile: schemas `ppg`, `prisma_contract`, `public`; public table
  only `Course` (`id int`, `title text`, `createdAt timestamptz`, 0 rows) —
  matches `cloud/contract/contract.prisma` exactly; `prisma_contract`
  contract/ledger/marker 1 row each; no `_prisma_migrations`.
- History: a credential for this DB pasted into Vercel prod caused the
  2026-12-13 P3005 build failure. Preserve per owner decision until the
  cloud service's fate is reviewed.

### 4. Auth-only DB — Vercel integration store `sbhslms-database`

- Role: legacy Prisma Postgres Vercel integration (store
  `store_KAwUhJD0QL9mIBMM`, created 2026-11-21). No longer the app DB.
- Schema profile: 9 auth tables (`Account, Apikey, Invitation, Member,
  Organization, Passkey, Session, User, Verification`), 0 rows in all;
  `User` has no `role`/`teacherReview`; no enums/triggers/`_prisma_migrations`.
- Vars: `PRISMA_DATABASE_URL`, `POSTGRES_URL` (direct) and
  `DATABASE_URL_POOLED` (pooled) — attached preview+production in Vercel and
  present locally; unused by application code. Preserve until dependencies
  reviewed (owner decision); Phase 3 retargets/removes their prod scope.

### 5. Development database — NONE YET (gap)

- No dedicated dev DB exists. Local `.env` currently holds break-glass
  credentials for DBs 1, 2 and 4 (`DATABASE_URL`→DB2 fallback,
  `RECOVERY_DATABASE_URL`→DB1 prod, `PRISMA_*`/`POSTGRES_URL`→DB4) with
  `BETTER_AUTH_URL=http://localhost:3000` — running `npm run dev` as-is
  would use DB2. Phase 3 creates/points to a disposable dev DB (local
  PostgreSQL/PGlite or a dedicated Prisma dev database) by default.
- Tests use disposable PGlite/local PG only (per `AGENTS.md`); never prod.

### 6. Preview deployments — no database

- Preview builds skip `migrate deploy` (`scripts/migrate-deploy.mjs` unless
  `ALLOW_PREVIEW_MIGRATIONS=true`); prod `DATABASE_URL` is Production-only
  in Vercel, so previews must not inherit a production credential.

## Environment variable map (names and scope only — never values)

| Variable | Vercel prod | Local `.env` | Points to / used by |
|---|---|---|---|
| `DATABASE_URL` | Sensitive, Production-only | Present → DB 2 (fallback) | App + Prisma CLI (`prisma.config.ts`, `src/server/db/prisma.ts`, build migrate) |
| `RECOVERY_DATABASE_URL` | — | Present → DB 1 (prod) | Ops/break-glass only; not read by app code |
| `PRISMA_DATABASE_URL`, `POSTGRES_URL`, `DATABASE_URL_POOLED` | Sensitive, preview+production (integration store) | Present → DB 4 | Unused by app code; Phase 3 cleanup |
| `BETTER_AUTH_URL`, `BETTER_AUTH_SECRET` | Sensitive, Production (+ preview branch vars) | Present (localhost URL) | Better Auth (`src/server/auth/auth.ts`) |
| `RESEND_API_KEY`, `EMAIL_FROM` | Sensitive, Production | Present | Account email (`auth.ts`) |
| `GOOGLE_CLIENT_ID/SECRET` | Sensitive, Production | Present | Google sign-in (`auth.ts`) |
| `BETTER_AUTH_API_KEY` | Sensitive, Production | Present | Verify usage in Phase 3 audit |
| `CLOUDINARY_*` | Sensitive, Production | Present | Unused (media not implemented) |

Code reads only: `DATABASE_URL`, `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID`,
`GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM` (+ build-phase
`VERCEL_ENV`, `ALLOW_PREVIEW_MIGRATIONS`, `NEXT_PHASE`).

## Recovery and rollback procedure (summary — full record in recovery doc)

1. Diagnose read-only (logs, schema-profile probes). Never guess the DB.
2. Preserve/verify backups (SHA-256, `pg_restore --list`).
3. Destination gate: verified empty + distinct (no `Course`/auth/LMS tables).
4. `pg_restore --no-owner --no-privileges` (connection via env vars, log to file).
5. Inspect pending migration SQL; apply with `migrate deploy` from a clean
   worktree of the target commit only. Verify counts/history/safeguards.
6. Wipe `Session` + `Verification` in the recovered DB; fresh backup + hash.
7. Owner swaps Production `DATABASE_URL`; redeploy target commit unchanged;
   verify build migrate result, alias, smoke (401-not-500 probe), runtime errors.
8. Rollback: restore Production `DATABASE_URL` from the preserved rollback
   credential and redeploy the same commit. Both databases stay intact;
   never merge data automatically in either direction.
