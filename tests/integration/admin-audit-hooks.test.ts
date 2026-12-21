import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { after, before, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { admin } from "better-auth/plugins";
import type { BetterAuthPlugin } from "@better-auth/core";
import type { PrismaClient } from "@/generated/prisma/client";
import type {
  adminPlugins,
  sbhsDatabaseHooks as SbhsDatabaseHooksType,
} from "@/server/auth/admin-audit-plugin";

// Spike findings (Better Auth 1.7.28, verified by this suite):
// - Custom-plugin before/after hooks fire on handler-dispatched calls.
// - The WeakMap snapshot stash keyed by ctx.context survives from before to
//   after (asserted via USER_BANNED before/after below).
// - databaseHooks receive the endpoint context (path/body), so the
//   remove-user guard can throw a descriptive APIError.
// - `/admin/set-role` under disabledPaths answers 404 through the handler.
// The prisma singleton is imported dynamically AFTER DATABASE_URL points at
// PGlite (before hook) so no test poisons it with a placeholder URL.

const PASSWORD = "Password123!";
const ORIGIN = "http://localhost:3000";

type AdminPathToAction = typeof import("@/server/auth/admin-audit-plugin")["adminPathToAction"];

function buildTestAuth(
  prismaClient: PrismaClient,
  hooks: typeof SbhsDatabaseHooksType,
  plugins: ReturnType<typeof adminPlugins>,
) {
  return betterAuth({
    baseURL: ORIGIN,
    secret: "test-secret-for-admin-audit-hooks-0123456789",
    database: prismaAdapter(prismaClient, { provider: "postgresql", transaction: true }),
    emailAndPassword: { enabled: true, requireEmailVerification: false },
    disabledPaths: ["/admin/set-role", "/admin/update-user"],
    databaseHooks: hooks,
    plugins: [...plugins],
  });
}

let prisma: PrismaClient;
let mapPath: AdminPathToAction;
type DatabaseHooks = typeof import("@/server/auth/admin-audit-plugin")["sbhsDatabaseHooks"];
let databaseHooks: DatabaseHooks;
let stopServer: () => Promise<void>;
let closeDb: () => Promise<void>;
let instance: ReturnType<typeof buildTestAuth>;
let admin1: { id: string };
let admin2: { id: string };
let student1: { id: string };
let teacher1: { id: string };
let clean1: { id: string };
let adminCookie: string;
let studentCookie: string;

before(async () => {
  const db = await PGlite.create();
  const server = new PGLiteSocketServer({ db, host: "127.0.0.1", port: 0, maxConnections: 10 });
  await server.start();
  stopServer = () => server.stop();
  closeDb = () => db.close();
  // This test file runs in its own Node test process. Never use the configured database.
  process.env.DATABASE_URL = `postgresql://postgres@${server.getServerConn()}/postgres`;
  prisma = (await import("@/server/db/prisma")).prisma;
  const plugin = await import("@/server/auth/admin-audit-plugin");
  mapPath = plugin.adminPathToAction;
  databaseHooks = plugin.sbhsDatabaseHooks;

  const directory = "prisma/migrations";
  const migrations = (await readdir(directory, { withFileTypes: true }))
    .filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
  for (const migration of migrations) {
    await db.exec(await readFile(`${directory}/${migration}/migration.sql`, "utf8"));
  }

  instance = buildTestAuth(prisma, plugin.sbhsDatabaseHooks, plugin.adminPlugins());

  admin1 = await signUp("admin1@example.org");
  admin2 = await signUp("admin2@example.org");
  student1 = await signUp("student1@example.org");
  teacher1 = await signUp("teacher1@example.org");
  clean1 = await signUp("clean1@example.org");
  await prisma.user.update({ where: { id: admin1.id }, data: { role: "admin", emailVerified: true } });
  await prisma.user.update({ where: { id: admin2.id }, data: { role: "admin", emailVerified: true } });
  await prisma.user.update({ where: { id: student1.id }, data: { role: "student", emailVerified: true } });
  await prisma.user.update({ where: { id: teacher1.id }, data: { role: "teacher", teacherReview: "APPROVED", emailVerified: true } });
  await prisma.user.update({ where: { id: clean1.id }, data: { role: "student", emailVerified: true } });
  await prisma.subjectDefinition.create({
    data: { id: "def-shared", title: "Math", gradeLevel: { connect: { code: "GRADE_10" } } }
  });
  await prisma.subject.create({ data: { id: "subT", title: "Math", teacherId: teacher1.id, subjectDefinitionId: "def-shared" } });
  adminCookie = await cookieFor("admin1@example.org");
  studentCookie = await cookieFor("student1@example.org");
});

after(async () => {
  await prisma.$disconnect();
  await stopServer();
  await closeDb();
});

async function signUp(email: string) {
  const result = await instance.api.signUpEmail({ body: { email, name: email, password: PASSWORD } });
  return result.user;
}

async function cookieFor(email: string) {
  const response = await instance.handler(new Request(`${ORIGIN}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN },
    body: JSON.stringify({ email, password: PASSWORD }),
  }));
  assert.equal(response.status, 200);
  const pairs = response.headers.getSetCookie()
    .filter(c => c.startsWith("better-auth.session_token="))
    .map(c => c.split(";")[0]);
  assert.ok(pairs.length, "session cookie issued");
  return pairs.join("; ");
}

async function post(path: string, cookie: string, body: unknown) {
  return instance.handler(new Request(`${ORIGIN}/api/auth${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN, cookie },
    body: JSON.stringify(body),
  }));
}

const audits = (action: string) =>
  prisma.auditEvent.findMany({ where: { action: action as never }, orderBy: { createdAt: "asc" } });

test("admin path mapping covers every audited endpoint", () => {
  assert.equal(mapPath("/admin/ban-user"), "USER_BANNED");
  assert.equal(mapPath("/admin/unban-user"), "USER_UNBANNED");
  assert.equal(mapPath("/admin/remove-user"), "USER_DELETED");
  assert.equal(mapPath("/admin/impersonate-user"), "IMPERSONATED");
  assert.equal(mapPath("/admin/stop-impersonating"), "IMPERSONATION_STOPPED");
  assert.equal(mapPath("/admin/revoke-user-session"), "SESSION_REVOKED");
  assert.equal(mapPath("/admin/revoke-user-sessions"), "SESSIONS_REVOKED");
  assert.equal(mapPath("/admin/set-user-password"), "PASSWORD_SET");
  assert.equal(mapPath("/admin/create-user"), "USER_CREATED");
  assert.equal(mapPath("/admin/update-user"), "USER_UPDATED");
  assert.equal(mapPath("/sign-in/email"), null);
});

test("production dispatch selects all ten application handlers and closes both domain-only routes", async () => {
  const { auth } = await import("@/server/auth/auth");
  const { adminAuditPlugin } = await import("@/server/auth/admin-audit-plugin");
  const replacements = Object.entries(adminAuditPlugin.endpoints);
  const plugins: readonly BetterAuthPlugin[] = auth.options.plugins;
  const keys = new Set<string>();
  const routes = new Map<string, Set<string>>();
  for (const plugin of plugins) {
    for (const [key, endpoint] of Object.entries(plugin.endpoints ?? {})) {
      assert.ok(!keys.has(key), `duplicate API key ${key} in ${plugin.id}`);
      keys.add(key);
      if (!endpoint.path) continue;
      const methods = routes.get(endpoint.path) ?? new Set<string>();
      for (const method of [endpoint.options.method ?? "*"].flat()) {
        assert.ok(!methods.has(method) && !methods.has("*") && !(method === "*" && methods.size),
          `duplicate ${method} ${endpoint.path} in ${plugin.id}`);
        methods.add(method);
      }
      routes.set(endpoint.path, methods);
    }
  }
  for (const key of Object.keys(admin().endpoints)) assert.ok(keys.has(key), `missing admin API: ${key}`);
  assert.equal(replacements.length, 10);
  for (const [key, endpoint] of replacements) {
    const selected = (auth.api as unknown as Record<string, { options: unknown; path: string }>)[key];
    assert.equal(selected.path, endpoint.path);
    assert.equal(selected.options, endpoint.options, key);
  }
  const options = (auth as unknown as { options: { disabledPaths?: string[] } }).options;
  assert.ok(options.disabledPaths?.includes("/admin/set-role"));
  assert.ok(options.disabledPaths?.includes("/admin/update-user"));
});

test("admin endpoints are audited and guarded end to end", async () => {
  // Ban: audited with before/after snapshot (spike proof for the stash).
  const ban = await post("/admin/ban-user", adminCookie, { userId: student1.id, banReason: "Test" });
  assert.equal(ban.status, 200);
  const banAudits = await audits("USER_BANNED");
  assert.equal(banAudits.length, 1);
  assert.equal(banAudits[0].actorId, admin1.id);
  assert.equal(banAudits[0].targetId, student1.id);
  assert.deepEqual(banAudits[0].before, {
    id: student1.id, name: "student1@example.org", email: "student1@example.org",
    role: "student", teacherReview: null, banned: false, banReason: null, banExpires: null, emailVerified: true,
  });
  assert.equal((banAudits[0].after as { banned?: unknown })?.banned, true);

  // Failed ban (non-admin actor) writes no audit.
  const forbidden = await post("/admin/ban-user", studentCookie, { userId: admin1.id });
  assert.ok([401, 403].includes(forbidden.status), `expected auth failure, got ${forbidden.status}`); // sessions revoked by ban → 401
  assert.equal((await audits("USER_BANNED")).length, 1);

  // Unban + set-password (no secret material in the audit row).
  await instance.api.unbanUser({ headers: { cookie: adminCookie }, body: { userId: student1.id } });
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: student1.id } })).banned, false);
  assert.equal((await audits("USER_UNBANNED")).length, 1);
  const newPassword = "N3wPassword456!";
  assert.equal((await post("/admin/set-user-password", adminCookie, { userId: student1.id, newPassword })).status, 200);
  const pwAudits = await audits("PASSWORD_SET");
  assert.equal(pwAudits.length, 1);
  assert.ok(!JSON.stringify(pwAudits[0]).includes(newPassword));

  // Role smuggle via update-user is rejected before the endpoint runs.
  const smuggle = await post("/admin/update-user", adminCookie, { userId: student1.id, data: { role: "admin" } });
  assert.equal(smuggle.status, 404);
  await assert.rejects(instance.api.adminUpdateUser({ headers: { cookie: adminCookie },
    body: { userId: student1.id, data: { name: "No edit" } } }), { status: "NOT_FOUND" });
  await assert.rejects(instance.api.setRole({ headers: { cookie: adminCookie },
    body: { userId: student1.id, role: "admin" } }), { status: "NOT_FOUND" });
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: student1.id } })).role, "student");
  assert.equal((await audits("USER_UPDATED")).length, 0);

  // Bare set-role endpoint is disabled.
  assert.equal((await post("/admin/set-role", adminCookie, { userId: student1.id, role: "admin" })).status, 404);
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: student1.id } })).role, "student");

  // Guarded delete: teacher with subjects blocked, clean user deletable.
  const blocked = await post("/admin/remove-user", adminCookie, { userId: teacher1.id });
  assert.equal(blocked.status, 400);
  assert.match(await blocked.text(), /cannot be deleted yet/);
  assert.ok(await prisma.user.findUnique({ where: { id: teacher1.id } }));
  assert.equal((await audits("USER_DELETED")).length, 0);
  assert.equal((await post("/admin/remove-user", adminCookie, { userId: clean1.id })).status, 200);
  const delAudits = await audits("USER_DELETED");
  assert.equal(delAudits.length, 1);
  assert.equal(delAudits[0].targetId, clean1.id);
  assert.equal(await prisma.user.findUnique({ where: { id: clean1.id } }), null);

  // Create-user cannot mint authority (ADR 0001 §3): teacher/admin roles —
  // scalar, array, or smuggled nested — are rejected before creation, and
  // no account or audit record is left behind. The database-hook backstop
  // rejects the same shapes below the HTTP layer.
  for (const [i, role] of ["teacher", "admin", ["teacher"], ["student", "admin"], "superadmin"]
    .entries()) {
    const rejected = await post("/admin/create-user", adminCookie, {
      email: `rejected-${i}@example.org`, name: "Rejected", password: PASSWORD, role,
    });
    assert.equal(rejected.status, 400, `role ${JSON.stringify(role)} must be rejected`);
    assert.equal(await prisma.user.findUnique({ where: { email: `rejected-${i}@example.org` } }), null);
  }
  const nested = await post("/admin/create-user", adminCookie, {
    email: "nested@example.org", name: "Nested", password: PASSWORD,
    role: "student", data: { role: "admin" },
  });
  assert.equal(nested.status, 400);
  assert.equal(await prisma.user.findUnique({ where: { email: "nested@example.org" } }), null);
  await assert.rejects(
    databaseHooks.user.create.before(
      { role: "teacher" },
      { path: "/admin/create-user" },
    ),
    /created as Student/);

  // Student creation still works (explicit or defaulted) and is audited as
  // a plain account — no auto-approved teacher review.
  const candidate = { email: "newstudent@example.org", name: "New Student", password: PASSWORD };
  for (const fields of [{ banned: true }, { data: { emailVerified: true, teacherReview: "APPROVED" } },
    { data: { emailVerified: "true" } }, { data: { banExpires: null } }]) {
    assert.equal((await post("/admin/create-user", adminCookie, { ...candidate, ...fields })).status, 400);
  }
  await assert.rejects(instance.api.createUser({ body: candidate }), { status: "UNAUTHORIZED" });
  assert.notEqual((await post("/admin/create-user", studentCookie, { ...candidate, data: { emailVerified: true } })).status, 200);
  assert.equal(await prisma.user.findUnique({ where: { email: candidate.email } }), null);
  assert.equal((await audits("USER_CREATED")).length, 0);
  const created = await post("/admin/create-user", adminCookie, {
    ...candidate, role: "student", data: { emailVerified: true },
  });
  assert.equal(created.status, 200);
  const newStudent = await prisma.user.findUniqueOrThrow({ where: { email: "newstudent@example.org" } });
  assert.equal(newStudent.role, "student");
  assert.equal(newStudent.teacherReview, null);
  assert.equal(newStudent.emailVerified, true);
  assert.equal(((await audits("USER_CREATED"))[0].after as { emailVerified: boolean }).emailVerified, true);
  const defaulted = await post("/admin/create-user", adminCookie, {
    email: "defaulted@example.org", name: "Defaulted", password: PASSWORD,
  });
  assert.equal(defaulted.status, 200);
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { email: "defaulted@example.org" } })).role, "student");
  assert.equal((await audits("USER_CREATED")).length, 2);

  // Impersonate + stop: both audited, actor stays the admin.
  await assert.rejects(instance.api.impersonateUser({
    headers: { cookie: adminCookie }, body: { userId: admin2.id },
  }), { status: "FORBIDDEN" });
  assert.equal((await audits("IMPERSONATED")).length, 0);
  const impersonated = await post("/admin/impersonate-user", adminCookie, { userId: student1.id });
  assert.ok(impersonated.status === 200, `impersonate failed: ${impersonated.status} ${await impersonated.text()}`);
  const impAudits = await audits("IMPERSONATED");
  assert.equal(impAudits.length, 1);
  assert.equal(impAudits[0].actorId, admin1.id);
  assert.equal(impAudits[0].targetId, student1.id);
  const jar = new Map<string, string>();
  for (const cookie of impersonated.headers.getSetCookie()) {
    const pair = cookie.split(";")[0];
    jar.set(pair.split("=")[0], pair); // last wins, like a browser cookie jar
  }
  const allCookies = [...jar.values()].join("; ");
  assert.ok(allCookies.includes("admin_session"), "admin session cookie issued");
  const stopped = await post("/admin/stop-impersonating", allCookies, {});
  assert.ok(stopped.status === 200, `stop failed: ${stopped.status} ${await stopped.text()}`);
  const stopAudits = await audits("IMPERSONATION_STOPPED");
  assert.equal(stopAudits.length, 1);
  assert.equal(stopAudits[0].actorId, admin1.id);

  // Last-admin guard on the endpoint path, sequentially deterministic:
  // admin1 bans admin2 (allowed, one admin remains), then the database-hook
  // guard refuses to ban/demote the now-last active administrator admin1.
  // (True concurrent cross-bans serialize on the session advisory lock in
  // production Postgres; PGlite's socket server multiplexes all connections
  // onto one backend session — verified by pid probe — so session locks
  // cannot block there and concurrency is not asserted in this harness.)
  assert.equal((await post("/admin/ban-user", adminCookie, { userId: admin2.id })).status, 200);
  await assert.rejects(
    databaseHooks.user.update.before(
      { banned: true },
      { path: "/admin/ban-user", body: { userId: admin1.id } },
    ),
    /last active administrator/,
  );
  const admins = await prisma.user.findMany({ where: { role: "admin" } });
  assert.equal(admins.filter(u => u.emailVerified && !u.banned).length, 1);
});

test("phase 1B: audit/business failures roll back together; revoke attribution is exact and deduplicated", async () => {
  const victim = await signUp("phase1b-victim@example.org");
  await prisma.user.update({ where: { id: victim.id }, data: { role: "student", emailVerified: true } });
  const victimCookie = await cookieFor("phase1b-victim@example.org");
  assert.ok(victimCookie.includes("better-auth.session_token="));
  const sessionsOf = (userId: string) => prisma.session.findMany({ where: { userId } });

  const failAuditFor = async (targetId: string) => {
    await prisma.$executeRawUnsafe(
      `CREATE OR REPLACE FUNCTION fail_audit_insert() RETURNS trigger LANGUAGE plpgsql AS $$
       BEGIN IF NEW."targetId" = '${targetId}' THEN RAISE EXCEPTION 'injected audit failure'; END IF; RETURN NEW; END $$`,
    );
    await prisma.$executeRawUnsafe(
      `DROP TRIGGER IF EXISTS fail_audit ON "AuditEvent";
       CREATE TRIGGER fail_audit BEFORE INSERT ON "AuditEvent"
       FOR EACH ROW EXECUTE FUNCTION fail_audit_insert()`,
    );
  };
  const clearAuditFailure = async () => {
    await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS fail_audit ON "AuditEvent"`);
  };

  try {
    // (a) Audit-insert failure rolls the ban AND its session wipe back.
    const sessionsBeforeBan = (await sessionsOf(victim.id)).length;
    assert.ok(sessionsBeforeBan >= 1);
    await failAuditFor(victim.id);
    const failedBan = await post("/admin/ban-user", adminCookie, { userId: victim.id, banReason: "Phase1B" });
    assert.notEqual(failedBan.status, 200, await failedBan.text());
    const afterFailedBan = await prisma.user.findUniqueOrThrow({ where: { id: victim.id } });
    assert.equal(afterFailedBan.banned, false);
    assert.equal((await sessionsOf(victim.id)).length, sessionsBeforeBan, "victim sessions must survive the rolled-back ban");
    assert.equal((await audits("USER_BANNED")).filter(a => a.targetId === victim.id).length, 0);

    // Guard lock was released on the failure path: retrying (trigger still
    // present would fail again, so clear it) succeeds promptly.
    await clearAuditFailure();
    const retriedBan = await post("/admin/ban-user", adminCookie, { userId: victim.id, banReason: "Phase1B" });
    assert.equal(retriedBan.status, 200, await retriedBan.text());
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: victim.id } })).banned, true);
    assert.equal((await sessionsOf(victim.id)).length, 0);
    assert.equal((await audits("USER_BANNED")).filter(a => a.targetId === victim.id).length, 1);
    assert.equal((await post("/admin/unban-user", adminCookie, { userId: victim.id })).status, 200);

    // (b) Business-write failure rolls the audit record back: no orphan event.
    await prisma.$executeRawUnsafe(
      `CREATE OR REPLACE FUNCTION fail_business_update() RETURNS trigger LANGUAGE plpgsql AS $$
       BEGIN IF NEW.id = '${victim.id}' AND NEW.banned AND NOT OLD.banned THEN RAISE EXCEPTION 'injected business failure'; END IF; RETURN NEW; END $$`,
    );
    await prisma.$executeRawUnsafe(
      `DROP TRIGGER IF EXISTS fail_business ON "User";
       CREATE TRIGGER fail_business BEFORE UPDATE ON "User"
       FOR EACH ROW EXECUTE FUNCTION fail_business_update()`,
    );
    const failedBusiness = await post("/admin/ban-user", adminCookie, { userId: victim.id });
    assert.notEqual(failedBusiness.status, 200, await failedBusiness.text());
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: victim.id } })).banned, false);
    assert.equal((await audits("USER_BANNED")).filter(a => a.targetId === victim.id).length, 1, "only the earlier committed ban is audited");
    await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS fail_business ON "User"`);
    // Guard released again: a normal mutation succeeds immediately after.
    assert.equal((await post("/admin/unban-user", adminCookie, { userId: victim.id })).status, 200);

    // (c) Set-password with failing audit keeps the OLD password working.
    await failAuditFor(victim.id);
    const failedPw = await post("/admin/set-user-password", adminCookie, { userId: victim.id, newPassword: "N3wPassword789!" });
    assert.notEqual(failedPw.status, 200, await failedPw.text());
    await clearAuditFailure();
    const oldPwLogin = await instance.handler(new Request(`${ORIGIN}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: JSON.stringify({ email: "phase1b-victim@example.org", password: PASSWORD }),
    }));
    assert.equal(oldPwLogin.status, 200, "old password must still work after rolled-back set-password");
    assert.equal((await audits("PASSWORD_SET")).filter(a => a.targetId === victim.id).length, 0);
    const okPw = await post("/admin/set-user-password", adminCookie, { userId: victim.id, newPassword: "N3wPassword789!" });
    assert.equal(okPw.status, 200, await okPw.text());
    assert.equal((await audits("PASSWORD_SET")).filter(a => a.targetId === victim.id).length, 1);
    assert.ok(!(await audits("PASSWORD_SET")).some(a => JSON.stringify(a).includes("N3wPassword789!")));

    // (e) Single-session revoke: attribution from sessionToken, no token in
    // the audit row, repeat revoke writes no second success event. (Runs
    // before (d): the PGlite socket harness resets multiplexed connections
    // after a trigger-aborted transaction, which would mask this check.)
    const relogin2 = await instance.handler(new Request(`${ORIGIN}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: JSON.stringify({ email: "phase1b-victim@example.org", password: "N3wPassword789!" }),
    }));
    assert.equal(relogin2.status, 200, "victim sign-in with the committed new password");
    const victimSessions = await sessionsOf(victim.id);
    assert.ok(victimSessions.length >= 2, "expected at least two victim sessions");
    const [firstSession, secondSession] = victimSessions;
    const revoked = await post("/admin/revoke-user-session", adminCookie, { sessionToken: firstSession.token });
    assert.equal(revoked.status, 200, await revoked.text());
    assert.equal(await prisma.session.findUnique({ where: { token: firstSession.token } }), null);
    assert.ok(await prisma.session.findUnique({ where: { token: secondSession.token } }), "other session untouched");
    const revokeAudits = () => audits("SESSION_REVOKED").then(rows => rows.filter(a => a.targetId === victim.id));
    const mine = await revokeAudits();
    assert.equal(mine.length, 1);
    assert.equal(mine[0].actorId, admin1.id);
    assert.ok(!JSON.stringify(mine[0]).includes(firstSession.token), "audit row must not contain the session token");
    const repeated = await post("/admin/revoke-user-session", adminCookie, { sessionToken: firstSession.token });
    assert.equal(repeated.status, 200, await repeated.text());
    assert.equal((await revokeAudits()).length, 1, "repeat revoke must not duplicate the success event");

    // (d) Impersonate with failing audit creates no session row.
    const relogin = await instance.handler(new Request(`${ORIGIN}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: JSON.stringify({ email: "phase1b-victim@example.org", password: "N3wPassword789!" }),
    }));
    assert.equal(relogin.status, 200, "victim sign-in with the committed new password");
    const sessionsBefore = (await sessionsOf(victim.id)).length;
    const impAuditsBefore = (await audits("IMPERSONATED")).filter(a => a.targetId === victim.id).length;
    await failAuditFor(victim.id);
    const failedImp = await post("/admin/impersonate-user", adminCookie, { userId: victim.id });
    assert.notEqual(failedImp.status, 200, await failedImp.text());
    await clearAuditFailure();
    assert.equal((await sessionsOf(victim.id)).length, sessionsBefore);
    assert.equal((await audits("IMPERSONATED")).filter(a => a.targetId === victim.id).length, impAuditsBefore);

  } finally {
    await clearAuditFailure();
    await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS fail_business ON "User"`);
    await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS fail_audit_insert(); DROP FUNCTION IF EXISTS fail_business_update()`);
  }
});
