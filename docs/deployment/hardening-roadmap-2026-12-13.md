# Post-incident hardening roadmap — 2026-12-13

Status: **APPROVED 2026-12-13 with owner decisions recorded below. Phase 0 executed** (inventory, recovery skill, AGENTS.md/PROGRESS.md updates, Phase 1 plan). Phase 1+ not yet implemented — each phase needs its gate approval. Nothing in this roadmap is
implemented by this document. Each phase needs explicit owner approval before
execution; production database, deployment, and Vercel variables stay as-is
until then. Incident record: `recovery-2026-12-13-p3005.md`.

Owner decisions (2026-12-13): (1) backups via GitHub Actions, encrypted,
plus independent private copy — verify free-tier limits first; (2) free
external uptime monitoring + email alerts first; (3) preserve auth-only,
cloud Course, and Dec 10 fallback databases until dependencies/recovery
requirements are reviewed; (4) defer unified-admin until hardening is
complete; (5) production credentials owner-only break-glass, rotate
quarterly or immediately after suspected exposure; (6) backup retention
initially 7 daily / 4 weekly / 3 monthly, subject to storage limits and
retention requirements; (7) documentation updated alongside every phase.

## Incident close-out (2026-12-13)

Closed by owner after manual testing confirmed existing accounts recovered.
Production now runs `fc6c942` (deployment `dpl_GcFqGsDoUi8YarmSx5WDHvBQkTH1`)
on the migrated December 8 recovery database (21 users, full academic
content, grade snapshots intact, sessions wiped at cutover). Preserved:
Dec 10 DB `sbhs-lms-prod`, cloud Course DB, auth-only DB, and four verified
dumps under `sbhs-backups/2026-12-13-recovery/`.

Root causes addressed by recovery, to be prevented by this roadmap:
(1) production DB credential/database disappeared silently on 2026-12-12
with no alert for ~9 hours; (2) multiple look-alike databases in one Prisma
project led to a wrong-database credential paste (P3005); (3) content had
been emptied Dec 9–10 by unrecorded operations with no count monitoring;
(4) backups existed only as manual local dumps (thankfully, they worked).

## Principles

- Free/existing infrastructure first; paid tiers only by explicit decision.
- No production change without a verified backup and a rollback path.
- Secrets never in repo, chat, or logs; inventory records identities by
  purpose + credential last-4 hint only, never values.
- Preserve all academic safeguards (enrollment-gated access, exam
  eligibility, immutable finalized terms) — hardening changes none of them.
- Every automation must be restore-tested, not just run-tested.

## Priority order

| Pri | Item (owner list #) | Risk if deferred | Phase |
|---|---|---|---|
| P0 | Automated daily backups (1) | Repeat of Dec 12 = permanent loss if dumps are the only copy on one laptop | 1 |
| P0 | Credential/database inventory + hygiene (4) | Wrong-DB paste (P3005) recurs; confusion among 4+ databases grows | 0 + 3 |
| P0 | Health monitoring + alerts (2) | Next credential/config failure is again silent until users report | 2 |
| P1 | Prod/dev isolation (3) | Dev workstation holding live prod credentials; preview sharing prod vars | 3 |
| P1 | Safe migration/deployment (5) | DB-only migration skew (Dec 10 unified applied ahead of code) repeats | 4 |
| P1 | Error handling/reporting (7) | Failures visible only as a bare error boundary, no signal or digest trail | 5 |
| P2 | Recovery skill + drills (6) | Playbook lives only in chat history; next operator relearns the hard way | 6 |
| P2 | Docs synchronization (8) | Stale docs mislead the next incident (several already stale, Phase 0) | 0 + 7 |

Docs fixes that are pure corrections (Phase 0) may proceed ahead of their
priority tier once the roadmap is approved.

## Phase 0 — Immediate hygiene (no code, no prod DB writes)

- Create `docs/deployment/database-inventory.md`: every database (prod
  recovery, `sbhs-lms-prod` Dec 10, cloud Course, auth-only, future dev),
  purpose, Console name, created/rotated dates, credential last-4 hints,
  consumers (Vercel prod, local, GitHub Actions), backup locations. Owner
  confirms exact Console names first.
- Rename/label Console databases unambiguously (owner, Console UI):
  e.g. `sbhs-lms-prod` (current Dec 8 recovery — confirm its actual name),
  `sbhs-lms-dec10-preserved`, `sbhs-cloud-course`, `sbhs-auth-old`.
  Never identify a DB by name alone — verify schema profile (gate rule).
- Correct stale facts: PROGRESS.md deployment record (current prod =
  `fc6c942` on Dec 8 recovery DB; unified 11/12 exist only in preserved
  Dec 10 DB), operations.md (custom domain verified; last promoted
  revision), AGENTS.md pointers to inventory + recovery doc.
- Decide fate/retention dates for auth-only DB, cloud DB/service, and
  `sbhs-lms-prod` (keep until re-approvals done, then archive + delete).

## Phase 1 — Automated daily backups (free/existing infra)

Recommended: **GitHub Actions scheduled `pg_dump`** (repo already uses
GitHub Actions for `prisma-deploy`), encrypted before storage.

- New workflow `.github/workflows/db-backup.yml`: daily cron + manual
  dispatch; `pg_dump --format=custom` from a GitHub Actions secret
  (prod read credential, owner-provisioned, separate from app credential
  if Prisma per-service credentials allow), encrypted with an `age`
  public key (private key in owner password manager only), SHA-256
  manifest, upload as artifact (retention ≥30d) **plus** a second copy
  outside GitHub (owner downloads/syncs weekly to the existing private
  backups folder — artifacts alone are not a backup strategy).
- Retention: daily 30, weekly 12, monthly 12 (dumps ≈85 KB; total <5 MB/yr).
- Verify free-tier limits at implementation (Actions minutes/private-repo
  plan, artifact storage); fallback options in order: Vercel Cron →
  Blob store, owner workstation Task Scheduler, Prisma paid snapshots
  (Starter/Pro 7-day — paid decision, do not assume).
- Restore drill after enabling (Phase 6 cadence): restore latest dump to
  a throwaway local PG, assert 10 migrations + table counts, then drop it.
- Failure of the backup job must itself alert (Phase 2) — a silent backup
  failure is worse than none.

Files (implementation phase): `.github/workflows/db-backup.yml`,
`scripts/backup-db.mjs` (dump+encrypt+hash, no secret printing),
`.gitignore` already covers `*.dump`, ops doc update.

## Phase 2 — Monitoring and alerts

- Synthetic checks every 5 min (free tier): `GET /api/auth/ok` plus a new
  DB-backed health probe (Phase 5) via external checker (UptimeRobot free
  or GitHub scheduled workflow); alert on 2 consecutive failures.
- Vercel runtime-error notifications ON for the project (credential/session
  errors like Dec 12 must page a human, not await user reports).
- Weekly read-only integrity script (Actions cron): DB connectivity,
  `_prisma_migrations` count/names vs deployed commit, per-table counts vs
  previous week — alert on any count drop (the Dec 9–10 silent emptiness
  would have paged here), migration-count changes, or backup-job failure.
- Watch items in Console/Vercel: Prisma usage/billing restrictions
  (`planLimitReached`, `unpaidPlanInvoice` error variants), domain expiry,
  deployment failures (GitHub/Vercel notifications to owner email).

## Phase 3 — Environment isolation + credential lifecycle

- Standard shape: prod DB (Vercel Production only), dev DB (local PG or
  dedicated Prisma dev DB; default for workstation `.env`), preview =
  disposable/ephemeral or build-only (never prod credential). Keep
  `DATABASE_URL` Production-only sensitive (already done at cutover);
  remove or retarget unused prod-scoped vars (`PRISMA_DATABASE_URL`,
  `POSTGRES_URL`, `DATABASE_URL_POOLED` → auth-only DB) so no prod
  deployment can accidentally reference them.
- Workstation rule: everyday dev uses dev credential; prod credential via
  break-glass only (documented reason, rotate after use). `.env.example`
  gains per-environment templates; local `.env` audited to hold dev by
  default (currently holds three DB credentials).
- Credential lifecycle (per inventory doc): named per-service credentials
  (app, backup job, break-glass), rotation on personnel change and at
  least quarterly using Prisma sequence (new credential → verify → deploy
  → delete old → confirm old fails), Vercel sensitive-var delete+recreate
  runbook, secrets only in password manager + Vercel/GitHub secret stores.

## Phase 4 — Safe migration and deployment

- Keep build-time `migrate deploy` for production (preview skip already
  exists); add CI gates: `prisma validate`, `migrate status` smoke against
  a disposable PG, and migration-SQL review checklist (destructive ops,
  data resets like the Dec 8 PENDING reset, index/constraint risks)
  attached to any PR adding a migration.
- Rule from Dec 10 lesson: migrations and code deploy together — never
  apply migrations to the prod DB ahead of their code without an explicit
  written plan (unified 11/12 currently sit only in preserved Dec 10 DB;
  their eventual deploy is a separate reviewed release).
- Backup-before-major-migration gate: verified dump (Phase 1) + hash
  recorded in PROGRESS.md before applying any migration beyond additive
  columns. Applied migrations remain immutable (checksums).
- Post-deploy smoke checklist (from incident playbook): build log migrate
  result, alias check, `/api/auth/ok`, anonymous `get-session`, fake
  sign-in expecting 401-not-500, owner admin sign-in, runtime-error watch.

## Phase 5 — Application error handling

- Add `src/app/global-error.tsx` (root-layout failures currently fall to
  Next's built-in page) and reporting in `src/app/error.tsx`: capture
  digest/message (no PII/secrets), beacon to a logging endpoint or
  monitoring service; keep `retry` UX and Next 16 API.
- Add DB health endpoint (e.g. `/api/health/db`): `SELECT 1` via Prisma,
  short cache, returns only ok/fail (no connection details); used by
  Phase 2 probes. Auth `ok` endpoint alone cannot detect DB outages.
- Audit auth client/server consistency (e.g. `requireEmailVerification`
  differs between `providers.tsx` client config and server config) and
  ensure session/DB errors surface as 500s with server logs, never as
  silent `null` sessions for signed-in users.
- Decision point: Sentry (free tier, strict PII scrubbing for school data)
  vs lightweight custom beacon → Phase 2 alerting. No vendor choice made here.

Files (implementation phase): `src/app/global-error.tsx`,
`src/app/error.tsx`, `src/app/api/health/db/route.ts`,
`src/components/providers.tsx` (audit only), tests per repo conventions.

## Phase 6 — Recovery skill and drills

- Author custom skill `database-recovery` (`.agents/skills/database-recovery/SKILL.md`,
  mirrored per repo convention): schema-profile DB identification,
  credential-vs-database loss discrimination, P3005 semantics, backup TOC
  inspection, empty-destination gate, session wipe, cutover/rollback
  checklists from this incident. (None exists today; Prisma skills loaded
  for this roadmap: `prisma-client-api`, `prisma-postgres-setup`,
  `supabase-postgres-best-practices`, `brainstorming`, `writing-plans`.)
- Quarterly restore drill (Phase 1 dump → throwaway PG → counts/migrations
  assert) and one credential-loss game day per year, recorded in PROGRESS.md.

## Phase 7 — Documentation synchronization

- `AGENTS.md`: incident lessons (verify DB by schema, never by name;
  credential deletion vs DB deletion; P3005 = non-empty + no history;
  session wipe at restore; backup locations), point to inventory.
- `PROGRESS.md`: current prod revision/DB, counts baseline (21 users,
  content tables), unified-admin status correction, re-approval backlog.
- `docs/deployment/operations.md`: automation (Phase 1/2), domain verified,
  promoted-revision record, env-var scoping matrix, rotation runbook.
- `docs/specifications/academic-workflows.md`: audit stale workflow naming
  and pending-state descriptions against deployed `fc6c942`.
- `docs/README.md`: index the inventory + this roadmap.

## Sequencing, effort, approvals

| Phase | Effort | Owner actions | Approval gate |
|---|---|---|---|
| 0 Hygiene/docs facts | S | Confirm Console DB names; rename labels | Roadmap approval |
| 1 Daily backups | M | Propose GitHub secret + age key storage; verify free limits | Per-phase approval |
| 2 Monitoring | S–M | Choose checker/alert channel | Per-phase approval |
| 3 Isolation/credentials | M | Rotate/retarget vars; workstation `.env` change | Per-phase approval |
| 4 Migration/deploy gates | S–M | — | Per-phase approval |
| 5 Error handling code | M | Vendor decision (Sentry vs custom) | Per-phase approval + tests |
| 6 Recovery skill/drills | S | — | Per-phase approval |
| 7 Docs sync | S | — | With each phase |

Suggested order: 0 → 1 → 2 → 3 → 4 → 5 → 6 → 7 (docs ride along per phase).

## Open decisions for owner

1. Backup venue: GitHub Actions artifact + private second copy (recommended)
   vs Vercel Blob vs paid Prisma snapshots.
2. Monitoring vendor/channel: UptimeRobot + email (recommended free start)
   vs Sentry-first (Phase 5 decision).
3. Retire or keep: auth-only DB, `cloud/` Course service + its DB,
   `sbhs-lms-prod` Dec 10 DB (suggested: keep until re-approvals finish,
   then archive dump and delete DB).
4. Unified-admin (migrations 11/12 + worktree code): schedule as its own
   reviewed release, or defer indefinitely with Dec 10 DB preserved?
5. Break-glass prod access cadence: who may use prod credential locally,
   and rotation trigger after each use?

Explicit non-goals: no production DB/deployment changes under this roadmap
without per-phase approval; no merging of Dec 8/Dec 10 databases; no
deletion of preserved backups or databases without owner instruction.
