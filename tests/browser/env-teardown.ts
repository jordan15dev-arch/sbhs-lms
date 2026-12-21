import { spawnSync, type ChildProcess } from "node:child_process";
import type { Server } from "node:http";
import { existsSync, rmSync } from "node:fs";
import path from "node:path";

import {
  PHASE5_APP_PORT, PHASE5_AUTH_STATE_FILE, PHASE5_CLUSTER_DIR, PHASE5_RUNTIME_FILE,
} from "./env-shared";

const PG_BIN = "C:\\Program Files\\PostgreSQL\\18\\bin";

/**
 * Phase 5 teardown: stop the app server and the disposable cluster, then
 * delete the cluster directory and the temp runtime file (which holds the
 * ephemeral synthetic password). Screenshots under tests/browser/screenshots
 * are kept for the verification session; they are gitignored.
 */
export default async function globalTeardown() {
  const scanner = (globalThis as { __phase5Scanner?: Server }).__phase5Scanner;
  if (scanner) await new Promise<void>((resolve) => scanner.close(() => resolve()));
  const server = (globalThis as { __phase5Server?: ChildProcess }).__phase5Server;
  if (server?.pid) {
    spawnSync(`taskkill /PID ${server.pid} /T /F`, { shell: true, stdio: "ignore" });
  } else if (process.platform === "win32") {
    // Fallback if setup/teardown ever run in different processes: stop the
    // listener we started on the Phase 5 app port.
    const result = spawnSync(
      `powershell -NoProfile -Command "(Get-NetTCPConnection -LocalPort ${PHASE5_APP_PORT} -State Listen -ErrorAction SilentlyContinue).OwningProcess | Select-Object -First 1"`,
      { shell: true, encoding: "utf8" }
    );
    const pid = result.stdout?.trim();
    if (pid && /^\d+$/.test(pid)) {
      spawnSync(`taskkill /PID ${pid} /T /F`, { shell: true, stdio: "ignore" });
    }
  }
  await new Promise((resolve) => setTimeout(resolve, 500));

  (globalThis as { __phase5Db?: ChildProcess }).__phase5Db?.kill();
  if (process.env.PHASE5_PGLITE !== "1" && existsSync(PHASE5_CLUSTER_DIR)) {
    spawnSync(`"${path.join(PG_BIN, "pg_ctl.exe")}" -D "${PHASE5_CLUSTER_DIR}" stop -m fast`, {
      shell: true,
      stdio: "ignore",
    });
    rmSync(PHASE5_CLUSTER_DIR, { recursive: true, force: true });
  }
  rmSync(PHASE5_RUNTIME_FILE, { force: true });
  rmSync(PHASE5_AUTH_STATE_FILE, { force: true });
  console.log("[phase5] disposable env torn down (cluster + runtime file removed)");
}
