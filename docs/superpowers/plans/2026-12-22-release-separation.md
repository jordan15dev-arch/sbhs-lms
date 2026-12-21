# Coordinated release implementation plan

**Goal:** Build the enrollment revision without changing the serving database.
**Spec:** [Approved maintenance release](../../deployment/2026-12-21-section-enrollment.md).
**Architecture:** Vercel stages Next.js 16 independently. One owner workstation
checks the PostgreSQL baseline and runs Prisma 7 separately during maintenance.
Prisma Cloud dispatch is independent. No external release actions in this task.

- [x] Pin build and workflow behavior in `tests/release/guards.test.mjs`.
  Reject automatic migration, preview overrides, Cloud push, missing explicit
  target and unattended execution. Run with `node --test` before and after.
- [x] Separate `package.json` build and `scripts/migrate-deploy.mjs`, update
  `.github/workflows/prisma-deploy.yml` and the Playwright build assertion.
- [x] Verify read-only connectivity, migration history and checksums. Exercise
  build isolation, maintenance, promotion and rollback on disposable PostgreSQL.
  Re-run enrollment, concurrency and browser checks.
- [x] Reconcile operator instructions and record evidence, live-only gates and
  limitations in the checklist and `PROGRESS.md`. Commit locally.
