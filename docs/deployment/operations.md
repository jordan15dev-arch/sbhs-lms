# Operations guide

Procedures live here. Results and dates belong in [PROGRESS.md](../../PROGRESS.md). Behavior belongs in [specs/academic-workflows.md](../specifications/academic-workflows.md).

## Local setup

Prerequisites: Node.js 20.9 or newer (Next.js 16 requires it; CI uses Node 24), npm, and a PostgreSQL database you are allowed to modify.

```bash
npm install
cp .env.example .env
# Fill the required values described below.
npx prisma migrate deploy
npm run dev
```

`npm install` runs `prisma generate` through `postinstall`. The Prisma CLI loads `prisma.config.ts`, which reads `DATABASE_URL` through `dotenv/config`; `npx prisma validate` confirms the schema and config load.

The app is available at `http://localhost:3000`. Email verification is required, so configure `RESEND_API_KEY` and `EMAIL_FROM` before creating an account. A new account has no academic role; choose Student or request Teacher review at `/onboarding/role`.

Optional, non-destructive sample data:

```bash
npx tsx prisma/seed.ts
npx tsx prisma/seed.ts student@example.com
```

The seed matches by natural keys and does not delete records. It is still intended for development and disposable databases, not production.

## Environment variables

The template is [.env.example](../../.env.example).

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string used by the app, Prisma CLI and `prisma migrate deploy`. |
| `BETTER_AUTH_URL` | Yes | Exact public origin, scheme plus host, no trailing slash. Better Auth uses it for callbacks, trusted origins and secure-cookie detection. |
| `BETTER_AUTH_SECRET` | Yes | Session and verification-token signing secret, at least 32 random characters. Must remain stable across deploys. |
| `RESEND_API_KEY` | Yes for account email | Verification, password-reset and magic-link delivery. Sign-up fails when email cannot be sent because verification is required. |
| `EMAIL_FROM` | Yes for account email | Verified sender for Resend. |
| `GOOGLE_CLIENT_ID` | Optional | Google sign-in. Unavailable when empty. Redirect URI: `${BETTER_AUTH_URL}/api/auth/callback/google`. |
| `GOOGLE_CLIENT_SECRET` | Optional | Google sign-in secret. |
| `CLOUDINARY_URL` | Unused | Media uploads are not implemented; the dependency is installed only. |

Never commit `.env` or real values. The repository ignores `.env*` except `.env.example`.

## Deployment and migrations

### Application deployment (Vercel)

`npm run build` expands to:

```text
prisma generate
next build
```

Builds never invoke Prisma migrations. The former `ALLOW_PREVIEW_MIGRATIONS` override has no effect. Keep production credentials out of previews. See the [section release checklist](2026-12-21-section-enrollment.md) for separate operator preflight, staging, migration and rollback.

Record the actual current deployment and branch settings in Vercel before each release. Check HTTP reachability separately from database access:

```bash
curl https://sbhslms.online/api/auth/ok
# {"ok":true}
```

### Prisma Cloud workflow

The revised `.github/workflows/prisma-deploy.yml` deploys the separate service under `cloud/` only on manual branch dispatch. Older refs may still deploy on push. This workflow:

- installs dependencies and deploys the `cloud/` module to Prisma Cloud;
- builds the app with `DATABASE_URL=postgresql://localhost/build`;
- does **not** read the application `DATABASE_URL` and does **not** run `prisma migrate deploy`.

Do not treat a successful `prisma-deploy` run as evidence that the application database was migrated or that the app was deployed.

### Migration rules

- Application migrations live in `prisma/migrations/`. Check their names and checksums against the targeted database.
- `prisma/migrations/**` is marked `-text` in `.gitattributes` to preserve line endings on Windows.
- Never run `prisma migrate reset`, `prisma db push`, or a destructive seed against a database holding real records.
- Use direct `prisma migrate deploy` for verified disposable setup only. Production enrollment migration requires the approved operator procedure and a verified backup. Test builds against a disposable database.

### Production safety

- Do not point a test build, preview, or experiment at the persistent database.
- Do not modify migration files after they have been applied. The database stores checksums.
- Do not approve access, assign roles or change curriculum directly in the database during routine operations; use the admin and teacher interfaces.
- Do not modify production data as part of documentation work.

## Backup and recovery

### Before a production migration or schema change

1. Take a custom-format backup without echoing the URL:

   ```bash
   pg_dump --format=custom --file=sbhs-$(date +%Y%m%d-%H%M).dump
   ```

   Use a private working directory outside the repository and verified libpq process variables (`PGHOST`, `PGPORT`, `PGUSER`, `PGDATABASE`, `PGSSLMODE`, private password). Encrypt the archive, verify SHA-256 and follow the release checklist. Never pass credentials on the command line.

2. Clear the source connection variables. Follow the recovery procedure to verify a distinct, empty disposable destination by schema profile before restoring with `pg_restore --exit-on-error --no-owner --no-privileges`. Never reuse the production connection for rehearsal.

3. Compare record counts and a grade digest between the source and restore. Do not proceed if they differ.

The 2026-12-08 custom-format backup was proven restorable with matching counts and a matching `TermGrade` digest before the pending migrations were applied. That is historical evidence, not a current guarantee.

No automated backup schedule is documented in this repository. Use the database provider's backup facility if available, and keep an independent dump before any migration that changes data.

### Historical grades

Earlier finalizations predate the finalization hardening and could have used another student's score or stale weights. No historical grades were inspected or repaired. A records review or correction requires separate authorization. Finalized terms and `TermGrade` snapshots are immutable; do not update them directly. See [PROGRESS.md](../../PROGRESS.md#historical-grade-accuracy-warning).

## Automated testing

### Regression suite

```bash
npm test
```

This runs the six regression files listed in `package.json`:

| File | Covers |
| --- | --- |
| `tests/unit/terms.test.ts` | Current-term selection. |
| `tests/unit/assessment-status.test.ts` | Derived display status and null due dates. |
| `tests/unit/grades.test.ts` | Weight validation, provisional renormalization, final zeros, rounding. |
| `tests/integration/reset-password.test.ts` | Password-reset wiring and token redaction. |
| `tests/integration/access-review.test.ts` | Role requests, provider-independent access, approval gates and migration fixture. |
| `tests/integration/submission-integrity.test.ts` | Manila deadlines, cutoff validation and submission integrity. |

Latest recorded result: **34/34 passed**, before application commit `9455cf5` (2026-12-09). This suite was not rerun for the 2026-12-09 documentation update.

### PostgreSQL suite

```bash
FINALIZATION_TEST_POSTGRES_URL=postgresql://postgres:postgres@localhost:5432/postgres npm run test:postgres
```

On PowerShell:

```powershell
$env:FINALIZATION_TEST_POSTGRES_URL = "postgresql://postgres:postgres@localhost:5432/postgres"
npm run test:postgres
```

The target must be a **disposable localhost PostgreSQL 18 server** whose user may create and drop databases. The suite creates its own database and drops it afterwards. Never use the production connection string. Latest recorded result: **51/51 subtests passed**, before application commit `9455cf5` (2026-12-09).

### Static and build checks

```bash
npx tsc --noEmit
npm run lint
npx prisma validate
```

Run `npm run build` only against a disposable or intended database. Last recorded production build passed against a disposable database on 2026-12-09.

## User acceptance testing

No UAT sign-off is recorded. The automated suites do not prove browser behavior, email delivery or OAuth. Record each completed item in [PROGRESS.md](../../PROGRESS.md) with date, environment, revision and observer.

### Preconditions

- Administrator can sign in; at least one teacher request and one enrollment request exist.
- A teacher is approved and owns a published subject.
- A student is approved for that subject.
- For Grade 10 workflow checks, the subject is explicitly designated and readiness can be confirmed.

### Checklist

| ID | Flow | Steps | Expected | Status |
| --- | --- | --- | --- | --- |
| UAT-ACC-1 | Teacher approval | Student signs up, verifies email, requests Teacher; admin approves. | Teacher gains teaching access; decision appears in history. | Not executed |
| UAT-ACC-2 | Enrollment approval | Student requests a published subject; admin approves. | Student gains subject access only after approval. | Not executed |
| UAT-ACC-3 | Reversal | Admin rejects a previously approved teacher or enrollment. | Access is removed; history keeps both decisions. | Not executed |
| UAT-SUB-1 | Draft and submit | Student saves a draft, submits, retries submission. | First confirmed answers, time and grade remain unchanged. | Not executed |
| UAT-SUB-2 | Cutoff | Teacher sets a cutoff after the due date; student submits before and after it. | Late-but-before-cutoff accepted; after-cutoff rejected with a clear message. | Not executed |
| UAT-SUB-3 | Finalized term | Teacher finalizes; student opens the assessment. | Work is read-only; no submission is accepted. | Not executed |
| UAT-GRD-1 | Provisional grade | Teacher grades some work. | Provisional grade updates and excludes ungraded items. | Not executed |
| UAT-GRD-2 | Finalization blockers | Finalize with pending submission or uncovered weighted category. | Specific error; no grades written. | Not executed |
| UAT-GRD-3 | Final snapshot | Finalize cleanly, then change content or weights. | Snapshot and finalized term stay unchanged. | Not executed |
| UAT-CUR-1 | Mapping | Map all six slots in modules 1–18 and confirm readiness. | Confirmation accepted; stale form rejected after a change. | Not executed |
| UAT-EXM-1 | Eligibility lock | Student with incomplete components attempts the exam. | Exam body hidden; reason explains what is missing. | Not executed |
| UAT-EXM-2 | Start lock | Student starts the exam, then teacher edits the schedule or mapping. | Start succeeds; curriculum edits are refused. | Not executed |
| UAT-EXM-3 | Attempt | Student confirms the exam, then retries. | Retry is acknowledged; original answers and time remain. | Not executed |
| UAT-OPS-1 | Email | Sign up, verify, reset password through Resend. | Emails arrive; links work; no secrets logged. | Not executed |
| UAT-OPS-2 | Google | Sign in with Google using the configured redirect URI. | Session works under the same verification and approval rules. | Not executed |

### Browser checks specifically not recorded

- The `acceptUntil` cutoff field and its validation messages.
- The curriculum panel and readiness confirmation.
- Start-exam and eligibility messages.
- Approval and reversal through the admin page.
- The finalized grade card for a student enrolled after finalization.

## Pending operational configuration

| Item | Action | Evidence status |
| --- | --- | --- |
| Teacher and enrollment approvals | Review at `/admin`. The last recorded state had 6 teacher accounts and 13 enrollments pending; verify current counts before acting. | Pending |
| Grade 10 designation | Use the explicit manager action; no title inference occurs. | Pending |
| Module and slot mapping | 18 numbered modules per term, six slots each, at least one published and required slot per module. | Pending |
| Term exam and readiness | Create the single term exam, set the opening time and due date, then confirm readiness. | Pending |
| Resend configuration | Set `RESEND_API_KEY` and `EMAIL_FROM` in the production environment and test delivery. | Pending manual verification |
| Google OAuth | Configure client credentials and the callback for the production origin. | Not manually verified |
| Custom domain | Confirm the Vercel domain and `BETTER_AUTH_URL` match exactly. | Not verified |
| Admin accounts | Two of four admin accounts were email-unverified at the last review; confirm current access before relying on them. | Known limitation |

## Known limitations

The authoritative list is in [specs/academic-workflows.md §7](../specifications/academic-workflows.md#7-known-limitations-and-deferred-requirements). Operationally relevant ones:

- No file uploads, auto-graded quizzes or notifications.
- One confirmed attempt per assessment; no timer, reset or retake.
- Finalized terms cannot be reopened, and snapshots must not be edited directly.
- One teacher per subject; no sections, schedules or attendance.
- No report cards or transmutation tables; software weights are not school policy.
- Only the Science 10 demo has seeded curriculum content.
- No deletion UI for modules, lessons or assessments.

## Commands quick reference

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development server. |
| `npm run build` | Generate Prisma Client and compile Next.js. |
| `npm run test:release` | Check release scripts and refusal paths offline. |
| `npm start` | Serve the build. |
| `npm run lint` | ESLint. |
| `npm test` | Regression suite. |
| `npm run test:postgres` | PostgreSQL concurrency suite against a disposable server. |
| `npx prisma validate` | Schema/config validation. |
| `npx prisma migrate status` | Applied/pending migration status. |
| `npx prisma migrate deploy` | Apply pending migrations. |
| `npx tsx prisma/seed.ts` | Idempotent demo seed. |
| `npx tsx scripts/set-role.ts` | Manual administrative role grant. |
