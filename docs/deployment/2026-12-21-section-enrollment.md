# Section enrollment release checklist — draft, blocked pending verification

Scope: multi-grade definitions, offerings, templates and section enrollment only.
No production action is authorized by this document. No module redistribution,
demo reseed, role changes or historical data cleanup belongs in this release.

## Before requesting release approval

**2026-12-22 — Paused by owner.** No disposable native PostgreSQL connection
is configured. Independent-session locking, native migration and recovery
checks remain pending. Leave PostgreSQL authentication unchanged and do not
perform administrator recovery. Resume only with owner direction and an
authorized disposable target. The release gate remains closed.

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
