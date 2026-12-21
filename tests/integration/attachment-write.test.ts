import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=",
  "base64",
);

test("attachment registration: verified, quarantined, capped, frozen, deletable", async () => {
  const db = await PGlite.create();
  const server = new PGLiteSocketServer({ db, host: "127.0.0.1", port: 0, maxConnections: 10 });
  await server.start();
  process.env.DATABASE_URL = `postgresql://postgres@${server.getServerConn()}/postgres`;
  process.env.ATTACHMENTS_ENABLED = "true";
  process.env.CLOUDINARY_URL = "cloudinary://test-key:test-secret@test-cloud";

  const { prisma } = await import("@/server/db/prisma");
  const write = await import("@/lib/lms/attachment-write");
  type AttachmentDeps = Parameters<typeof write.registerAttachmentForTeacher>[0]["deps"];
  const queries = await import("@/lib/lms/attachment-queries");

  const destroyed: string[] = [];
  const cleanScanner = { scan: async () => ({ status: "clean" as const }) };
  const infectedScanner = {
    scan: async () => ({ status: "infected" as const, detail: "Eicar-Test-File" }),
  };
  function fakeDeps(bytes: Buffer, scanner: unknown): { deps: NonNullable<AttachmentDeps> } {
    return {
      deps: {
        fetchBytes: async () => bytes,
        listAssets: async ({ prefix }: { prefix: string }) => [
          {
            publicId: `${prefix}/asset1`,
            format: "png",
            bytes: bytes.length,
            resourceType: "image" as const,
            type: "authenticated",
            createdAt: new Date().toISOString(),
          },
        ],
        destroyAssets: async ({ storageKeys }: { storageKeys: string[] }) => {
          destroyed.push(...storageKeys);
        },
        scanner: scanner as never,
      },
    };
  }

  try {
    const directory = "prisma/migrations";
    const migrations = (await readdir(directory, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    for (const migration of migrations) {
      await db.exec(await readFile(`${directory}/${migration}/migration.sql`, "utf8"));
    }

    await prisma.user.createMany({
      data: [
        { id: "teacher", name: "Teacher", email: "teacher@example.org", emailVerified: true, role: "teacher", teacherReview: "APPROVED" },
        { id: "teacher2", name: "Other", email: "other@example.org", emailVerified: true, role: "teacher", teacherReview: "APPROVED" },
        { id: "student", name: "Student", email: "student@example.org", emailVerified: true, role: "student" },
      ],
    });
    await prisma.subjectDefinition.create({
      data: { id: "def-shared", title: "Math", gradeLevel: { connect: { code: "GRADE_10" } } }
    });
    await prisma.subject.create({
      data: { id: "math", title: "Math", teacherId: "teacher", published: true, subjectDefinitionId: "def-shared" },
    });
    const term = await prisma.subjectTerm.create({ data: { subjectId: "math", term: "PRELIM" } });
    const finalizedTerm = await prisma.subjectTerm.create({
      data: { subjectId: "math", term: "MIDTERM", finalizedAt: new Date(), finalizedById: "teacher" },
    });
    const prelimModule = await prisma.module.create({
      data: { subjectId: "math", term: "PRELIM", title: "Prelim", position: 1 },
    });
    const midtermModule = await prisma.module.create({
      data: { subjectId: "math", term: "MIDTERM", title: "Midterm", position: 1 },
    });
    const lesson = await prisma.lesson.create({
      data: { id: "lesson1", title: "L1", position: 1, moduleId: prelimModule.id },
    });
    const finLesson = await prisma.lesson.create({
      data: { id: "lesson-fin", title: "LF", position: 1, moduleId: midtermModule.id },
    });
    void lesson; void finLesson; void term; void finalizedTerm;

    const lessonKey = "sbhs/math/lesson/lesson1/asset1";

    // Happy path with a clean scan verdict -> CLEAN row, student-visible list contains it.
    const first = await write.registerAttachmentForTeacher({
      actorId: "teacher", impersonated: false,
      owner: { kind: "lesson", id: "lesson1" },
      storageKey: lessonKey, format: "png", fileName: "diagram.png",
      deps: fakeDeps(PNG, cleanScanner).deps,
    });
    assert.equal(first.created, true);
    assert.equal(first.attachment.scanStatus, "CLEAN");
    const studentList = await queries.listStudentAttachments({ kind: "lesson", id: "lesson1" });
    assert.equal(studentList.length, 1);
    assert.equal(studentList[0].fileName, "diagram.png");

    // Idempotent re-registration: same key/owner/uploader returns the same row.
    const again = await write.registerAttachmentForTeacher({
      actorId: "teacher", impersonated: false,
      owner: { kind: "lesson", id: "lesson1" },
      storageKey: lessonKey, format: "png", fileName: "diagram.png",
      deps: fakeDeps(PNG, cleanScanner).deps,
    });
    assert.equal(again.created, false);
    assert.equal(again.attachment.id, first.attachment.id);
    assert.equal(await prisma.attachment.count({ where: { storageKey: lessonKey } }), 1);

    // No scanner configured -> PENDING quarantine, invisible to students (FIL-03).
    const pendingKey = "sbhs/math/lesson/lesson1/asset2";
    const pendingDeps = fakeDeps(PNG, null);
    pendingDeps.deps.listAssets = async () => [
      { publicId: pendingKey, format: "png", bytes: PNG.length, resourceType: "image" as const, type: "authenticated", createdAt: new Date().toISOString() },
    ];
    const pending = await write.registerAttachmentForTeacher({
      actorId: "teacher", impersonated: false,
      owner: { kind: "lesson", id: "lesson1" },
      storageKey: pendingKey, format: "png", fileName: "scanme.png",
      deps: pendingDeps.deps,
    });
    assert.equal(pending.attachment.scanStatus, "PENDING");
    assert.equal((await queries.listStudentAttachments({ kind: "lesson", id: "lesson1" })).length, 1);
    assert.equal((await queries.listManagerAttachments({ kind: "lesson", id: "lesson1" })).length, 2);

    const { canDownloadUnscanned } = await import("@/lib/lms/attachment-demo");
    process.env.ATTACHMENTS_DEMO_UNSCANNED = "true";
    delete process.env.ATTACHMENTS_CLAMAV_URL;
    delete process.env.ATTACHMENTS_DEMO_USER_IDS;
    assert.equal(canDownloadUnscanned("student", false), false);
    process.env.ATTACHMENTS_DEMO_USER_IDS = "student";
    assert.equal(canDownloadUnscanned("student", true), false);
    assert.equal(canDownloadUnscanned("other", false), false);
    assert.equal(canDownloadUnscanned("student", false), true);
    const demoKey = "sbhs/math/lesson/lesson1/demo";
    const demoInput = {
      owner: { kind: "lesson" as const, id: "lesson1" }, format: "png" as const,
      actorId: "teacher", impersonated: false, fileName: "demo.png",
      deps: pendingDeps.deps, storageKey: pendingKey,
    };
    assert.equal((await write.registerAttachmentForTeacher(demoInput)).attachment.scanStatus, "PENDING");
    const assets = await pendingDeps.deps.listAssets!({ prefix: "", resourceType: "image", deliveryType: "authenticated" });
    pendingDeps.deps.listAssets = async () => [{ ...assets[0], publicId: demoKey }];
    const demo = await write.registerAttachmentForTeacher({ ...demoInput, storageKey: demoKey });
    assert.equal(demo.attachment.scanStatus, "UNSCANNED");
    const demoList = await queries.listStudentAttachments(demoInput.owner, canDownloadUnscanned("student", false));
    assert.equal(demoList.length, 2);
    const link = new URL(demoList.find(a => a.id === demo.attachment.id)!.downloadUrl!);
    assert.ok(link.searchParams.get("signature"));
    const ttl = Number(link.searchParams.get("expires_at")) - Math.floor(Date.now() / 1000);
    assert.ok(ttl > 0 && ttl <= 300);
    assert.equal((await queries.listStudentAttachments(demoInput.owner)).length, 1);
    assert.equal((await queries.listManagerAttachments(demoInput.owner)).find(a => a.id === demo.attachment.id)?.downloadUrl, null);
    process.env.ATTACHMENTS_CLAMAV_URL = "https://scanner.invalid";
    assert.equal(canDownloadUnscanned("student", false), false);
    delete process.env.ATTACHMENTS_CLAMAV_URL;
    process.env.ATTACHMENTS_DEMO_UNSCANNED = "false";
    assert.equal(canDownloadUnscanned("student", false), false);
    await prisma.attachment.delete({ where: { id: demo.attachment.id } });

    // Rescan with a clean verdict flips PENDING -> CLEAN.
    const rescan = await write.rescanPendingAttachments({
      scanner: cleanScanner,
      deps: { fetchBytes: async () => PNG },
    });
    assert.equal(rescan.cleaned >= 1, true);
    assert.equal((await prisma.attachment.findUniqueOrThrow({ where: { id: pending.attachment.id } })).scanStatus, "CLEAN");

    // Infected verdict: asset destroyed, no row.
    const evilKey = "sbhs/math/lesson/lesson1/asset3";
    const evilDeps = fakeDeps(PNG, infectedScanner);
    evilDeps.deps.listAssets = async () => [
      { publicId: evilKey, format: "png", bytes: PNG.length, resourceType: "image" as const, type: "authenticated", createdAt: new Date().toISOString() },
    ];
    await assert.rejects(
      write.registerAttachmentForTeacher({
        actorId: "teacher", impersonated: false,
        owner: { kind: "lesson", id: "lesson1" },
        storageKey: evilKey, format: "png", fileName: "evil.png",
        deps: evilDeps.deps,
      }),
      /malware scan/,
    );
    assert.equal(await prisma.attachment.count({ where: { storageKey: evilKey } }), 0);
    assert.ok(destroyed.includes(evilKey));

    // Content sniff mismatch (declared docx, PNG bytes): rejected + destroyed.
    const spoofKey = "sbhs/math/lesson/lesson1/asset4.docx";
    const spoofDeps = fakeDeps(PNG, cleanScanner);
    spoofDeps.deps.listAssets = async () => [
      { publicId: spoofKey, format: "docx", bytes: PNG.length, resourceType: "raw" as const, type: "private", createdAt: new Date().toISOString() },
    ];
    await assert.rejects(
      write.registerAttachmentForTeacher({
        actorId: "teacher", impersonated: false,
        owner: { kind: "lesson", id: "lesson1" },
        storageKey: spoofKey, format: "docx", fileName: "fake.docx",
        deps: spoofDeps.deps,
      }),
      /do not match/,
    );
    assert.ok(destroyed.includes(spoofKey));

    // Cross-subject key injection: folder prefix does not match the resolved owner.
    await assert.rejects(
      write.registerAttachmentForTeacher({
        actorId: "teacher", impersonated: false,
        owner: { kind: "lesson", id: "lesson1" },
        storageKey: "sbhs/other-subject/lesson/lesson1/asset1", format: "png", fileName: "x.png",
        deps: fakeDeps(PNG, cleanScanner).deps,
      }),
      /not uploaded to this item/,
    );

    // Non-owner teacher and impersonated owner are refused by the term lock.
    const otherKey = "sbhs/math/lesson/lesson1/asset5";
    const otherDeps = fakeDeps(PNG, cleanScanner);
    otherDeps.deps.listAssets = async () => [
      { publicId: otherKey, format: "png", bytes: PNG.length, resourceType: "image" as const, type: "authenticated", createdAt: new Date().toISOString() },
    ];
    await assert.rejects(
      write.registerAttachmentForTeacher({
        actorId: "teacher2", impersonated: false,
        owner: { kind: "lesson", id: "lesson1" },
        storageKey: otherKey, format: "png", fileName: "x.png",
        deps: otherDeps.deps,
      }),
      /do not have access/,
    );
    await assert.rejects(
      write.registerAttachmentForTeacher({
        actorId: "teacher", impersonated: true,
        owner: { kind: "lesson", id: "lesson1" },
        storageKey: otherKey, format: "png", fileName: "x.png",
        deps: otherDeps.deps,
      }),
      /impersonating/,
    );

    // Cap: 10 rows present -> the 11th registration is refused under the lock.
    await prisma.attachment.createMany({
      data: Array.from({ length: 8 }, (_, i) => ({
        lessonId: "lesson1",
        storageKey: `sbhs/math/lesson/lesson1/fill${i}`,
        fileName: `fill${i}.png`,
        mimeType: "image/png",
        sizeBytes: PNG.length,
        scanStatus: "CLEAN" as const,
        position: 90 + i,
        uploadedById: "teacher",
      })),
    });
    const capKey = "sbhs/math/lesson/lesson1/captest";
    const capDeps = fakeDeps(PNG, cleanScanner);
    capDeps.deps.listAssets = async () => [
      { publicId: capKey, format: "png", bytes: PNG.length, resourceType: "image" as const, type: "authenticated", createdAt: new Date().toISOString() },
    ];
    await assert.rejects(
      write.registerAttachmentForTeacher({
        actorId: "teacher", impersonated: false,
        owner: { kind: "lesson", id: "lesson1" },
        storageKey: capKey, format: "png", fileName: "cap.png",
        deps: capDeps.deps,
      }),
      /maximum of 10/,
    );

    // Finalized term rejects registration.
    const finKey = "sbhs/math/lesson/lesson-fin/asset1";
    const finDeps = fakeDeps(PNG, cleanScanner);
    finDeps.deps.listAssets = async () => [
      { publicId: finKey, format: "png", bytes: PNG.length, resourceType: "image" as const, type: "authenticated", createdAt: new Date().toISOString() },
    ];
    await assert.rejects(
      write.registerAttachmentForTeacher({
        actorId: "teacher", impersonated: false,
        owner: { kind: "lesson", id: "lesson-fin" },
        storageKey: finKey, format: "png", fileName: "late.png",
        deps: finDeps.deps,
      }),
      /finalized/,
    );

    // Exam-start freeze: designated subject + slot-mapped lesson + started exam.
    await prisma.subject.update({ where: { id: "math" }, data: { juniorHighWorkflow: true } });
    await prisma.curriculumSlot.create({
      data: { moduleId: prelimModule.id, kind: "LEARNING_MATERIAL", lessonId: "lesson1" },
    });
    await prisma.subjectTerm.update({ where: { id: term.id }, data: { examStartedAt: new Date() } });
    const frozenKey = "sbhs/math/lesson/lesson1/frozen1";
    const frozenDeps = fakeDeps(PNG, cleanScanner);
    frozenDeps.deps.listAssets = async () => [
      { publicId: frozenKey, format: "png", bytes: PNG.length, resourceType: "image" as const, type: "authenticated", createdAt: new Date().toISOString() },
    ];
    await assert.rejects(
      write.registerAttachmentForTeacher({
        actorId: "teacher", impersonated: false,
        owner: { kind: "lesson", id: "lesson1" },
        storageKey: frozenKey, format: "png", fileName: "frozen.png",
        deps: frozenDeps.deps,
      }),
      /examination has started/,
    );

    // Delete: destroy succeeds -> row gone. Destroy fails -> tombstone remains, hidden from lists.
    await prisma.subjectTerm.update({ where: { id: term.id }, data: { examStartedAt: null } });
    await prisma.curriculumSlot.deleteMany({ where: { lessonId: "lesson1" } });
    const delTarget = await prisma.attachment.findFirstOrThrow({ where: { fileName: "diagram.png" } });
    const del = await write.deleteAttachmentForTeacher({
      actorId: "teacher", impersonated: false, attachmentId: delTarget.id,
      deps: { destroyAssets: async () => undefined },
    });
    assert.equal(del.deleted, true);
    assert.equal(await prisma.attachment.findUnique({ where: { id: delTarget.id } }), null);

    const tombTarget = await prisma.attachment.findFirstOrThrow({ where: { fileName: "scanme.png" } });
    const tomb = await write.deleteAttachmentForTeacher({
      actorId: "teacher", impersonated: false, attachmentId: tombTarget.id,
      deps: { destroyAssets: async () => { throw new Error("provider down"); } },
    });
    assert.equal(tomb.cleanupPending, true);
    assert.notEqual((await prisma.attachment.findUniqueOrThrow({ where: { id: tombTarget.id } })).deletePendingAt, null);
    assert.equal(
      (await queries.listManagerAttachments({ kind: "lesson", id: "lesson1" })).some((a) => a.id === tombTarget.id),
      false,
    );

    // Signing respects the feature flag.
    process.env.ATTACHMENTS_ENABLED = "false";
    await assert.rejects(
      write.signAttachmentUploadForTeacher({
        actorId: "teacher", impersonated: false,
        owner: { kind: "lesson", id: "lesson1" }, format: "png",
      }),
      /not enabled/,
    );
    process.env.ATTACHMENTS_ENABLED = "true";
  } finally {
    await prisma.$disconnect().catch(() => undefined);
    await server.stop();
    await db.close();
  }
});
