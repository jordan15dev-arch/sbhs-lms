// Applies pending Prisma migrations before `next build`.
//
// Vercel preview deployments share the project environment by default, so a
// preview build could otherwise migrate the production database. Preview
// builds skip this step entirely; set ALLOW_PREVIEW_MIGRATIONS=true only when
// the preview points at a disposable or dedicated preview database.
//
// Local builds (VERCEL_ENV unset) and production builds still migrate.
import { spawnSync } from "node:child_process";
import path from "node:path";

const vercelEnv = process.env.VERCEL_ENV;
const allowPreview = process.env.ALLOW_PREVIEW_MIGRATIONS === "true";

function target() {
  const raw = process.env.DATABASE_URL;
  if (!raw) return "DATABASE_URL is not set";
  try {
    const url = new URL(raw);
    return `${url.hostname}${url.port ? `:${url.port}` : ""}${url.pathname}`;
  } catch {
    return "DATABASE_URL is not a valid URL";
  }
}

if (vercelEnv === "preview" && !allowPreview) {
  console.log(
    `[migrate] Vercel preview build: skipping "prisma migrate deploy" to protect the database at ${target()}. ` +
      "Set ALLOW_PREVIEW_MIGRATIONS=true only if this preview has its own database."
  );
  process.exit(0);
}

console.log(`[migrate] Applying migrations to ${target()} (VERCEL_ENV=${vercelEnv ?? "unset"})`);

const binary = path.join(
  "node_modules",
  ".bin",
  process.platform === "win32" ? "prisma.cmd" : "prisma"
);
const result = spawnSync(binary, ["migrate", "deploy"], {
  stdio: "inherit",
  shell: process.platform === "win32",
  env: process.env
});

if (result.error) {
  console.error(`[migrate] Could not run prisma: ${result.error.message}`);
}

process.exit(result.status ?? 1);
