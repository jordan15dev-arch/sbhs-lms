import { fork, spawn, spawnSync, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer, type Server } from "node:http";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import path from "node:path";

import { hashPassword } from "better-auth/crypto";
import { Client } from "pg";
import {
  PHASE5_AUTH_STATE_FILE,
  PHASE5_BASE_URL,
  PHASE5_CLUSTER_DIR,
  PHASE5_DATABASE_URL,
  PHASE5_DB_NAME,
  PHASE5_DB_PORT,
  PHASE5_EMAILS,
  PHASE5_RUNTIME_FILE,
  PHASE5_TMP_ROOT,
  assertDisposableDatabaseUrl,
} from "./env-shared";

/**
 * Phase 5 disposable environment (globalSetup):
 * throwaway PostgreSQL cluster -> identity gate -> migrate -> seed synthetic
 * accounts (real Better Auth password hashes, ephemeral password) -> build
 * -> serve. The project's configured DATABASE_URL is never read; every step
 * uses the constructed disposable URL above. Teardown lives in env-teardown.ts.
 */
const PG_BIN = "C:\\Program Files\\PostgreSQL\\18\\bin";
const REPO_ROOT = path.resolve(__dirname, "../..");

function run(command: string, env: NodeJS.ProcessEnv = process.env, timeoutMs = 600_000) {
  const result = spawnSync(command, {
    cwd: REPO_ROOT,
    env,
    shell: true,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    timeout: timeoutMs,
  });
  const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
  if (result.error || result.status !== 0) {
    throw new Error(
      `Phase 5 setup command failed (${result.status ?? result.error}): ${command}\n${output.slice(-4000)}`
    );
  }
  return output;
}

function assertPortFree(port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: "127.0.0.1", port });
    socket.setTimeout(400);
    socket.once("connect", () => {
      socket.destroy();
      reject(new Error(`Port ${port} is already in use — refusing to reuse an unknown server.`));
    });
    socket.once("timeout", () => { socket.destroy(); resolve(); });
    socket.once("error", () => resolve());
  });
}

type TeacherReview = "PENDING" | "APPROVED" | "REJECTED" | null;

/**
 * Seeds via parameterized SQL with real Better Auth password hashes. The
 * generated Prisma client is ESM (`import.meta`) and cannot be loaded by
 * Playwright's setup transform, and no app module is imported here at all —
 * the disposable database is only ever written through this gated path.
 */
async function seed(db: Client, password: string) {
  const passwordHash = await hashPassword(password);
  const now = Date.now();
  const minutesAgo = (m: number) => new Date(now - m * 60_000);

  async function createUser(args: {
    id: string;
    name: string;
    email: string;
    role?: string | null;
    teacherReview?: TeacherReview;
    banned?: boolean;
    banReason?: string | null;
    banExpires?: Date | null;
    createdAt?: Date;
  }) {
    const createdAt = args.createdAt ?? new Date(now);
    await db.query(
      `INSERT INTO "User" (id, name, email, "emailVerified", "createdAt", "updatedAt", username, role, "teacherReview", banned, "banReason", "banExpires")
       VALUES ($1, $2, $3, true, $4, $4, $10, $5, $6, $7, $8, $9)`,
      [
        args.id, args.name, args.email, createdAt, args.role ?? null,
        args.teacherReview ?? null, args.banned ?? false, args.banReason ?? null, args.banExpires ?? null,
        // Better Auth usernames allow underscores, but not hyphens.
        args.email.split("@")[0].replaceAll("-", "_"),
      ]
    );
    await db.query(
      `INSERT INTO "Account" (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
       VALUES ($1, $2, 'credential', $2, $3, $4, $4)`,
      [`phase5-acct-${args.id}`, args.id, passwordHash, createdAt]
    );
  }

  await createUser({ id: "phase5-admin", name: "Phase5 Admin", email: PHASE5_EMAILS.admin, role: "admin" });
  await createUser({ id: "phase5-teacher", name: "Phase5 Teacher", email: PHASE5_EMAILS.teacher, role: "teacher", teacherReview: "APPROVED" });
  await createUser({ id: "phase5-teacher2", name: "Phase5 Teacher Two", email: PHASE5_EMAILS.teacher2, role: "teacher", teacherReview: "APPROVED" });
  await createUser({ id: "phase5-pending-teacher-main", name: "Phase5 Pending Teacher", email: PHASE5_EMAILS.pendingTeacher, role: "student", teacherReview: "PENDING", createdAt: minutesAgo(180) });
  await createUser({ id: "phase5-rejected-teacher", name: "Phase5 Rejected Teacher", email: PHASE5_EMAILS.rejectedTeacher, role: "student", teacherReview: "REJECTED" });
  await createUser({ id: "phase5-student1", name: "Phase5 Student One", email: PHASE5_EMAILS.student1, role: "student" });
  await createUser({ id: "phase5-student2", name: "Phase5 Student Two", email: PHASE5_EMAILS.student2, role: "student" });
  await createUser({
    id: "phase5-banned", name: "Phase5 Banned User", email: PHASE5_EMAILS.banned, role: "student",
    banned: true, banReason: "Synthetic Phase 5 ban", banExpires: new Date(now + 7 * 24 * 60 * 60_000),
  });
  for (let i = 1; i <= 21; i += 1) {
    const n = String(i).padStart(2, "0");
    await createUser({
      id: `phase5-pending-teacher-${i}`, name: `Pending Teacher ${n}`,
      email: `pending-teacher-${n}@phase5.test`, role: "student", teacherReview: "PENDING",
      createdAt: minutesAgo(40 - i),
    });
    await createUser({
      id: `phase5-pending-student-${i}`, name: `Pending Student ${n}`,
      email: `pending-student-${n}@phase5.test`, role: "student",
    });
  }

  async function createSubject(args: {
    id: string; title: string; description: string; gradeLevel: string; published: boolean;
  }) {
    await db.query(
      `INSERT INTO "SubjectDefinition" (id, title, description, "gradeLevelId", "updatedAt")
       SELECT $1, $2, $3, id, now() FROM "GradeLevel" WHERE code=$4`,
      [args.id, args.title, args.description, args.gradeLevel]
    );
    await db.query(
      `INSERT INTO "Subject" (id, title, description, published, "teacherId", "subjectDefinitionId", "juniorHighWorkflow", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, 'phase5-teacher', $1, false, $5, $5)`,
      [args.id, args.title, args.description, args.published, new Date(now)]
    );
  }
  await createSubject({ id: "phase5-subject-published", title: "Phase5 Science 10", description: "Synthetic published subject", gradeLevel: "GRADE_10", published: true });
  await createSubject({ id: "phase5-subject-draft", title: "Phase5 Draft Subject", description: "Synthetic draft subject", gradeLevel: "GRADE_9", published: false });
  await createSubject({ id: "phase5-subject-reassign", title: "Phase5 Reassign Subject", description: "Synthetic reassignment target", gradeLevel: "GRADE_8", published: true });

  async function enroll(studentId: string, status: string, enrolledAt: Date) {
    await db.query(
      `INSERT INTO "Enrollment" (id, "studentId", "subjectId", "enrolledAt", "reviewStatus")
       VALUES ($1, $2, 'phase5-subject-published', $3, $4)`,
      [`phase5-enroll-${studentId}`, studentId, enrolledAt, status]
    );
  }
  await enroll("phase5-student1", "APPROVED", minutesAgo(120));
  await enroll("phase5-student2", "PENDING", minutesAgo(90));

  // Phase 1A seeded academic content: one persisted PRELIM term with a
  // module, lesson, and activity for the enrolled student, plus a legacy
  // subject whose FINALS module exists but deliberately has NO SubjectTerm
  // row (oversight reads must synthesize defaults and persist nothing).
  await db.query(
    `INSERT INTO "SubjectTerm" (id, "subjectId", term, "createdAt", "updatedAt")
     VALUES ('phase5-term-prelim', 'phase5-subject-published', 'PRELIM', $1, $1)`,
    [new Date(now)],
  );
  await db.query(
    `INSERT INTO "Module" (id, title, position, term, "subjectId")
     VALUES ('phase5-module-prelim-1', 'Phase5 Module 1', 1, 'PRELIM', 'phase5-subject-published')`,
  );
  await db.query(
    `INSERT INTO "Lesson" (id, title, position, content, "moduleId")
     VALUES ('phase5-lesson-prelim-1', 'Phase5 Lesson 1', 1, 'Synthetic lesson content for Phase 1A impersonation verification.', 'phase5-module-prelim-1')`,
  );
  // Seeded CLEAN attachment for teacher/student attachment UI specs.
  // The storageKey is a gate-test style key; minting is offline, so
  // the download href renders without any provider asset existing.
  await db.query(
    `INSERT INTO "Attachment" (id, "lessonId", "storageKey", "fileName", "mimeType", "sizeBytes", "scanStatus", position, "uploadedById", "createdAt")
     VALUES ('phase5-attachment-seed', 'phase5-lesson-prelim-1', 'sbhs/phase5-subject-published/lesson/phase5-lesson-prelim-1/gate-seed-worksheet.pdf', 'Gate worksheet.pdf', 'application/pdf', 2048, 'CLEAN', 0, 'phase5-teacher', $1)`,
    [new Date(now)],
  );
  await db.query(
    `INSERT INTO "Assessment" (id, "subjectTermId", "moduleId", scope, type, title, instructions, "maxScore", position, "createdAt", "updatedAt")
     VALUES ('phase5-assessment-prelim-1', 'phase5-term-prelim', 'phase5-module-prelim-1', 'MODULE', 'ACTIVITY', 'Phase5 Activity 1', 'Answer the synthetic Phase 1A activity.', 100, 1, $1, $1)`,
    [new Date(now)],
  );
  await createSubject({ id: "phase5-subject-legacy", title: "Phase5 Legacy Science 9", description: "Synthetic legacy subject without term rows", gradeLevel: "GRADE_9", published: true });
  await db.query(
    `INSERT INTO "Module" (id, title, position, term, "subjectId")
     VALUES ('phase5-legacy-module-finals', 'Phase5 Legacy Module 1', 1, 'FINALS', 'phase5-subject-legacy')`,
  );
  await db.query(
    `INSERT INTO "Lesson" (id, title, position, content, "moduleId")
     VALUES ('phase5-legacy-lesson-finals', 'Phase5 Legacy Lesson 1', 1, 'Synthetic legacy lesson content.', 'phase5-legacy-module-finals')`,
  );
  for (let i = 1; i <= 21; i += 1) {
    await enroll(`phase5-pending-student-${i}`, "PENDING", minutesAgo(30 - i));
  }
}

export default async function globalSetup() {
  const lite = process.env.PHASE5_PGLITE === "1";
  assertDisposableDatabaseUrl(PHASE5_DATABASE_URL);
  if (!lite && !existsSync(path.join(PG_BIN, "initdb.exe"))) {
    throw new Error(`PostgreSQL 18 binaries not found at ${PG_BIN}`);
  }
  await assertPortFree(PHASE5_DB_PORT);
  await assertPortFree(3105);

  mkdirSync(PHASE5_TMP_ROOT, { recursive: true });
  if (!lite) rmSync(PHASE5_CLUSTER_DIR, { recursive: true, force: true });
  const clusterLog = path.join(PHASE5_TMP_ROOT, "sbhs-phase5-pg18.log");

  let server: ChildProcess | undefined;
  let embedded: ChildProcess | undefined;
  const stopServer = () => {
    if (server?.pid) {
      spawnSync(`taskkill /PID ${server.pid} /T /F`, { shell: true, stdio: "ignore" });
      server = undefined;
    }
  };

  try {
    if (lite) {
      embedded = fork(path.join(__dirname, "disposable-pglite.mjs"), [String(PHASE5_DB_PORT)]);
      (globalThis as { __phase5Db?: ChildProcess }).__phase5Db = embedded;
      const child = embedded;
      await new Promise<void>((resolve, reject) => {
        child.once("message", () => resolve());
        child.once("error", reject);
        child.once("exit", () => reject(new Error("Disposable PGlite failed to start.")));
      });
    } else {
    run(`"${path.join(PG_BIN, "initdb.exe")}" -D "${PHASE5_CLUSTER_DIR}" -U postgres --auth=trust -E UTF8`);
    // pg_ctl start daemonizes postgres; piped stdio would stall spawnSync on
    // the inherited handles, so start it detached and poll readiness instead.
    const startResult = spawnSync(
      `"${path.join(PG_BIN, "pg_ctl.exe")}" -D "${PHASE5_CLUSTER_DIR}" -l "${clusterLog}" -o "-p ${PHASE5_DB_PORT}" start`,
      { shell: true, stdio: "ignore", timeout: 60_000 }
    );
    if (startResult.status !== 0) {
      throw new Error(`pg_ctl start failed with status ${startResult.status ?? startResult.error}`);
    }
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const probe = new Client({
        connectionString: `postgresql://postgres@localhost:${PHASE5_DB_PORT}/postgres`,
      });
      try {
        await probe.connect();
        await probe.end();
        break;
      } catch {
        if (attempt === 59) throw new Error("Disposable PostgreSQL did not become ready in 30s");
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }

    const admin = new Client({ connectionString: `postgresql://postgres@localhost:${PHASE5_DB_PORT}/postgres` });
    await admin.connect();
    await admin.query(`CREATE DATABASE "${PHASE5_DB_NAME}"`);
    await admin.end();
    }

    // Identity gate: the target database must be empty before migrating.
    const gate = new Client({ connectionString: PHASE5_DATABASE_URL });
    await gate.connect();
    const { rows } = await gate.query(
      `SELECT (SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public')
        + (SELECT count(*) FROM pg_type WHERE typtype='e')
        + (SELECT count(*) FROM pg_namespace WHERE nspname NOT LIKE 'pg_%' AND nspname NOT IN ('information_schema','public')) AS n`
    );
    await gate.end();
    if (Number(rows[0].n) !== 0) {
      throw new Error(`Disposable database ${PHASE5_DB_NAME} is not empty (${rows[0].n} tables) — refusing to migrate.`);
    }

    const password = `P5!${randomBytes(18).toString("base64url")}`;
    const secret = randomBytes(32).toString("hex");
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      DATABASE_URL: PHASE5_DATABASE_URL,
      RESEND_API_KEY: "",
      GOOGLE_CLIENT_ID: "",
      GOOGLE_CLIENT_SECRET: "",
      BETTER_AUTH_SECRET: secret,
      BETTER_AUTH_URL: PHASE5_BASE_URL,
      PHASE5_TEST_PASSWORD: password,
      PHASE5_BASE_URL,
      // Teacher attachments E2E (FIL/*): uploads sign + register for
      // real against a test-only scanner fixture (below), so clean
      // files reach CLEAN and EICAR-bearing files are rejected —
      // unscanned files still never become CLEAN (FIL-03).
      ATTACHMENTS_ENABLED: "true",
      ATTACHMENTS_CLAMAV_URL: "http://127.0.0.1:18099",
    };
    process.env.DATABASE_URL = PHASE5_DATABASE_URL;
    process.env.BETTER_AUTH_SECRET = secret;
    process.env.BETTER_AUTH_URL = PHASE5_BASE_URL;
    process.env.PHASE5_TEST_PASSWORD = password;
    process.env.PHASE5_BASE_URL = PHASE5_BASE_URL;

    // Runtime credentials live only in the temp dir (never in the repo).
    writeFileSync(PHASE5_RUNTIME_FILE, JSON.stringify({
      password, baseUrl: PHASE5_BASE_URL, databaseUrl: PHASE5_DATABASE_URL,
    }), "utf8");

    const migrateOutput = run("npx prisma migrate deploy", env);
    if (!migrateOutput.includes("migrations")) {
      throw new Error("Unexpected migrate output — aborting before seed.");
    }

    const seedClient = new Client({ connectionString: PHASE5_DATABASE_URL });
    await seedClient.connect();
    try {
      await seed(seedClient, password);
    } finally {
      await seedClient.end();
    }

    const buildOutput = run("npm run build", env, 900_000);
    if (/migrate deploy|\[migrate\]|Applying migration/i.test(buildOutput)) {
      throw new Error("Build unexpectedly invoked database migration.");
    }

    // Test-only ClamAV REST fixture: scans request bytes for the
    // EICAR test string, everything else is clean. Disposable test
    // infrastructure only — production requires a real scanner
    // (FIL-03 launch gate).
    const scannerServer = createServer((req, res) => {
      if (req.method !== "POST") { res.writeHead(404).end(); return; }
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => {
        const infected = Buffer.concat(chunks).includes("EICAR-STANDARD-ANTIVIRUS-TEST-FILE");
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(infected ? { status: "FOUND", message: "Eicar-Test-File" } : { status: "OK" }));
      });
    });
    await new Promise<void>((resolve) => scannerServer.listen(18099, "127.0.0.1", resolve));
    (globalThis as { __phase5Scanner?: Server }).__phase5Scanner = scannerServer;

    const serverOutput: string[] = [];
    server = spawn("npx next start -p 3105", { cwd: REPO_ROOT, env, shell: true });
    (globalThis as { __phase5Server?: ChildProcess }).__phase5Server = server;
    server.stdout?.on("data", (chunk) => serverOutput.push(String(chunk)));
    server.stderr?.on("data", (chunk) => serverOutput.push(String(chunk)));

    const deadline = Date.now() + 180_000;
    for (;;) {
      if (server.exitCode !== null) {
        throw new Error(`App server exited early:\n${serverOutput.join("").slice(-3000)}`);
      }
      try {
        const response = await fetch(`${PHASE5_BASE_URL}/auth/sign-in`, { signal: AbortSignal.timeout(5_000) });
        if (response.ok) break;
      } catch { /* not up yet */ }
      if (Date.now() > deadline) {
        throw new Error(`App server did not become ready:\n${serverOutput.join("").slice(-3000)}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
    // One API sign-in seeds a shared admin storageState for the whole run so
    // per-test UI logins cannot trip Better Auth rate limiting ("Too many
    // requests" observed 2026-12-14). The UI login path itself stays covered
    // by auth-smoke.spec.ts on a fresh context. State lives only in temp.
    // Same endpoint the UI uses for email identifiers (signInEmail).
    const loginResponse = await fetch(`${PHASE5_BASE_URL}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: PHASE5_BASE_URL },
      body: JSON.stringify({ email: PHASE5_EMAILS.admin, password }),
    });
    if (!loginResponse.ok) {
      throw new Error(`Storage-state sign-in failed: HTTP ${loginResponse.status} ${await loginResponse.text()}`);
    }
    const cookies = loginResponse.headers.getSetCookie().map((header) => {
      const [pair, ...attrs] = header.split(";").map((part) => part.trim());
      const eq = pair.indexOf("=");
      const expiresAttr = attrs.find((attr) => attr.toLowerCase().startsWith("expires="));
      return {
        name: pair.slice(0, eq),
        value: pair.slice(eq + 1),
        domain: "localhost",
        path: "/",
        expires: expiresAttr ? Date.parse(expiresAttr.slice("expires=".length)) / 1000 : -1,
        httpOnly: attrs.some((attr) => attr.toLowerCase() === "httponly"),
        secure: attrs.some((attr) => attr.toLowerCase() === "secure"),
        sameSite: "Lax" as const,
      };
    });
    writeFileSync(PHASE5_AUTH_STATE_FILE, JSON.stringify({ cookies, origins: [] }), "utf8");

    console.log(`[phase5] disposable env ready at ${PHASE5_BASE_URL} (db ${PHASE5_DB_NAME} on :${PHASE5_DB_PORT})`);
  } catch (error) {
    stopServer();
    embedded?.kill();
    if (!lite) {
      spawnSync(`"${path.join(PG_BIN, "pg_ctl.exe")}" -D "${PHASE5_CLUSTER_DIR}" stop -m fast`, { shell: true, stdio: "ignore" });
      rmSync(PHASE5_CLUSTER_DIR, { recursive: true, force: true });
    }
    rmSync(PHASE5_RUNTIME_FILE, { force: true });
    rmSync(PHASE5_AUTH_STATE_FILE, { force: true });
    throw error;
  }
}
