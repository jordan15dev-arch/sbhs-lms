import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";

import { Client } from "pg";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=",
  "base64",
);

test("PostgreSQL attachment concurrency", async (t) => {
  const url = new URL(process.env.FINALIZATION_TEST_POSTGRES_URL ?? "");
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname), "Use a local test server");
  const admin = new Client({ connectionString: url.href });
  await admin.connect();
  const database = `attachment_${randomUUID().replaceAll("-", "")}`;
  await admin.query(`CREATE DATABASE "${database}"`);
  url.pathname = `/${database}`;
  process.env.DATABASE_URL = url.href;
  process.env.ATTACHMENTS_ENABLED = "true";
  const gate = new Client({ connectionString: url.href });
  t.after(async () => {
    await gate.end();
    await admin.query(`DROP DATABASE "${database}" WITH (FORCE)`);
    await admin.end();
  });
  await gate.connect();
  for (const entry of (await readdir("prisma/migrations", { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()) {
    await gate.query(await readFile(`prisma/migrations/${entry}/migration.sql`, "utf8"));
  }

  const { prisma } = await import("@/server/db/prisma");
  const write = await import("@/lib/lms/attachment-write");
  const { withWritableTerm } = await import("@/lib/lms/term-write");

  await prisma.user.createMany({
    data: [
      { id: "teacher", name: "Teacher", email: "teacher@example.org", emailVerified: true, role: "teacher", teacherReview: "APPROVED" },
    ],
  });
  await prisma.subjectDefinition.create({
    data: { id: "def-shared", title: "Math", gradeLevel: { connect: { code: "GRADE_10" } } }
  });
  await prisma.subject.create({ data: { id: "math", title: "Math", teacherId: "teacher", published: true, subjectDefinitionId: "def-shared" } });
  const term = await prisma.subjectTerm.create({ data: { subjectId: "math", term: "PRELIM" } });
  const moduleRow = await prisma.module.create({
    data: { subjectId: "math", term: "PRELIM", title: "M1", position: 1 },
  });
  const lesson = await prisma.lesson.create({
    data: { id: "lesson1", title: "L1", position: 1, moduleId: moduleRow.id },
  });
  const lesson2 = await prisma.lesson.create({
    data: { id: "lesson2", title: "L2", position: 2, moduleId: moduleRow.id },
  });

  const seenKeys = new Set<string>();
  const deps = {
    fetchBytes: async ({ storageKey }: { storageKey: string }) => {
      seenKeys.add(storageKey);
      return PNG;
    },
    listAssets: async ({ prefix }: { prefix: string }) =>
      [...seenKeys]
        .filter((k) => k.startsWith(prefix))
        .map((k) => ({
          publicId: k,
          format: "png",
          bytes: PNG.length,
          resourceType: "image" as const,
          type: "authenticated",
          createdAt: new Date().toISOString(),
        })),
    destroyAssets: async () => undefined,
    scanner: { scan: async () => ({ status: "clean" as const }) },
  };

  const register = (lessonId: string, key: string) =>
    write.registerAttachmentForTeacher({
      actorId: "teacher",
      impersonated: false,
      owner: { kind: "lesson", id: lessonId },
      storageKey: key,
      format: "png",
      fileName: "a.png",
      deps,
    });

  // 12 parallel registrations against a 10-file cap: exactly 10 land.
  const capKeys = Array.from({ length: 12 }, (_, i) => `sbhs/math/lesson/${lesson.id}/cap${i}`);
  const capResults = await Promise.allSettled(capKeys.map((key) => register(lesson.id, key)));
  const fulfilled = capResults.filter((r) => r.status === "fulfilled");
  const rejected = capResults.filter((r) => r.status === "rejected");
  assert.equal(fulfilled.length, 10, JSON.stringify(capResults.map((r) => r.status)));
  assert.equal(rejected.length, 2);
  for (const r of rejected) {
    assert.match(String((r as PromiseRejectedResult).reason), /maximum of 10/);
  }
  assert.equal(await prisma.attachment.count({ where: { lessonId: lesson.id } }), 10);

  // 8 parallel registrations of the SAME key: one row, all succeed idempotently.
  const sameKey = `sbhs/math/lesson/${lesson2.id}/dup1`;
  const dupResults = await Promise.allSettled(
    Array.from({ length: 8 }, () => register(lesson2.id, sameKey)),
  );
  assert.ok(
    dupResults.every((r) => r.status === "fulfilled"),
    JSON.stringify(dupResults.map((r) => (r.status === "fulfilled" ? "ok" : String((r as PromiseRejectedResult).reason)))),
  );
  assert.equal(await prisma.attachment.count({ where: { storageKey: sameKey } }), 1);

  // Register racing finalization: every outcome is one of the two consistent states.
  const raceKeys = Array.from({ length: 6 }, (_, i) => `sbhs/math/lesson/${lesson2.id}/race${i}`);
  const finalize = withWritableTerm(term.id, "teacher", async (tx) => {
    await tx.subjectTerm.update({ where: { id: term.id }, data: { finalizedAt: new Date() } });
  });
  const raceResults = await Promise.allSettled([
    ...raceKeys.map((key) => register(lesson2.id, key)),
    finalize,
  ]);
  const termAfter = await prisma.subjectTerm.findUniqueOrThrow({ where: { id: term.id } });
  assert.ok(termAfter.finalizedAt, "term must end finalized exactly once");
  for (const [i, r] of raceResults.slice(0, raceKeys.length).entries()) {
    const rows = await prisma.attachment.count({ where: { storageKey: raceKeys[i] } });
    if (r.status === "fulfilled") {
      assert.equal(rows, 1, `fulfilled register ${raceKeys[i]} must have its row`);
    } else {
      assert.equal(rows, 0, `rejected register ${raceKeys[i]} must have no row`);
    }
  }
});
