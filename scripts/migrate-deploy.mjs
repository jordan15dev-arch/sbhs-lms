// One release only. Never invoked by install, build or application startup.
//
// PRODUCTION-RELEASE BLOCKER (recorded 2026-12-22, migration 16 pending):
// this runner hard-codes the migration-15 release (target
// 20261221120000_section_enrollment_grades, baseline 14 -> 15, 23 -> 30
// tables). Before any production release of migration 16
// (20261222120000_section_number_adviser, SEC-22..27), the target, counts,
// and profile expectations below MUST be updated to baseline 15 -> 16 and
// the guarded rehearsal re-run on a disposable database. Do not deploy
// migration 16 with this script as-is.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import pg from "pg";

const target = "20261221120000_section_enrollment_grades";
const env = process.env;
const [mode, scope, ...extra] = process.argv.slice(2);
const production = scope === "--production";
const apply = mode === "apply";

class GateError extends Error {}

function requireGate(ok, reason) {
  if (!ok) throw new GateError(reason);
}

async function verify(client, count) {
  const { rows: [profile] } = await client.query(`
    SELECT current_setting('server_version') AS version,
      ARRAY(SELECT nspname::text FROM pg_namespace WHERE nspname !~ '^pg_'
            AND nspname <> 'information_schema' ORDER BY 1) AS schemas,
      (SELECT count(*)::int FROM pg_tables WHERE schemaname='public') AS tables,
      (SELECT count(*)::int FROM pg_type WHERE typtype='e') AS enums,
      (SELECT count(*)::int FROM pg_enum) AS labels,
      to_regclass('public._prisma_migrations') IS NOT NULL AS history`);
  const baseline = count === 14;
  requireGate(profile.history && profile.tables === (baseline ? 23 : 30) &&
    profile.enums === 9 && profile.labels === (baseline ? 48 : 63) &&
    profile.schemas.join(",") === (production ? "ppg,public" : "public") &&
    (!production || profile.version === "17.2"), "unexpected database profile");
  const migrations = readdirSync("prisma/migrations", { withFileTypes: true })
    .filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
  requireGate(migrations.length === 15 && migrations[14] === target, "unexpected migration set");
  const { rows } = await client.query(`
    SELECT migration_name, checksum, finished_at IS NOT NULL AND rolled_back_at IS NULL AS ok
    FROM public._prisma_migrations ORDER BY migration_name`);
  requireGate(rows.length === count, "unexpected migration count");
  for (const [i, row] of rows.entries()) {
    requireGate(row.ok && migrations[i] === row.migration_name, "migration history mismatch");
    const sql = readFileSync(`prisma/migrations/${migrations[i]}/migration.sql`, "utf8");
    // Prisma accepts historical migration checksums from LF and CRLF worktrees.
    const variants = [sql, sql.replace(/\r\n/g, "\n"), sql.replace(/\r?\n/g, "\r\n")];
    requireGate(variants.some(text => createHash("sha256").update(text).digest("hex") === row.checksum),
      "migration checksum mismatch");
  }
  console.log(`Verified PostgreSQL ${profile.version}: ${profile.tables} tables, ${count} finished migrations.`);
}

async function main() {
  requireGate(!env.CI && !env.VERCEL && !env.VERCEL_ENV && !env.VERCEL_TARGET_ENV &&
    !env.GITHUB_ACTIONS, "local operator only");
  requireGate((apply || mode === "check") && (production || scope === "--rehearsal") &&
    !extra.length && env.RELEASE_DATABASE_URL, "explicit scope and RELEASE_DATABASE_URL required");
  const url = new URL(env.RELEASE_DATABASE_URL);
  requireGate(["postgres:", "postgresql:"].includes(url.protocol) &&
    url.username && url.password && url.pathname.length > 1 && !url.hash &&
    (production
      ? url.hostname === "db.prisma.io" && (!url.port || url.port === "5432") &&
        url.search === "?sslmode=require"
      : url.hostname === "127.0.0.1" && url.port === "5432" && !url.search &&
        url.username === "sbhs_test_runner" && /^\/sbhs_verify_[a-f0-9]{32}$/.test(url.pathname)),
  "unexpected endpoint or connection options");
  if (apply) {
    requireGate(env.RELEASE_CONFIRM === target && env.RELEASE_MAINTENANCE === "drained",
      "reviewed migration and drained maintenance confirmation required");
    if (production) {
      const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
      requireGate(env.RELEASE_SHA === git("rev-parse", "HEAD") && !git("status", "--porcelain"),
        "staged SHA and clean checkout required");
    }
  }
  const connectionString = url.href;
  url.search = "";
  const client = new pg.Client({ connectionString: url.href, connectionTimeoutMillis: 10000,
    ssl: production ? { rejectUnauthorized: true } : false });
  try {
    await client.connect();
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    await verify(client, 14);
    await client.query("ROLLBACK");
    if (!apply) return;
    // Keep Prisma's own migration advisory lock enabled. Never retry an ambiguous failure.
    requireGate(!env.PRISMA_SCHEMA_DISABLE_ADVISORY_LOCK, "Prisma lock disabled");
    execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], {
      env: { ...env, DATABASE_URL: connectionString }, stdio: "pipe",
    });
    await verify(client, 15);
  } finally {
    await client.end();
  }
}

main().catch(error => {
  // Never echo connection details, Prisma output or driver messages.
  const safe = error instanceof GateError ? error.message :
    String(error.stderr ?? "").match(/\bP\d{4}\b/)?.[0] ?? "connection or command failed";
  console.error(`Release refused or interrupted: ${safe}. Inspect history before any retry.`);
  process.exitCode = 1;
});
