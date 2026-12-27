import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { Client } from "pg";

// Opt-in: run with tsx --test against the same disposable loopback server as
// test:postgres. Timings are diagnostic; machine speed is not a release gate.
test("school-sized teacher roster and student detail", async t => {
  const url = new URL(process.env.FINALIZATION_TEST_POSTGRES_URL ?? "");
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/postgres");
  assert.equal(url.search, "");
  const admin = new Client({ connectionString: url.href });
  await admin.connect();
  t.after(() => admin.end());
  const name = `roster_${randomUUID().replaceAll("-", "")}`;
  await admin.query(`CREATE DATABASE "${name}"`);
  url.pathname = `/${name}`;
  const db = new Client({ connectionString: url.href });
  try {
    await db.connect();
    const profile = await db.query(`SELECT current_database() AS name,
      ARRAY(SELECT nspname::text FROM pg_namespace WHERE nspname NOT LIKE 'pg_%'
        AND nspname <> 'information_schema') AS schemas,
      (SELECT count(*)::int FROM information_schema.tables WHERE table_schema='public') AS tables,
      (SELECT count(*)::int FROM pg_enum) AS enums, to_regclass('_prisma_migrations') AS history`);
    assert.deepEqual(profile.rows, [{ name, schemas: ["public"], tables: 0, enums: 0, history: null }]);
    for (const entry of (await readdir("prisma/migrations", { withFileTypes: true }))
      .filter(e => e.isDirectory()).map(e => e.name).sort()) {
      await db.query(await readFile(`prisma/migrations/${entry}/migration.sql`, "utf8"));
    }
    await db.query(await readFile("tests/performance/teacher-students.sql", "utf8"));
    process.env.DATABASE_URL = url.href;
    const { prisma } = await import("@/server/db/prisma");
    try {
      const { getTeacherStudents: list, getTeacherStudentDetail: detail } =
        await import("@/lib/lms/teacher-students-queries");
      const measure = async (label: string, run: () => Promise<void>) => {
        await run();
        const times = [];
        for (let i = 0; i < 11; i++) {
          const start = performance.now();
          await run();
          times.push(Math.round(performance.now() - start));
        }
        times.sort((a, b) => a - b);
        t.diagnostic(`${label} ms: median ${times[5]}, range ${times[0]}–${times[10]}`);
      };
      await measure("teacher page 8", async () => {
        const result = await list("t0", false, { page: 8 });
        assert.equal(result.total, 320);
        assert.equal(result.rows.length, 25);
        assert.ok(result.rows.every(r => r.subjects.length === 1 && r.awaitingGradingCount === 2));
      });
      await measure("admin page 80", async () => {
        const result = await list("admin", true, { sort: "section", page: 80 });
        assert.equal(result.total, 2000);
        assert.equal(result.rows.length, 25);
        assert.ok(result.rows.every(r => r.subjects.length === 8 && r.awaitingGradingCount === 16));
      });
      await measure("admin search", async () => {
        assert.equal((await list("admin", true, { q: "Student 123" })).total, 11);
      });
      for (const viewer of ["t0", "admin"]) {
        await measure(`${viewer} detail`, async () => {
          const result = await detail(viewer, viewer === "admin", "s0");
          assert.equal(result?.subjects.length, viewer === "admin" ? 8 : 1);
          for (const subject of result.subjects) {
            assert.equal(subject.terms.length, 3);
            assert.equal(subject.terms[0].curriculum?.required, 108);
            assert.equal(subject.terms[0].curriculum?.completed, 10);
            assert.equal(subject.submissions.length, 10);
          }
        });
      }
    } finally {
      await prisma.$disconnect();
    }
  } finally {
    await db.end();
    await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
  }
});
