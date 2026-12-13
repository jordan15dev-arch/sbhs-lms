---
name: database-recovery
description: Recover a Prisma/Postgres production database from backup without data loss. Use when a database credential stops authenticating, a deployment fails with P3005, the wrong database may be wired into an environment, or a pg_dump backup must be restored and cut over. Triggers on "database recovery", "restore backup", "credentials incorrect", "P3005", "wrong database", "pg_restore", "cutover", "rollback".
metadata:
  author: sbhs-lms
  version: "1.0.0"
---

# Database Recovery (Prisma Postgres)

Restore production from a verified backup when credentials or the database
itself are lost. Distilled from the 2026-12-13 sbhs-lms incident. Companion
docs: `docs/deployment/database-inventory.md`,
`docs/deployment/recovery-2026-12-13-p3005.md`,
`docs/deployment/hardening-roadmap-2026-12-13.md`.

## Non-negotiables

- Read-only investigation first. No writes until the cause is confirmed
  and the destination gate passes.
- Never print, paste, commit, or log connection strings or passwords.
  Verify by fingerprint/length/presence only; pass secrets via env vars
  read from files, never via command-line literals in transcripts.
- Never identify a database by Console/Vercel name alone. Identify it by
  schema profile (schemas, tables, enums, `_prisma_migrations`).
- No `migrate reset`, `db push`, or `migrate resolve` without explicit
  owner consent for that exact action (see `prisma-cli` agent-safety).
  Baselining a wrong/empty database is data loss disguised as a fix.
- Stop at approval gates before changing production env vars or deploying.

## Diagnose first

1. **Live probes:** `/api/auth/ok` (no DB), anonymous `get-session`
   (no DB query without a cookie), sign-in page SSR, then a fake-credential
   sign-in. **401 INVALID_EMAIL_OR_PASSWORD = DB path healthy; 500 =
   DB/auth path broken.** Runtime logs (Vercel `get_runtime_errors`) show
   the server-side cause and first-seen time.
2. **`Failed to identify your database: credentials are incorrect`**
   (Prisma Postgres proxy): the username/password match no credential on
   the target database — credential deleted/rotated-away, wrong database,
   or database deleted. Billing/limit blocks use different messages.
3. **P3005 at `migrate deploy`:** schema is non-empty but there is no
   migration history (`_prisma_migrations` absent — e.g. a `db push`-created
   or Prisma-8-contract database). It does **not** mean "just baseline it":
   first prove which database you are connected to.
4. **Credential dead vs database dead:** a dead credential proves nothing
   about database existence. Console inventory decides. Temporary
   `create-db` instances die in 24–72h unclaimed; a database that lived
   weeks was claimed/permanent.

## Inspect a backup before trusting it (read-only)

- `pg_restore --list <dump>` — TOC, source DB/version, tables, enums,
  trigger function, `_prisma_migrations` presence. No DB connection needed.
- `pg_restore --data-only --table=_prisma_migrations --file=out.sql <dump>`
  — applied migration names/finished flags (skip printing checksums).
- Record SHA-256 of every dump; preserve copies outside the repo and
  outside temp dirs; verify copy hashes equal source hashes.
- Row-count a dump's tables the same data-only way (count COPY rows,
  never print row content) when comparing recovery points.

## Destination gate (all must pass before any restore)

- Destination probes to an **empty** database: no public tables (or only
  system views), distinct from every known database by schema profile.
- If a `Course`/auth/LMS table is present, you are on the wrong database.
  STOP. Restoring there destroys that database's purpose.
- Confirm the preserved fallback database's counts before and after the
  whole operation (read-only) to prove it was never touched.

## Restore

```text
pg_restore --dbname=<db> --no-owner --no-privileges <dump>
```

- Supply connection via libpq env vars (`PGHOST/PGPORT/PGUSER/PGPASSWORD/
  PGDATABASE/PGSSLMODE=require`) parsed from the local env file in-process;
  never as a printed literal. Capture log to a file; exit 0 + empty log is
  the clean signal. Benign errors to expect and verify around: schema
  `public` already exists, extension already exists.
- A fresh Prisma Postgres DB may lack `prisma_contract` (older provisioning)
  or pre-create it (newer). Restoring the dump's `prisma_contract` is
  faithful to the source DB; the Prisma 7 LMS app ignores it. If creation
  conflicts, exclude that schema (`--exclude-schema=prisma_contract`) and
  keep every LMS object.
- Verify after: table list, per-table counts, `_prisma_migrations`
  (names/finished/rolled-back), enums, trigger function/trigger,
  FK/PK/index counts, key columns for the target commit.

## Migrations after restore

- Inspect every pending migration SQL in full before applying: look for
  DROP/DELETE/TRUNCATE, data-rewriting UPDATEs (status resets are common
  and intentional — e.g. teacher/enrollment PENDING resets), and unique
  indexes that existing data could violate.
- Apply with `prisma migrate deploy` from a **clean worktree of the target
  commit** (dirty worktrees carry extra migrations). Never `db push`.
- Confirm `prisma migrate status` = up to date for that commit, and run a
  generated-client count smoke (counts only). Never run `next build` as a
  test against a restored DB unless its migrate step is the intended one.

## Sessions caution

Restored `Session` rows carry pre-incident cookies (some unexpired,
including for unverified or since-deleted users). Before cutover, wipe
`Session` and `Verification` rows in the recovery DB (not audit records)
so everyone re-authenticates with restored credentials. Never read or
log session tokens, password hashes, IPs, or user agents.

## Cutover and rollback

- Owner swaps the production env var (sensitive vars are immutable:
  delete + recreate, Production-only). The agent triggers deployment from
  git at the exact target commit and verifies build-log migrate result
  ("No pending migrations" expected when history matches), READY state,
  and alias movement.
- Smoke: auth ok, anonymous session null, sign-in page, fake sign-in
  expecting 401-not-500, owner admin sign-in, runtime-error watch.
- Rollback is config-only: restore the previous database's connection
  string (preserved privately beforehand) and redeploy the same commit.
  Promoting an old deployment alone does **not** roll back its env
  snapshot. Both databases and all backups stay intact; never bulk-copy
  data between them during rollback.

## Pitfalls (2026-12 incident)

- A Console "Connect" string for database `db` was the `cloud/` service
  DB (only a `Course` table) — name-based selection caused P3005.
- Dec 8 dump held 5 migrations; "8" was the live state after applying
  them. Always count rows in `_prisma_migrations`, not from prose.
- Content can vanish between backups by unrecorded manual deletions;
  compare per-table counts across dumps before choosing a recovery point.
- Local `.env` edits that "were saved" twice were not (timestamp/hash
  unchanged) — verify fingerprints/timestamps, never trust assertions.
