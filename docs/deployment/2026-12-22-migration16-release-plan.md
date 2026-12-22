# Migration 16 controlled release plan — section number/adviser + provisioning

Status: **prepared, not executed.** Production execution requires separate
explicit owner approval per gate below. Scope: migration 16
(`20261222120000_section_number_adviser`, SEC-22…27) plus the local
implementation already verified (`bd3c36c`, `004ce93`, `5eeac83`,
`a075cc3`, `d1d70bf`). No section-based enrollment automation in this
release (separate future amendment).

## Gates already satisfied (2026-12-22, disposable databases)

- [x] Guarded runner updated to baseline 15 → 16
  (`scripts/migrate-deploy.mjs`): target, 30 tables / 63 labels before and
  after (additive columns/indexes only), 16-migration set, refusal paths
  unchanged (`npm run test:release` 8/8 after the update — re-run at
  release start).
- [x] Dress rehearsal on loopback PostgreSQL: baseline-15 populated DB
  (legacy subject, finalized term + snapshot, enrollments, named sections
  incl. archived, Session/Verification rows) → pre-migration `pg_dump` →
  runner `check` PASS → refused without confirmation → guarded apply PASS
  (15→16, digests preserved, existing sections `number`/`adviserId` NULL)
  → second apply refused → restore to baseline 15 (digest match, history
  15) → Session/Verification wipe → forward-apply PASS → pre-16 column
  reads verified on the 16 schema.
- [x] Full verification: `npm test` 77/77, `npm run test:postgres` 67/67,
  browser desktop 29/29 + mobile subset, a11y, tsc/ESLint, production
  build on a 16-migration disposable DB (44.8s). Bulk setup measured
  2,631 ms (80 sections / 640 offerings) on native PostgreSQL.

## Gate 0 — Subjects page scale: RESOLVED (Option A implemented 2026-12-22)

Server-side pagination shipped locally (`adminSubjectsPage`, 50/page,
deterministic order ending in subject id, SQL-side grade/year/section/q
filters with accurate totals, clamped page state, accessible pagination
nav preserving filters). Verified: sections+subjects+a11y browser specs
in sequence (desktop), mobile a11y, `npm test` 77/77, disposable
production build PASS. Original evaluation follows for the record.

Measured with 640 provisioned draft offerings (native PG):
`adminSubjects()` query 43–166 ms, 640 rows / ~477 KB JSON. The data path
is not the bottleneck; **rendering** is — `/admin/subjects` renders every
offering as a form-heavy article (teacher select + actions per row), and
the shared-DB browser suite already needed 15s refresh timeouts with the
640 rows present (`4b1ccc0`). Options:

- **(A, recommended) Paginate before release:** server-side paging
  (e.g. 50/page) in `adminSubjects` + page, keeping grade/year/section
  filters. Small, isolated change; re-run subjects/sections browser specs.
- **(B) Interim mitigation:** default the Subjects page to a required
  filter (e.g. no render-all without grade/year/section selection).
  Faster, but changes admin workflow.
- (C) Accept as-is: first full-year setup makes the page heavy for every
  admin visit until subjects are assigned/published; filters exist but
  the default view renders everything.

Owner picks A/B/C at release approval; A is the recommendation.

## Gate 1 — Vercel controls (verified read-only 2026-12-22)

- Project `sbhs-lms` (`prj_tqsBz16X1ZnfpYZYnBV5bw9T4gDb`): SSO Protection
  `all_except_custom_domains` (Standard), password protection off,
  rolling releases **null/disabled**, no build/install overrides exposed
  (package.json `prisma generate && next build` governs — no build-time
  migration; `tests/release/guards.test.mjs` pins this).
- Push behavior (observed): pushing `main` creates a READY production
  deployment, but the custom domain `sbhslms.online` still resolves to
  the promoted `dpl_9dg9…` (52934b3) — automatic custom-domain assignment
  is effectively off (the newer `53b3177` deployment holds only the
  git-main URL). **Recheck the alias immediately after any push** during
  the release; if it moved, treat as an abort signal and re-pin per the
  enrollment release checklist before proceeding.
- `DATABASE_URL` scope was last verified sensitive/Production-only and
  unchanged (2026-12-19 evidence); re-verify scope metadata (names only,
  never values) at release start.

## Release execution (owner approval required per step)

1. **Freeze:** set Deployment Protection to All Deployments; confirm
   anonymous domain requests redirect to Vercel SSO, candidate bypass
   works, zero active DB writers (operator session only).
2. **Provider restore rehearsal (not substitutable by local PG18):**
   authenticate Prisma workspace; create a disposable ap-southeast-1
   PostgreSQL 17.2 database; restore the verified production dump via the
   **direct** hostname (`pg_restore`); confirm manifest match; delete the
   disposable database and confirm absence. (Local rehearsal above covers
   runner mechanics/logic only.)
3. **Fresh frozen backup:** encrypted custom-format dump outside the repo
   on C: + D:, SHA-256 recorded, `pg_restore --list` verified; production
   compared unchanged after the backup.
4. **Guarded migration (single operator session, workstation):**
   `RELEASE_DATABASE_URL` (process-only, direct prod target) +
   `RELEASE_SHA` = staged full SHA (clean tree),
   `RELEASE_CONFIRM=20261222120000_section_number_adviser`,
   `RELEASE_MAINTENANCE=drained`:
   `npm run release:check -- --production`, then
   `npm run release:migrate -- --production` **once**. Clear envs after.
   On timeout/P1001: inspect history before any retry — never auto-retry.
5. **Verify:** 16/16 finished migrations, 30 tables; frozen-manifest
   digest comparison (subjects, enrollments, terms incl. finalized
   snapshots, submissions, progress, audits preserved); new columns NULL
   on all pre-existing sections; `Section_active_number_key` present.
6. **Stage + promote:** push the approved SHA (build only generates the
   client — no migration in build), confirm the new deployment is READY
   and the custom-domain alias is still on the old deployment, smoke-test
   the staged URL via bypass (health, login render, protected redirects,
   fake sign-in 401 pattern), then **promote that exact deployment
   without rebuilding** and verify `https://sbhslms.online`.
7. **Reopen (owner sign-off):** restore Standard Protection
   (`all_except_custom_domains`), verify public health/login/role pages,
   monitor runtime errors ≥1h (expected: only the pre-existing pg SSL
   warning). Record final SHA/deployment IDs in PROGRESS.md.

## Rollback

- **Code-only rollback is safe for migration 16** (unlike migration 15):
  additive nullable columns + indexes; verified that pre-16 column reads
  work unchanged on the 16 schema. Promote the previous READY deployment
  (`dpl_9dg9zuHHRqmDT6h5LsrmEzD17ecU` @ `52934b3`, retained) without
  rebuilding; data written by new code (`number`/`adviserId`) remains in
  place harmlessly. Never merge histories; never baseline/reset.
- **Migration failure mid-apply:** keep writes frozen, capture state,
  restore the frozen backup into a verified empty distinct destination,
  wipe `Session`/`Verification` there, verify digests, re-point and
  re-stage the previous SHA — full procedure in
  `2026-12-21-section-enrollment.md` §rollback.
- **Abort criteria:** alias moves unexpectedly after push, backup/restore
  mismatch, runner profile drift (anything but PG 17.2 / ppg+public /
  30 tables / 63 labels / 15 finished), digest diffs, or smoke failures.

## Explicit non-goals for this release

Section-based enrollment automation (future spec amendment); template or
curriculum changes (`juniorHighWorkflow` stays explicit-only per CUR-04);
subjects-page redesign beyond the Gate 0 decision; any production data
seeding (year setup runs in-app by admins after reopening).
