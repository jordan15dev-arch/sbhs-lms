# SBHS LMS documentation

This directory is the entry point for current SBHS-LMS documentation. Start with the repository [README.md](../README.md) for setup, then use the map below.

## Reading order

### For a new developer or coding agent

1. [AGENTS.md](../AGENTS.md) — repository rules and academic invariants.
2. [README.md](../README.md) — purpose, stack and commands.
3. [architecture.md](architecture/overview.md) — directory layout, data model, authorization and transaction boundaries.
4. [specs/academic-workflows.md](specifications/academic-workflows.md) — current requirements by domain, with source and test references.
5. [PROGRESS.md](../PROGRESS.md) — what was implemented, verified, deployed and still pending.
6. [ROADMAP.md](../ROADMAP.md) — priorities and deferred scope.
7. [operations.md](deployment/operations.md) — environment, migration, deployment, backup, test and UAT procedures.

### By task

| Task | Read |
| --- | --- |
| Set up the app locally | [README.md](../README.md), then [operations.md](deployment/operations.md#local-setup) |
| Change access, approval or authorization behavior | [specs/academic-workflows.md](specifications/academic-workflows.md#acc--academic-access-and-authorization), [architecture.md](architecture/overview.md#6-authorization-layers) |
| Change submissions or deadlines | [specs/academic-workflows.md](specifications/academic-workflows.md#sub--assessment-submission-lifecycle), [architecture.md](architecture/overview.md#7-transaction-and-locking-guarantees) |
| Change grades or finalization | [specs/academic-workflows.md](specifications/academic-workflows.md#grd--grade-calculation-and-finalization), [PROGRESS.md](../PROGRESS.md#historical-grade-accuracy-warning) |
| Change curriculum, completion or exams | [specs/academic-workflows.md](specifications/academic-workflows.md#cur--curriculum-management), [specs/academic-workflows.md](specifications/academic-workflows.md#exm--examination-eligibility-and-lifecycle) |
| Deploy, migrate or restore | [operations.md](deployment/operations.md#deployment-and-migrations), [operations.md](deployment/operations.md#backup-and-recovery) |
| Run or extend tests | [operations.md](deployment/operations.md#automated-testing) |
| Prepare or record UAT | [operations.md](deployment/operations.md#user-acceptance-testing) |
| Report project status | [PROGRESS.md](../PROGRESS.md), [ROADMAP.md](../ROADMAP.md) |

## Current documents

| Document | Owns | Status |
| --- | --- | --- |
| [architecture.md](architecture/overview.md) | System overview, stack, directory structure, database relationships, authorization layers, locking and transaction guarantees. | Current |
| [specs/academic-workflows.md](specifications/academic-workflows.md) | Functional requirements (`ACC`, `SUB`, `GRD`, `CUR`, `EXM`), acceptance criteria, sources, tests and known limitations. | Current |
| [operations.md](deployment/operations.md) | Environment variables, local setup, migrations, deployment paths, backup and recovery, automated testing, UAT and operational tasks. | Current |
| [PROGRESS.md](../PROGRESS.md) | Dated implementation, verification, migration, deployment and outstanding evidence. | Current record |
| [ROADMAP.md](../ROADMAP.md) | Priority status, preserved original acceptance criteria and deferred requirements. | Current plan |
| [AGENTS.md](../AGENTS.md) | Rules for coding agents, including restrictions on historical records and database use. | Current |
| [glossary.md](glossary.md) | Canonical domain terms (roles, requests, decisions, audit, guardrails). | Current |
| [decisions/0001-unified-admin-domain-model.md](decisions/0001-unified-admin-domain-model.md) | ADR 0001: unified admin scope, single role, one audited path, unified audit event, guarded delete, bootstrap/last-admin rules. Accepted; implemented 2026-12-10 (migrations applied to the configured DB; code deployment pending). | Accepted · Implemented |

## Proposed documents (2026-12-20 adviser revisions — not implemented)

These proposals do **not** describe current behavior. Until the owner approves them and the implementation phases land, the current documents above govern (notably `AGENTS.md`'s 18-modules-per-term rule and `academic-workflows.md` CUR-01/CUR-05).

| Document | Owns | Status |
| --- | --- | --- |
| [specifications/2026-12-21-student-sections-and-teacher-students-plan.md](specifications/2026-12-21-student-sections-and-teacher-students-plan.md) | Consolidated planning entry point: section-based enrollment (request→approval auto-enrolls; rollout for the 7 currently enrolled students, legacy grandfathered) + Teacher Students list/detail; sequence, gates, decisions. Rules live in the SEC/TST specs below. | Proposed |
| [specifications/2026-12-20-module-distribution-and-exam-eligibility.md](specifications/2026-12-20-module-distribution-and-exam-eligibility.md) | 18 modules per subject split 6/6/6 across terms; readiness, completion, eligibility, authoring deltas (MOD/ELG/AUTH). | Proposed |
| [specifications/2026-12-20-section-management.md](specifications/2026-12-20-section-management.md) | Multi-grade sections, definitions/templates/offerings, student requests, atomic approval/auto-enroll with provenance, REVOKED lifecycle, transfers/reversal, audit (SEC-01…20; Phase 1/1b revisions 2026-12-21). | Proposed |
| [specifications/2026-12-20-teacher-students.md](specifications/2026-12-20-teacher-students.md) | Teacher Students roster + student detail pages (TST). | Proposed |
| [specifications/2026-12-20-database-schema-and-migration-plan.md](specifications/2026-12-20-database-schema-and-migration-plan.md) | Schema deltas, subject classification (A–D), non-destructive data move, demo rebuild boundary, backup/rollback (MIG). | Proposed |
| [specifications/2026-12-20-role-and-permission-matrix.md](specifications/2026-12-20-role-and-permission-matrix.md) | Permission deltas for sections/Students/module ranges (PRM). | Proposed |
| [superpowers/plans/2026-12-20-adviser-revisions-implementation-roadmap.md](superpowers/plans/2026-12-20-adviser-revisions-implementation-roadmap.md) | Phased roadmap Phases 0–5, regression/acceptance matrix, risks, commit checkpoints. | Proposed |
| [deployment/thesis-demo-dataset.md](deployment/thesis-demo-dataset.md) appendix | Demo dataset revision to the 6/6/6 structure (/36 scenarios, demo sections); not executed. | Proposed appendix |

## Status vocabulary

Documentation distinguishes these labels:

- **Implemented** — code exists and is reachable.
- **Automatically verified** — a named automated test exercises the behavior.
- **Deployed** — the implementation was promoted to production. It does not prove a production workflow succeeded.
- **Manually verified** — a person performed and recorded the workflow.
- **Pending operational configuration** — the feature exists but depends on approvals, data setup or provider configuration.
- **Planned** — not implemented.
- **Known limitation** — implemented behavior with a documented restriction.

## Archived documents

These files are preserved in place for history and rationale. They are **not** current specifications and must not be used to infer behavior.

| Document | Why archived | Replaced by |
| --- | --- | --- |
| [superpowers/specs/2026-12-04-student-dashboard-lms-design.md](superpowers/specs/2026-12-04-student-dashboard-lms-design.md) | Approved milestone design; several rules were later hardened. | [specs/academic-workflows.md](specifications/academic-workflows.md) |
| [superpowers/plans/2026-12-04-student-dashboard-lms-plan.md](superpowers/plans/2026-12-04-student-dashboard-lms-plan.md) | Original build order and QA script; implementation is complete and some details changed. | [PROGRESS.md](../PROGRESS.md), [specs/academic-workflows.md](specifications/academic-workflows.md) |
| [../login-flowchart.html](user-manual/login-flowchart.html) | Early login and routing diagram; it predates verified email, teacher approval and enrollment approval. | [specs/academic-workflows.md](specifications/academic-workflows.md#acc--academic-access-and-authorization), [architecture.md](architecture/overview.md#6-authorization-layers) |

## Ownership rules

- Requirements and behavior live in `specs/academic-workflows.md`.
- Procedures live in `operations.md`; results and dates live in `PROGRESS.md`.
- Priorities, unfinished criteria and deferred scope live in `ROADMAP.md`.
- Structural facts and invariants live in `architecture.md`.
- Do not duplicate detailed rules across files. Link to the owning section.
- Do not describe a planned requirement as implemented. Do not present software defaults as school policy.
