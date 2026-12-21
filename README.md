# SBHS LMS

A Junior High (Grades 7–10) learning management system for San Bartolome High School. Teachers author three terms of modules, lessons, assessments and a term examination; students request enrollment, read material, submit work and see grades; administrators approve teacher accounts and subject enrollments.

## Project status

| Area | Status |
| --- | --- |
| Priority 1 — academic access and administrative approval | Implemented, automatically verified, deployed |
| Priority 2 — submission reliability, deadlines, idempotency, enrollment concurrency, Philippine time | Implemented, automatically verified, deployed |
| Priority 3 — concurrent term finalization and grade snapshots | Implemented, automatically verified, deployed |
| Priority 4 — Junior High curriculum, completion and examination eligibility | Implemented, automatically verified, deployed |
| Priority 5 — grade reporting and performance reconciliation | **Not started** |
| User acceptance testing | **Pending** — no signed-off browser walkthrough is recorded |
| Production configuration | **Pending** — roster approvals and Junior High curriculum designation are operational tasks |

The application revision promoted to production is `2274bb9`; `2258764` is the documentation commit that recorded that deployment. The latest recorded verification baseline (2026-12-09) is 34/34 regression tests, 51/51 PostgreSQL concurrency tests and a passing production build against a disposable database. These suites were not rerun for the documentation update on 2026-12-09. See [PROGRESS.md](PROGRESS.md) for evidence and [ROADMAP.md](ROADMAP.md) for remaining work.

## Technology

- Next.js 16 App Router, React 19, TypeScript
- Prisma 7 with the `@prisma/adapter-pg` driver adapter and PostgreSQL
- Better Auth (email/password, Google, magic link, passkeys, admin plugin)
- Tailwind CSS 4 and shadcn-style components
- Node's test runner via `tsx --test`; PGlite for in-process PostgreSQL tests

## Quick start

Prerequisites: Node.js 20.9 or newer, npm, and a PostgreSQL database you may modify.

```bash
npm install
cp .env.example .env
# Fill DATABASE_URL, BETTER_AUTH_URL, BETTER_AUTH_SECRET,
# RESEND_API_KEY and EMAIL_FROM in .env.
npx prisma migrate deploy
npm run dev
```

Open `http://localhost:3000` and sign up. Email verification is required, so configure Resend before creating an account. A new account has no academic role until it chooses Student at `/onboarding/role` or requests Teacher review. Teacher access and subject enrollment are then approved by an administrator at `/admin`.

Optional local sample data (never run against production):

```bash
npx tsx prisma/seed.ts
npx tsx prisma/seed.ts student@example.com
```

`scripts/set-role.ts` is the manual administrative path for granting the `admin` role. Do not grant it through onboarding.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server. |
| `npm run build` | Generate Prisma Client and compile Next.js. No migration in any environment. |
| `npm start` | Serve the production build. |
| `npm run lint` | ESLint. |
| `npm test` | 34 regression tests: terms, status derivation, grade math, password reset, access review, submission integrity and Manila deadlines. |
| `npm run test:postgres` | PostgreSQL 18 concurrency and workflow suite. Requires `FINALIZATION_TEST_POSTGRES_URL` pointing at a disposable localhost server with database-creation permission. |
| `npx prisma validate` | Validate the Prisma schema. |
| `npx prisma migrate status` | Show applied and pending migrations. |
| `npx prisma migrate deploy` | Apply pending migrations to `DATABASE_URL`. |
| `npx tsx prisma/seed.ts` | Seed Grade 10 subjects and the Science 10 demo course (idempotent). |

**Release safety:** Use disposable databases for build tests and isolated credentials for previews. Follow the [maintenance and staged promotion procedure](docs/deployment/2026-12-21-section-enrollment.md) for the separately approved application migration.

## Documentation map

Start with [docs/README.md](docs/README.md) for the full reading order.

| Document | Owns |
| --- | --- |
| [docs/architecture/overview.md](docs/architecture/overview.md) | Stack, directory layout, data model, authorization layers, transaction guarantees. |
| [docs/specifications/academic-workflows.md](docs/specifications/academic-workflows.md) | Current functional requirements (`ACC`, `SUB`, `GRD`, `CUR`, `EXM`) with sources and tests — the single functional authority. |
| Proposed adviser revisions in `docs/specifications/2026-12-20-*.md` (+ roadmap in `docs/superpowers/plans/2026-12-20-adviser-revisions-implementation-roadmap.md`) | **Proposed, not implemented:** 6/6/6 module distribution, sections, Teacher Students page, migration plan, permission matrix. Consolidated planning entry point for student sections + the teacher student list: [2026-12-21 plan](docs/specifications/2026-12-21-student-sections-and-teacher-students-plan.md). Listed in [docs/README.md](docs/README.md#proposed-documents-2026-12-20-adviser-revisions--not-implemented). |
| Teacher as-built specs in `docs/superpowers/specs/2026-12-16-teacher-*.md` | Teacher dashboard/navigation, authoring/curriculum, and assessment/grading surfaces (paired with as-built plans in `docs/superpowers/plans/`); they cross-reference the requirements above instead of restating them. |
| [docs/deployment/operations.md](docs/deployment/operations.md) | Setup, environment variables, migrations, deployment, backup, testing and UAT procedures. |
| [ROADMAP.md](ROADMAP.md) | Priority status, preserved acceptance criteria, deferred work. |
| [PROGRESS.md](PROGRESS.md) | Dated implementation, verification and deployment evidence. |
| [AGENTS.md](AGENTS.md) | Repository rules for coding agents. |
| [.env.example](.env.example) | Environment variable template. |

Historical documents in `docs/superpowers/` (except the as-built Teacher specs/plans dated 2026-12-16) and `login-flowchart.html` are archived. They explain the original December 2026 design but do not describe current behavior.

## Agent reading order

1. `AGENTS.md` for non-negotiable rules.
2. `docs/README.md` and this file.
3. `docs/architecture/overview.md` for structure and guarantees.
4. `docs/specifications/academic-workflows.md` for requirement IDs and implementation status.
5. `PROGRESS.md` for what is verified and what remains.
6. `docs/deployment/operations.md` before running commands that touch a database.

Do not infer school grading policy from software defaults. Do not modify finalized terms, grade snapshots, migration files or production data without explicit authorization.
