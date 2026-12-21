import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Shared constants for the Phase 5 disposable browser-test environment.
 * The database URL is constructed here (never read from the project's
 * configured DATABASE_URL) and guarded before every use: it must point at
 * localhost and carry the phase5 database name.
 */
export const PHASE5_DB_PORT = 55433;
export const PHASE5_APP_PORT = 3105;
export const PHASE5_DB_NAME = "sbhs_phase5";

export const PHASE5_TMP_ROOT = path.join(os.tmpdir(), "opencode");
export const PHASE5_CLUSTER_DIR = path.join(PHASE5_TMP_ROOT, "sbhs-phase5-pg18");
export const PHASE5_RUNTIME_FILE = path.join(PHASE5_TMP_ROOT, "sbhs-phase5-runtime.json");
/** Playwright storageState with the synthetic admin session (temp only, deleted at teardown). */
export const PHASE5_AUTH_STATE_FILE = path.join(PHASE5_TMP_ROOT, "sbhs-phase5-auth-state.json");

export const PHASE5_DATABASE_URL =
  process.env.PHASE5_PGLITE === "1"
    ? `postgresql://postgres@127.0.0.1:${PHASE5_DB_PORT}/${PHASE5_DB_NAME}?sslmode=disable`
    : `postgresql://postgres@localhost:${PHASE5_DB_PORT}/${PHASE5_DB_NAME}`;
export const PHASE5_BASE_URL = `http://localhost:${PHASE5_APP_PORT}`;

export const PHASE5_EMAILS = {
  admin: "phase5-admin@phase5.test",
  teacher: "phase5-teacher@phase5.test",
  teacher2: "phase5-teacher2@phase5.test",
  pendingTeacher: "phase5-pending-teacher@phase5.test",
  rejectedTeacher: "phase5-rejected-teacher@phase5.test",
  student1: "phase5-student1@phase5.test",
  student2: "phase5-student2@phase5.test",
  banned: "phase5-banned@phase5.test",
} as const;

export interface Phase5Runtime {
  password: string;
  baseUrl: string;
  databaseUrl: string;
}

export function assertDisposableDatabaseUrl(url: string): void {
  const parsed = new URL(url);
  const hostOk = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  if (!hostOk || !parsed.pathname.includes("phase5")) {
    throw new Error(
      `Refusing to use non-disposable database target: ${parsed.hostname}${parsed.pathname}`
    );
  }
}

export function loadPhase5Runtime(): Phase5Runtime {
  if (process.env.PHASE5_TEST_PASSWORD) {
    return {
      password: process.env.PHASE5_TEST_PASSWORD,
      baseUrl: process.env.PHASE5_BASE_URL ?? PHASE5_BASE_URL,
      databaseUrl: process.env.DATABASE_URL ?? PHASE5_DATABASE_URL,
    };
  }
  if (!existsSync(PHASE5_RUNTIME_FILE)) {
    throw new Error(
      "Phase 5 runtime file not found — run via the Playwright globalSetup (npm run test:browser)."
    );
  }
  return JSON.parse(readFileSync(PHASE5_RUNTIME_FILE, "utf8")) as Phase5Runtime;
}
