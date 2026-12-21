# Section enrollment release checklist — local verification passed, awaiting owner approval

Scope: multi-grade definitions, offerings, templates and section enrollment only.
No production action is authorized by this document. No module redistribution,
demo reseed, role changes or historical data cleanup belongs in this release.

## 2026-12-22 — Historical evidence before build separation

Tested `f7e88d6` on native loopback PostgreSQL 18.6. Independent-session
tests passed 66/66, including competing approvals and both finalization
orderings. Regression tests passed 75/75 and TypeScript passed. The earlier
5/5 scoped Edge run used PGlite. No application changes since that run.

1. Verified empty destinations by schema, tables, enums and absent migration
   history. Applied the first 14 migrations with Prisma and populated synthetic
   data. Verified custom dumps with SHA-256 and `pg_restore --list`.
2. Restored the baseline into a distinct database (23 public tables, 9 enums).
   Compared table contents, indexes, constraints, triggers and enum labels.
   Account, Session and Verification comparisons used counts only. Explicit
   transaction rollback of migration 15 restored the same baseline.
3. Two full builds on the restored copy: migration 15 applied, then zero
   pending. Prisma status current; 30 public tables, 9 enums. Verified four
   matching Grades 7–10 definitions, all original offering fields except the
   replaced grade column, approved/pending/rejected legacy rows, seven partial
   unique indexes and empty new section, template, membership, assignment and
   request tables. Progress, submission and feedback, exam start, finalized
   grade, attachment metadata, access decision and audit records matched.
4. Restored upgraded and original archives into separate empty databases,
   verified data and schema again, removed one synthetic session and one
   verification row from each recovery copy and compared all remaining tables.
   Source unchanged. Removed all four rehearsal databases; control database
   remained empty. No live cutover or external attachment storage tested.

Synthetic archives under `%LOCALAPPDATA%\PostgreSQL\SBHS-Rehearsals\4439e217fa534296a8d15a648b4c39b3`:

| Archive | Bytes | SHA-256 |
| --- | ---: | --- |
| `empty.dump` | 1,007 | `f7cff6058f1dcc76027c0f1b82b7c9f35a8c4068b6acbb1f86cc820466fbbdd6` |
| `legacy.dump` | 67,869 | `56efed6eaf56af96de84daea3650c3f64ba6f879a74f2fb2cc05ce3876a76dca` |
| `upgraded.dump` | 95,213 | `fd3f0243c26b1a31bb6773d0e74eee58a595277a2b347927c109f4a041eea7ab` |

## Before requesting release approval

1. Record the exact local release SHA, clean working tree and previous live
   build SHA. Confirm the only pending migration is
   `20261221120000_section_enrollment_grades`. Review its complete SQL against
   the approved schema plan, including the grade enum replacement, nullable
   teacher FK, partial uniqueness and every backfill.
2. Require clean typecheck, lint of changed files, `npm test`, independent
   PostgreSQL sessions for `npm run test:postgres` (including competing
   approvals and both orderings against finalization), and browser tests.
   PGlite is supplementary. Rehearse the full build twice on a separate
   verified disposable PostgreSQL instance; both builds must leave the baseline
   untouched. Exercise the separate migration and recovery. Retain sanitized results.
3. Get explicit owner approval before **each** external action: push, access
   to production for inventory/backup, migration and deployment. Check GitHub
   auto-deploy settings first. Never retry the old `2f9f975` build: it can
   migrate before compilation. Its P1001 failure did not exercise Next.js.

## Stage before maintenance (separate approval required)

1. Freeze competing releases. Record the currently serving Vercel deployment ID,
   SHA, domain aliases, maximum function duration and protected rollback URL.
   Verify the effective install and build overrides: only client generation
   and `next build`; check there are no external migration hooks. Verify
   production credentials are scoped to Production. No preview override enables
   migration. Use isolated databases for preview and integration testing.
2. Before any push, verify Vercel Git auto-deployment is paused or specifically
   approved for staging. Disable automatic production domain assignment and
   rolling releases. Check for pending jobs. The existing remote Prisma Cloud
   workflow runs on branch pushes; pause it before the transition if necessary.
   The revised workflow is manual-only. Check other refs, provider integrations
   and queued runs too. Do not dispatch Cloud as part of this release: it
   provisions its own contract database and service, independently of Vercel.
3. After authorization, create one protected **staged Production** build
   (`vercel --prod --skip-domain` from the linked, clean release checkout or
   equivalent dashboard staging). Require READY, matching SHA, no migration
   output, unchanged current domains, and verified access restrictions on
   generated URLs. Staging uses production variables. Block public requests,
   jobs and database-dependent probes until migration. A preview promotion
   rebuilds; promote only the exact staged Production artifact.
4. The designated runner is the owner's Windows workstation, repository root,
   pinned local Prisma 7 CLI, independent of Vercel's build network. Inject
   `RELEASE_DATABASE_URL` privately into this process only, matching the
   verified direct production target. Do not put it on the command line or in
   Vercel. `npm run release:check -- --production` performs read-only TLS,
   profile and ordered checksum checks. The guard expects PostgreSQL 17.2 and
   exactly the 14-migration baseline. Investigate any drift before proceeding.
   Verify the Vercel runtime points to the same database independently.
   No ambient `DATABASE_URL` fallback. No CI or Vercel runner.

## Owner-controlled maintenance window

- Record the operator, start time, maintenance notice and abort criteria.
  Use a tested edge maintenance rule or external gateway independent of the
  application. Serve 503 with Retry-After, allow only authorized operator checks
  on the protected candidate. Test anonymous and signed-in traffic, direct URLs,
  cached pages, old tabs, API routes, POST/server actions and callbacks. Stop
  cron, queues, webhooks and background writes. Block old deployment aliases
  and skew-pinned sessions. Verify zero new invocations for at least the longest
  request/background timeout and inspect database activity for remaining writers.
  Abort if isolation or drain cannot be proven. Keep maintenance through validation.
  Old code reads the removed
  `Subject.gradeLevel` column and cannot safely run against the new schema.
- Verify the actual target using `database-inventory.md`: compare PostgreSQL
  version, schemas, tables, enums, migration names, checksums and finished
  state. The Dec 20 reference was `ppg` and `public`, 23 public tables,
  9 enums, 14 completed migrations ending in
  `20261216180000_attachment_demo_status`. Investigate any drift. Stop on
  P3005, missing history, unresolved migration or an unexpected target.
- Take a fresh encrypted, access-restricted custom-format `pg_dump` outside
  the repository. Record file size, timestamp and SHA-256 in the private
  manifest. Verify the checksum and `pg_restore --list`, then restore into a
  verified empty, distinct, extension-compatible disposable database under
  the recovery procedure. Never log connection strings or credentials.
- Compare source and restored counts and ordered record digests for subjects,
  enrollment statuses and IDs, terms, modules, lessons, progress, assessments,
  submissions including feedback, attachments, exam starts, finalized snapshots,
  access decisions and audit history. Rehearse the migration on this restored
  copy and verify the following invariants before authorizing live migration.

## Code and migration together

Only after the owner approves the exact SHA, staged deployment, frozen backup
and migration, repeat preflight and run one operator session. Set process-only
`RELEASE_SHA` to the full staged Git SHA, `RELEASE_CONFIRM` to
`20261221120000_section_enrollment_grades` and `RELEASE_MAINTENANCE` to `drained`
only after the checks above. Invoke `npm run release:migrate -- --production`
once. Clear all release variables on exit. These are operator attestations;
the script cannot enforce edge rules, evidence of approval or backup freshness.
It checks the clean production checkout, rechecks the baseline, runs Prisma
with its migration lock enabled, then verifies migration 15. Keep a single
operator throughout: the lock does not span promotion. On timeout, disconnect
or P1001 inspect target and history before any further action. Never auto-retry.

For disposable rehearsal only use `--rehearsal` with an isolated loopback
`sbhs_verify_` database (32 lowercase hex suffix), port 5432, `sbhs_test_runner`,
14 finished migrations and synthetic records. Check busy-client detection,
refusals, explicit application, candidate access and recovery on a separate copy.

- Require 15 finished migrations for this baseline, no failures, four seeded
  grade rows with exact legacy codes, one definition per original offering,
  matching original grade/title/description, unchanged offering IDs and teacher
  assignments, and no missing FK targets. Verify all seven partial unique indexes.
- All legacy enrollments retain IDs, student/subject links, statuses and dates,
  with `LEGACY_INDIVIDUAL` and null request ID. New sections, memberships,
  requests, templates and assignments must be empty. Compare academic and
  historical digests with the pre-release manifest. Any discrepancy stops release.

## Live smoke checks and rollback

Complete the frozen-data comparison **before** any interactive smoke test.
Record operator activity separately: even anonymous sign-in page checks can
create verification state. Compare counts again afterward and investigate
any unexpected writes. While still in maintenance, check the protected candidate with authorized
accounts: sign-in and sign-out, Admin grade list and definitions, review queues
and history, teacher ownership and read-only oversight, student catalogue,
existing approved subject access, progress and finalized grades. Verify role
denials and no individual request controls. Check server errors and migration
logs. Keep mutation scenarios on disposable data unless the owner separately
authorizes real enrollment changes. With approval promote that exact staged
deployment without rebuilding. Verify Current, all aliases and logs for
`https://sbhslms.online`, repeat checks through the operator exception, verify
old URLs remain blocked and refresh stale clients. Reopen only on owner sign-off, monitor
errors and lock waits, and record final SHA and timestamps.

On failure, keep writes paused, preserve the failed target and capture its state.
If no schema change occurred, verify the prior build against the unchanged
database. After schema changes, code-only rollback is unsafe. Follow the
`database-recovery` approval gates: verify the pre-release backup again,
restore to a distinct empty destination, compare all counts and digests,
record aggregate `Session` and `Verification` counts on the restored copy,
clear both there before cutover and require zero remaining rows in each,
and stage the previous compatible SHA against the verified restored database.
Override its legacy build command with `prisma generate && next build` to
avoid automatic migrations. Verify the restored connection and newly captured
environment before promoting; Vercel Instant Rollback retains old bindings.
Recheck
sign-in, role gates and academics before reopening. If any writes occurred
after backup, stop for owner-reviewed reconciliation before switching;
never automatically merge histories or discard those writes. No reset,
baseline, `db push`, or automatic down-migration.
