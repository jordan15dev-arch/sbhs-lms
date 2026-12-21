# Section enrollment release checklist — local verification passed, awaiting owner approval

Scope: multi-grade definitions, offerings, templates and section enrollment only.
No production action is authorized by this document. No module redistribution,
demo reseed, role changes or historical data cleanup belongs in this release.

## 2026-12-22 — Disposable PostgreSQL evidence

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
   verified disposable PostgreSQL instance; the second run must apply zero
   migrations. Test recovery there. Retain a sanitized result log.
3. Get explicit owner approval before **each** external action: push, access
   to production for inventory/backup, migration and deployment. Check GitHub
   auto-deploy settings first: a push to a connected production branch may
   start the build and migration immediately. Keep automatic deployment
   disabled or use a branch with isolated preview credentials until release
   approval and the backup gate are complete.

## Owner-controlled maintenance window

- Record the operator, start time, maintenance notice and abort criteria.
  Drain old instances and pause academic, auth, background and administrative
  writes. Keep the site closed through validation. Old code reads the removed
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
  copy and verify the following invariants before approving the live build.

## Code and migration together

Use the reviewed application build once against the verified target. Its
`npm run build` invokes Prisma generation, guarded migration deployment and
Next build in that order. Never apply the production migration early. A build
failure after migration requires recovery assessment even if no new version
was promoted.

- Require 15 finished migrations for this baseline, no failures, four seeded
  grade rows with exact legacy codes, one definition per original offering,
  matching original grade/title/description, unchanged offering IDs and teacher
  assignments, and no missing FK targets. Verify all seven partial unique indexes.
- All legacy enrollments retain IDs, student/subject links, statuses and dates,
  with `LEGACY_INDIVIDUAL` and null request ID. New sections, memberships,
  requests, templates and assignments must be empty. Compare academic and
  historical digests with the pre-release manifest. Any discrepancy stops release.

## Live smoke checks and rollback

While still in maintenance, check `https://sbhslms.online` with authorized
accounts: sign-in and sign-out, Admin grade list and definitions, review queues
and history, teacher ownership and read-only oversight, student catalogue,
existing approved subject access, progress and finalized grades. Verify role
denials and no individual request controls. Check server errors and migration
logs. Keep mutation scenarios on disposable data unless the owner separately
authorizes real enrollment changes. Reopen only on owner sign-off, monitor
errors and lock waits, and record final SHA and timestamps.

On failure, keep writes paused, preserve the failed target and capture its state.
If no schema change occurred, verify the prior build against the unchanged
database. After schema changes, code-only rollback is unsafe. Follow the
`database-recovery` approval gates: verify the pre-release backup again,
restore to a distinct empty destination, compare all counts and digests,
clear `Session` and `Verification` on the restored copy before cutover,
and redeploy the previous SHA with the verified restored database. Recheck
sign-in, role gates and academics before reopening. If any writes occurred
after backup, stop for owner-reviewed reconciliation before switching;
never automatically merge histories or discard those writes. No reset,
baseline, `db push`, or automatic down-migration.
