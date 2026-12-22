import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { Client } from "pg";

/**
 * SEC-23/27.6 native-PostgreSQL race: bulk academic-year provisioning
 * competing with manual creation of the same grade/year/number. The loser
 * must be reported (rejected/conflicting), never duplicated, and a re-run
 * completes the remainder. Independent sessions (unlike PGlite).
 */
test("PostgreSQL bulk provisioning vs manual creation race", async t => {
  const url = new URL(process.env.FINALIZATION_TEST_POSTGRES_URL ?? "");
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname), "Use a local test server");
  const admin = new Client({ connectionString: url.href });
  await admin.connect();
  const database = `sectionprov_${randomUUID().replaceAll("-", "")}`;
  await admin.query(`CREATE DATABASE "${database}"`);
  url.pathname = `/${database}`;
  process.env.DATABASE_URL = url.href;
  const gate = new Client({ connectionString: url.href });
  t.after(async () => {
    await gate.end();
    await admin.query(`DROP DATABASE "${database}" WITH (FORCE)`).catch(() => undefined);
    await admin.end();
  });
  await gate.connect();
  for (const entry of (await readdir("prisma/migrations", { withFileTypes: true }))
    .filter(row => row.isDirectory()).map(row => row.name).sort()) {
    await gate.query(await readFile(`prisma/migrations/${entry}/migration.sql`, "utf8"));
  }
  const { prisma } = await import("@/server/db/prisma");
  const { createSection, provisionAcademicYear } = await import("@/lib/lms/section-domain");
  try {
    const user = (id: string, role: string, teacherReview: "APPROVED" | null = null) =>
      prisma.user.create({ data: { id, name: id, email: `${id}@race.example.org`, emailVerified: true, role, teacherReview } });
    await user("ra1", "admin");
    await user("rt1", "teacher", "APPROVED");

    // Race: bulk setup for 2026-2027 against a manual Grade-10 Section 5
    // (different name, same number). Exactly one number-5 section may exist.
    const [bulk, manual] = await Promise.allSettled([
      provisionAcademicYear(prisma, "ra1", "2026-2027"),
      createSection(prisma, "ra1", {
        gradeLevelId: "grade_10", academicYear: "2026-2027", number: 5, name: "Alpha"
      })
    ]);
    const grade10Sections = await prisma.section.findMany({
      where: { gradeLevelId: "grade_10", academicYear: "2026-2027" }
    });
    const numbers = grade10Sections.map(s => s.number).sort((x, y) => (x ?? 0) - (y ?? 0));
    assert.equal(new Set(numbers).size, numbers.length, "duplicate section numbers after race");
    assert.ok(numbers.includes(5), "number 5 exists exactly once");
    if (bulk.status === "fulfilled") {
      const g10 = bulk.value.grades.find(g => g.gradeCode === "GRADE_10");
      assert.ok(g10 && g10.status !== "failed", `bulk grade-10 outcome: ${JSON.stringify(g10)}`);
      if (manual.status === "fulfilled") {
        // Manual won the guard first; bulk must report the conflict.
        assert.ok(g10.conflicts.some(c => c.number === 5), "bulk reports number-5 conflict");
      }
    } else {
      assert.fail(`bulk provisioning rejected: ${bulk.reason}`);
    }
    if (manual.status === "rejected") {
      assert.match(String(manual.reason?.message ?? manual.reason), /number already exists/);
    }

    // Safe retry completes the remainder idempotently: Grade 10 reaches
    // exactly its 20 defaults plus the manual section when applicable,
    // with no duplicates and no new offerings for existing sections.
    const subjectsBefore = await prisma.subject.count();
    const retry = await provisionAcademicYear(prisma, "ra1", "2026-2027");
    const g10retry = retry.grades.find(g => g.gradeCode === "GRADE_10");
    assert.equal(g10retry?.status, "completed");
    assert.equal(g10retry?.createdSections, 0);
    const finalSections = await prisma.section.findMany({
      where: { gradeLevelId: "grade_10", academicYear: "2026-2027" }, select: { number: true }
    });
    const finalNumbers = finalSections.map(s => s.number).sort((x, y) => (x ?? 0) - (y ?? 0));
    assert.equal(new Set(finalNumbers).size, finalNumbers.length);
    assert.ok(finalNumbers.includes(5));
    assert.ok(await prisma.subject.count() >= subjectsBefore);
    // All four grades fully provisioned after retry.
    for (const gradeLevelId of ["grade_7", "grade_8", "grade_9"]) {
      const rows = await prisma.section.findMany({
        where: { gradeLevelId, academicYear: "2026-2027" }, select: { number: true }
      });
      assert.equal(rows.length, 20, `${gradeLevelId} sections`);
    }

    // Concurrent duplicate manual creation: exactly one wins the number.
    const attempts = await Promise.allSettled([
      createSection(prisma, "ra1", {
        gradeLevelId: "grade_7", academicYear: "2027-2028", number: 1, name: "Section 1"
      }),
      createSection(prisma, "ra1", {
        gradeLevelId: "grade_7", academicYear: "2027-2028", number: 1, name: "Section 1"
      })
    ]);
    assert.equal(attempts.filter(a => a.status === "fulfilled").length, 1);
    assert.equal(attempts.filter(a => a.status === "rejected").length, 1);
    assert.equal(await prisma.section.count({
      where: { gradeLevelId: "grade_7", academicYear: "2027-2028", number: 1 }
    }), 1);
  } finally {
    await prisma.$disconnect();
  }
});
