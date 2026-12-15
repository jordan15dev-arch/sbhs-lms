import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { Client } from "pg";
import { setTimeout as delay } from "node:timers/promises";
import { ADMIN_GUARD_LOCK_KEY, bootstrapFirstAdmin } from "@/lib/lms/admin-domain";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { admin } from "better-auth/plugins";
import { adminAc, userAc } from "better-auth/plugins/admin/access";

/**
 * Phase 1B concurrency on a real PostgreSQL server (the PGlite harness
 * multiplexes onto one backend session, so session-scoped advisory locks
 * cannot contend there): cross-bans of the last two administrators, paired
 * single-session revokes, and guard-lock release after a rolled-back
 * transaction. Uses FINALIZATION_TEST_POSTGRES_URL (local server only) and
 * a fresh database created and dropped by this file.
 */

const PASSWORD = "Password123!";
const ORIGIN = "http://localhost:3000";

test("PostgreSQL admin audit concurrency (Phase 1B)", async t => {
  const url = new URL(process.env.FINALIZATION_TEST_POSTGRES_URL ?? "");
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname), "Use a local test server");
  const adminClient = new Client({ connectionString: url.href });
  await adminClient.connect();
  const database = `adminaudit_${randomUUID().replaceAll("-", "")}`;
  await adminClient.query(`CREATE DATABASE "${database}"`);
  url.pathname = `/${database}`;
  process.env.DATABASE_URL = url.href;
  const gate = new Client({ connectionString: url.href });
  t.after(async () => {
    await gate.end();
    await adminClient.query(`DROP DATABASE "${database}" WITH (FORCE)`);
    await adminClient.end();
  });
  await gate.connect();
  for (const entry of (await readdir("prisma/migrations", { withFileTypes: true }))
    .filter(entry => entry.isDirectory()).map(entry => entry.name).sort()) {
    await gate.query(await readFile(`prisma/migrations/${entry}/migration.sql`, "utf8"));
  }

  const { prisma } = await import("@/server/db/prisma");
  t.after(async () => { await prisma.$disconnect(); });
  const plugin = await import("@/server/auth/admin-audit-plugin");
  const instance = betterAuth({
    baseURL: ORIGIN,
    secret: "test-secret-for-admin-audit-postgres-0123456789",
    database: prismaAdapter(prisma, { provider: "postgresql", transaction: true }),
    emailAndPassword: { enabled: true, requireEmailVerification: false },
    disabledPaths: ["/admin/set-role", "/admin/update-user"],
    databaseHooks: plugin.sbhsDatabaseHooks,
    plugins: [
      admin({
        defaultRole: "student",
        adminRoles: ["admin"],
        roles: { teacher: userAc, student: userAc, admin: adminAc },
      }),
      plugin.adminAuditPlugin,
    ],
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
  const post = (path: string, cookie: string, body: unknown) =>
    instance.handler(new Request(`${ORIGIN}/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN, cookie },
      body: JSON.stringify(body),
    }));
  const audits = (action: string, targetId?: string) =>
    prisma.auditEvent.findMany({
      where: { action: action as never, ...(targetId ? { targetId } : {}) },
      orderBy: { createdAt: "asc" },
    });

  const adminA = await signUp("admin-a@example.org");
  const adminB = await signUp("admin-b@example.org");
  const student = await signUp("student-v@example.org");
  async function waitForQueuedLocks(key: number, expected: number) {
    const deadline = Date.now() + 3000;
    do {
      const { rows } = await gate.query(`SELECT count(*)::int AS n FROM pg_locks
        WHERE locktype = 'advisory' AND classid = 0 AND objid = $1 AND NOT granted
        AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`, [key]);
      if (rows[0].n === expected) return;
      await delay(10);
    } while (Date.now() < deadline);
    assert.fail(`Expected ${expected} queued lock requests for ${key}`);
  }
  await t.test("first-admin grants queued on the administrative guard serialize", async () => {
    const emails = ["admin-a@example.org", "admin-b@example.org"];
    await assert.rejects(bootstrapFirstAdmin(prisma, emails[0]), /verified/);
    await prisma.user.updateMany({ where: { email: { in: emails } }, data: { emailVerified: true } });
    await prisma.user.update({ where: { id: adminA.id }, data: { banned: true } });
    await assert.rejects(bootstrapFirstAdmin(prisma, emails[0]), /active ban/);
    await prisma.user.update({ where: { id: adminA.id }, data: { banned: false } });
    const owned = await prisma.subject.create({ data: { title: "Bootstrap ownership check", teacherId: adminA.id } });
    await assert.rejects(bootstrapFirstAdmin(prisma, emails[0]), /Reassign subjects first/);
    await prisma.subject.delete({ where: { id: owned.id } });
    await gate.query("SELECT pg_advisory_lock($1)", [ADMIN_GUARD_LOCK_KEY]);
    const attempts = Promise.allSettled(emails.map(email => bootstrapFirstAdmin(prisma, email)));
    try {
      await waitForQueuedLocks(ADMIN_GUARD_LOCK_KEY, 2);
    } finally {
      await gate.query("SELECT pg_advisory_unlock($1)", [ADMIN_GUARD_LOCK_KEY]);
    }
    const results = await attempts;
    assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
    assert.equal(await prisma.user.count({ where: { role: "admin" } }), 1);
    await prisma.user.updateMany({ where: { role: "admin" }, data: { banned: true } });
    await assert.rejects(bootstrapFirstAdmin(prisma, emails[0]), /already exists/);
    await prisma.user.updateMany({ where: { role: "admin" }, data: { banned: false } });
  });
  await prisma.user.update({ where: { id: adminA.id }, data: { role: "admin", emailVerified: true } });
  await prisma.user.update({ where: { id: adminB.id }, data: { role: "admin", emailVerified: true } });
  await prisma.user.update({ where: { id: student.id }, data: { role: "student", emailVerified: true } });
  const cookieA = await cookieFor("admin-a@example.org");
  const cookieB = await cookieFor("admin-b@example.org");
  await cookieFor("student-v@example.org");

  await t.test("concurrent cross-bans leave exactly one active administrator and one audit event", async () => {
    const [resA, resB] = await Promise.all([
      post("/admin/ban-user", cookieA, { userId: adminB.id, banReason: "race" }),
      post("/admin/ban-user", cookieB, { userId: adminA.id, banReason: "race" }),
    ]);
    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    assert.equal(statuses[0], 200, `expected one success, got ${statuses}`);
    assert.ok([400, 401].includes(statuses[1]), `expected refusal, got ${statuses[1]}`);
    const a = await prisma.user.findUniqueOrThrow({ where: { id: adminA.id } });
    const b = await prisma.user.findUniqueOrThrow({ where: { id: adminB.id } });
    assert.notEqual(a.banned, b.banned, "exactly one administrator banned");
    const active = [a, b].filter(u => u.emailVerified && !u.banned);
    assert.equal(active.length, 1, "last-active-administrator protection held");
    const banAudits = await audits("USER_BANNED");
    assert.equal(banAudits.length, 1, "only the committed ban is audited");
    assert.equal(banAudits[0].targetId, a.banned ? adminA.id : adminB.id);
    assert.equal(banAudits[0].actorId, a.banned ? adminB.id : adminA.id);
  });

  await t.test("concurrent revokes of one session produce exactly one SESSION_REVOKED event", async () => {
    const survivor = (await prisma.user.findUniqueOrThrow({ where: { id: adminA.id } })).banned ? adminB : adminA;
    const survivorCookie = survivor.id === adminA.id ? cookieA : cookieB;
    const sessions = await prisma.session.findMany({ where: { userId: student.id }, orderBy: { createdAt: "asc" } });
    assert.ok(sessions.length >= 2, "expected two student sessions");
    const [first, second] = sessions;
    const [one, two] = await Promise.all([
      post("/admin/revoke-user-session", survivorCookie, { sessionToken: first.token }),
      post("/admin/revoke-user-session", survivorCookie, { sessionToken: first.token }),
    ]);
    assert.equal(one.status, 200, await one.text());
    assert.equal(two.status, 200, await two.text());
    assert.equal(await prisma.session.findUnique({ where: { token: first.token } }), null);
    assert.ok(await prisma.session.findUnique({ where: { token: second.token } }), "other session untouched");
    const rows = await audits("SESSION_REVOKED", student.id);
    assert.equal(rows.length, 1, "concurrent revokes must not duplicate the success event");
    assert.equal(rows[0].actorId, survivor.id);
    assert.ok(!JSON.stringify(rows[0]).includes(first.token), "token must not appear in the audit row");
  });

  await t.test("rollback releases the administrative guard to an already queued connection", async () => {
    const survivor = (await prisma.user.findUniqueOrThrow({ where: { id: adminA.id } })).banned ? adminB : adminA;
    const survivorCookie = survivor.id === adminA.id ? cookieA : cookieB;
    await prisma.$executeRawUnsafe(
      `CREATE OR REPLACE FUNCTION fail_audit_pg() RETURNS trigger LANGUAGE plpgsql AS $$
       BEGIN PERFORM pg_advisory_xact_lock(823141); RAISE EXCEPTION 'injected audit failure'; END $$`,
    );
    await prisma.$executeRawUnsafe(
      `DROP TRIGGER IF EXISTS fail_audit_pg ON "AuditEvent";
       CREATE TRIGGER fail_audit_pg BEFORE INSERT ON "AuditEvent"
       FOR EACH ROW EXECUTE FUNCTION fail_audit_pg()`,
    );
    const waiter = new Client({ connectionString: url.href });
    await waiter.connect();
    try {
      await waiter.query("SET lock_timeout = '4s'");
      await gate.query("SELECT pg_advisory_lock(823141)");
      const request = post("/admin/ban-user", survivorCookie, { userId: student.id, banReason: "pg" });
      await waitForQueuedLocks(823141, 1); // first request holds the guard, blocked inside its audit insert
      const acquired = waiter.query("SELECT pg_advisory_xact_lock($1)", [ADMIN_GUARD_LOCK_KEY]);
      await waitForQueuedLocks(ADMIN_GUARD_LOCK_KEY, 1);
      await gate.query("SELECT pg_advisory_unlock(823141)");
      const [failed] = await Promise.all([request, acquired]);
      assert.notEqual(failed.status, 200, await failed.text());
      assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: student.id } })).banned, false);
    } finally {
      await gate.query("SELECT pg_advisory_unlock_all()");
      await waiter.end();
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS fail_audit_pg ON "AuditEvent"`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS fail_audit_pg()`);
    }
    const retried = await post("/admin/ban-user", survivorCookie, { userId: student.id, banReason: "pg" });
    assert.equal(retried.status, 200, await retried.text());
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: student.id } })).banned, true);
    assert.equal((await audits("USER_BANNED", student.id)).length, 1);
  });
});
