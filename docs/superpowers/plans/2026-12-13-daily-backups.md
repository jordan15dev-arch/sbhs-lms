# Daily Encrypted Backups Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Automated daily encrypted PostgreSQL backups of the production database with independent storage, integrity verification, failure alerts, and proven restoration — on free-tier infrastructure.

**Architecture:** A scheduled GitHub Actions workflow runs `pg_dump` (custom format) against production using a dedicated backup-only credential stored only in GitHub Secrets, encrypts the dump with `age` (public key in Actions variables, private key only in the owner password manager), records SHA-256, and uploads only the encrypted artifact. The owner periodically syncs artifacts to independent private storage. A separate restore-test workflow periodically restores the latest artifact (decrypting with a test key held only for that job) into an isolated throwaway PostgreSQL service and asserts migration/table/count invariants.

**Tech Stack:** GitHub Actions, PostgreSQL 18 `pg_dump`/`pg_restore` (dumped from PG 17.2 server — compatible), `age` encryption, SHA-256 manifests, Node.js script (`scripts/backup-db.mjs`) orchestrating dump→encrypt→hash without printing secrets.

**Spec:** `docs/deployment/hardening-roadmap-2026-12-13.md` (Phase 1), decisions recorded there and in `docs/deployment/database-inventory.md`. Incident context: `docs/deployment/recovery-2026-12-13-p3005.md`.

## Global Constraints

- Owner decisions (2026-12-13): backup venue = GitHub Actions encrypted backups + independent private copy; retention initially **7 daily, 4 weekly, 3 monthly** (parameterized, subject to storage limits); documentation updated alongside every phase.
- Production credential is owner-only break-glass; the backup credential is a **separate, dedicated** Prisma credential used only by the backup workflow. Prisma Postgres credentials carry full database access (Prisma offers no read-only credential type), so least-privilege here means: dedicated credential, only in GitHub Secrets, encryption at rest, quarterly rotation with the app credential cadence, immediate rotation on suspected exposure.
- Dumps contain student data and password hashes: treat every artifact as sensitive. Encryption happens **before** upload; plaintext dumps never leave the runner. Never print connection strings, keys, or dump contents in logs.
- No production data modification: backup job is `pg_dump` only (read). Restore tests run only against isolated throwaway databases, never production or preserved fallbacks.
- Stop at the approval gate in Task 6 before enabling the schedule on `main`.

## Free-tier verification (researched 2026-12-13, re-verify in Task 1)

- GitHub Free (official billing docs): artifact storage included **500 MB** (shared with Packages), included compute **$12/month** (≈2,000 min on 2-core Linux at $0.006/min); public-repo standard runners free, private draws from included compute. This job: ~2–5 min/day (≈60–150 min/mo ≈ $0.36–0.90) and ~85 KB/dump retained (~1.2 MB for 7/4/3 retention) — well within free allowances. Storage accrues hourly in GB-hours; deleted artifacts still accrue for their lifetime, negligible at this size.
- Artifact `retention-days`: verify current max/default for the repo plan in Task 1 (defaults have historically been 90 days); the independent owner copy is the system of record beyond artifact retention regardless.
- Fallback venue Vercel Blob: limits/pricing pages returned 404 during research — verify before any fallback use; do not assume quotas.
- Paid alternative (not assumed): Prisma Postgres plan snapshots (Starter/Pro 7-day, Business 30-day per Prisma docs) — owner decision only if free venue proves insufficient.

## Review Focus

- Repository is **public** or artifacts are downloadable by non-owners: encrypted dumps still leak metadata (size/timing) and one key mistake exposes student data — Task 1 must verify visibility first and STOP if public until owner decides.
- Secret echoed in logs (connection string in argv, `set -x`, dumped env): any leak forces rotation of prod + backup credentials — scripts must use env vars and mask everything; workflow logs reviewed in Task 3 verification.
- Backup job fails silently (expired credential, runner outage): daily success is invisible unless failure alerts fire — Task 3 includes failure notification and Task 5 a weekly success heartbeat check.
- Backups exist but cannot restore (wrong PG version, corrupt artifact, lost age private key): Task 5 isolated restore test is the only proof; key custody in Task 2.
- Backup credential over-privilege (it can write/drop): dedicated credential, used nowhere else, rotated quarterly and immediately on exposure; workflow has no other privileges/secrets.

---

### Task 1: Preflight verifications (no code)

**Files:**
- Modify: `docs/deployment/database-inventory.md` (record verified limits + repo visibility)

**Interfaces:**
- Consumes: owner-confirmed repo visibility/plan (GitHub Settings).
- Produces: go/no-go facts for Tasks 2–3 (`retention-days` ceiling, plan allowances).

- [x] **Step 1: Verify repository visibility and plan** — **RESULT 2026-12-13: repository is PUBLIC** (`visibility: public`, via unauthenticated GitHub API). Actions is enabled (existing `prisma-deploy` workflow active). Free-tier limits verified (500 MB artifacts / $12 compute). **STOPPED per plan gate** — Tasks 2–3 not started. Owner decision required: (A) make repo private then resume, (B) explicitly accept encrypted-artifacts-on-public-repo risk, (C) workstation-scheduled local backups instead, or (D) Vercel Cron + private Blob (verify limits first). No credential, keypair, workflow, or script was created.
- [ ] **Step 2: Re-verify free-tier numbers** — Workflow owner re-checks GitHub billing page values above (500 MB / $12) and artifact retention-days limits for the plan. Expected: numbers in this plan still hold; record date/source in inventory doc.
- [ ] **Step 3: Verify `age` availability** — Check pinned `age` release for `ubuntu-latest` runners (install step needs checksum-verified download or apt). Expected: exact install method recorded for Task 3.

### Task 2: Backup credential and encryption key provisioning (owner manual)

**Files:**
- Modify: `docs/deployment/database-inventory.md` (credential name/dates only — never values or last-4 of passwords)

- [ ] **Step 1: Create dedicated backup credential** — Owner (break-glass) in Prisma Console for the production DB: generate a new named credential (e.g. `github-actions-backup`), copy direct string into password manager first. Expected: credential exists, unused elsewhere.
- [ ] **Step 2: Store GitHub Secrets** — Owner adds `BACKUP_DATABASE_URL` (secret), `AGE_RECIPIENT` (public key, can be a variable), and for Task 5 `AGE_PRIVATE_KEY` (secret used only by restore-test job). Expected: secrets present (names only verifiable); nothing printed in chat/repo.
- [ ] **Step 3: Connectivity dry-run** — From owner workstation, read-only `SELECT 1` with the backup credential via env var. Expected: connects; app credential untouched; old credentials not deleted yet.

### Task 3: Backup script and scheduled workflow

**Files:**
- Create: `scripts/backup-db.mjs`
- Create: `.github/workflows/db-backup.yml`
- Test: `tests/integration/backup-script.test.ts` (local disposable PG/PGlite-adjacent: dump→encrypt→decrypt→hash round-trip without real secrets)

**Interfaces:**
- Consumes: `BACKUP_DATABASE_URL`, `AGE_RECIPIENT` env/secrets; `pg_dump` 18 binary.
- Produces: encrypted artifact `sbhs-backup-<UTC>.dump.age` + `SHA256SUMS.txt` (hash of plaintext dump and of encrypted file), job summary with sizes/hashes only.

- [ ] **Step 1: Write round-trip test** — Against a disposable local PostgreSQL, run script logic: dump → age encrypt (test keypair generated in-test) → decrypt → SHA-256 equality. Expected: PASS; plaintext never leaves temp dir.
- [ ] **Step 2: Run test, verify it fails before implementation** — Run: `npx tsx --test tests/integration/backup-script.test.ts`. Expected: FAIL (script missing).
- [ ] **Step 3: Implement `scripts/backup-db.mjs`** — Reads connection from env (libpq `PG*` vars derived in-process; never argv/logs), runs `pg_dump --format=custom --no-owner --no-privileges`, age-encrypts to stdout/file, writes SHA-256 manifest, prints only sizes/hashes/counts. Fail closed on any step error.
- [ ] **Step 4: Implement workflow** — `schedule: cron daily` + `workflow_dispatch`; pinned `age` install with checksum; retention parameterization: daily artifact `retention-days: 7`; weekly scheduled run (separate cron expression/job) re-uploads latest dump as weekly artifact (retention 28); monthly run retention 90 (adjust to Task 1 verified ceilings). Upload encrypted artifact + manifest only. Job failure → GitHub failure notification to owner (default) and a workflow summary with no secrets. No plaintext paths.
- [ ] **Step 5: Verify** — Manual `workflow_dispatch` on the feature branch: artifact downloads, decrypts with owner-held key (locally), `pg_restore --list` shows `_prisma_migrations`, SHA-256 matches manifest, workflow log contains no secret material (visual scan). Expected: PASS before any schedule merge.

### Task 4: Independent private copy procedure

**Files:**
- Modify: `docs/deployment/operations.md` (operator checklist)
- Modify: `docs/deployment/database-inventory.md` (backup locations/dates)

- [ ] **Step 1: Document weekly sync** — Owner downloads latest encrypted artifact + manifest to the private backups directory (outside repo, e.g. existing `sbhs-backups/` folder), verifies SHA-256 locally. Expected: documented RACI + cadence (weekly, owner).
- [ ] **Step 2: Verify one sync cycle** — Owner performs first sync; agent verifies hash file matches workflow manifest (hash equality only). Expected: independent copy dated and recorded in inventory.

### Task 5: Restoration testing into an isolated database

**Files:**
- Create: `.github/workflows/db-restore-test.yml` (manual + monthly schedule)
- Test: assertions inside workflow (migrations = 10 for current prod schema baseline, core tables exist, `User`/`Subject` counts > 0 — exact counts asserted only in operator-visible local drill, not committed as plaintext expectations that leak data volume trends)

- [ ] **Step 1: Implement isolated restore job** — Postgres service container (throwaway), decrypt latest artifact with `AGE_PRIVATE_KEY` (restore-test job only), `pg_restore --no-owner --no-privileges`, assert `_prisma_migrations` finished count equals deployed migration count and core tables non-empty, then teardown. Expected: PASS on current prod backup.
- [ ] **Step 2: Failure path check** — Corrupt-artifact dry run (truncated file) must fail the job loudly. Expected: job red + notification; no partial "success" summary.
- [ ] **Step 3: Schedule** — Monthly cron + manual dispatch. Expected: green run recorded in PROGRESS.md with date/hash (no data content).

### Task 6: Documentation, enablement gate, handover

**Files:**
- Modify: `docs/deployment/operations.md`, `docs/deployment/database-inventory.md`, `PROGRESS.md`, `docs/deployment/hardening-roadmap-2026-12-13.md` (Phase 1 status)

- [ ] **Step 1: Update docs** — Automation description, secret names (never values), retention settings, restore-drill cadence, failure-response steps. Expected: docs match implemented workflow exactly.
- [ ] **Step 2: Approval gate** — Owner reviews Task 5 evidence (one successful backup + one successful isolated restore + hash records). Expected: explicit approval to merge workflow to `main` (enables schedule). **Do not enable schedule before this gate.**
- [ ] **Step 3: Post-enable watch** — First 3 scheduled runs monitored; any failure pauses schedule (disable workflow) and triggers credential review. Expected: 3 green daily runs recorded.
