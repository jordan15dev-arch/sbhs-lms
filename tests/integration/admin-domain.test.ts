import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import {
  assertDeletable, changeUserRole, createAdminSubject, deleteBlockers,
  reassignSubjectTeacher, setSubjectPublished,
} from "@/lib/lms/admin-domain";
import { reviewAccess } from "@/lib/lms/access-review";

test("audited admin domain: role guards, subjects, guarded delete", async () => {
  const db = await PGlite.create();
  const server = new PGLiteSocketServer({ db, host: "127.0.0.1", port: 0, maxConnections: 10 });
  await server.start();
  // This test file runs in its own Node test process. Never use the configured database.
  process.env.DATABASE_URL = `postgresql://postgres@${server.getServerConn()}/postgres`;
  const { prisma } = await import("@/server/db/prisma");
  try {
    const directory = "prisma/migrations";
    const migrations = (await readdir(directory, { withFileTypes: true }))
      .filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
    for (const migration of migrations) {
      await db.exec(await readFile(`${directory}/${migration}/migration.sql`, "utf8"));
    }
    const user = (id: string, role: string | null, teacherReview: "APPROVED" | null = null) =>
      prisma.user.create({ data: { id, name: id, email: `${id}@example.org`, emailVerified: true, role, teacherReview } });
    await user("a1", "admin");
    await user("a2", "admin");
    await user("t1", "teacher", "APPROVED");
    await user("t2", "teacher", "APPROVED");
    await user("s1", "student");
    await user("s2", "student");
    await user("s3", "student");
    await user("s4", "student");
    await prisma.subject.create({ data: { id: "sub1", title: "Math", teacherId: "t1", published: true } });
    const term = await prisma.subjectTerm.create({ data: { id: "pre1", subjectId: "sub1", term: "PRELIM" } });
    const assessment = await prisma.assessment.create({ data: {
      id: "act1", subjectTermId: term.id, scope: "TERM", type: "EXAM", title: "Quiz", maxScore: 10, position: 1,
    } });
    await prisma.submission.create({ data: { id: "won1", assessmentId: assessment.id, studentId: "s1", content: "answer", status: "SUBMITTED" } });
    await prisma.termGrade.create({ data: { id: "gr1", subjectTermId: term.id, studentId: "s1", finalGrade: 90, weights: {}, finalizedAt: new Date() } });
    const enrollment = await prisma.enrollment.create({ data: { id: "en1", studentId: "s1", subjectId: "sub1", reviewStatus: "APPROVED" } });
    await prisma.enrollment.create({ data: { id: "en3", studentId: "s3", subjectId: "sub1", reviewStatus: "PENDING" } });
    const mod = await prisma.module.create({ data: { id: "mod1", title: "M1", position: 1, term: "PRELIM", subjectId: "sub1" } });
    const lesson = await prisma.lesson.create({ data: { id: "les1", title: "L1", position: 1, moduleId: mod.id } });
    await prisma.lessonProgress.create({ data: { enrollmentId: enrollment.id, lessonId: lesson.id } });

    // Guarded-delete blocker matrix (OPEN-4).
    assert.ok((await deleteBlockers(prisma, "t1")).some(b => /subject/.test(b)));
    const s1Blockers = await deleteBlockers(prisma, "s1");
    assert.ok(s1Blockers.some(b => /submission/.test(b)), s1Blockers.join("; "));
    assert.ok(s1Blockers.some(b => /grade/.test(b)), s1Blockers.join("; "));
    assert.ok(s1Blockers.some(b => /progress/.test(b)), s1Blockers.join("; "));
    assert.deepEqual(await deleteBlockers(prisma, "s3"), []); // bare PENDING enrollment does not block
    assert.deepEqual(await deleteBlockers(prisma, "s4"), []);
    await assert.rejects(assertDeletable(prisma, "s1"), /cannot be deleted/);

    // Reassign-subjects-first.
    await assert.rejects(
      changeUserRole(prisma, "a1", { targetId: "t1", role: "student", expectedRole: "teacher" }),
      /Reassign subjects first/);
    await assert.rejects(
      changeUserRole(prisma, "s4", { targetId: "s2", role: "teacher", expectedRole: "student" }),
      /Administrator/);
    const reassigned = await reassignSubjectTeacher(prisma, "a1", { subjectId: "sub1", teacherId: "t2" });
    assert.equal(reassigned.teacherId, "t2");
    assert.ok(await prisma.auditEvent.findFirst({ where: { action: "SUBJECT_TEACHER_REASSIGNED", subjectId: "sub1" } }));
    await changeUserRole(prisma, "a1", { targetId: "t1", role: "student", expectedRole: "teacher" });
    const t1After = await prisma.user.findUniqueOrThrow({ where: { id: "t1" } });
    assert.equal(t1After.role, "student");
    assert.equal(t1After.teacherReview, null);

    // Audited role grant to teacher sets the approval gate in the same tx.
    await changeUserRole(prisma, "a1", { targetId: "s2", role: "teacher", expectedRole: "student", reason: "Hired" });
    const s2After = await prisma.user.findUniqueOrThrow({ where: { id: "s2" } });
    assert.equal(s2After.role, "teacher");
    assert.equal(s2After.teacherReview, "APPROVED");
    const roleAudit = await prisma.auditEvent.findFirstOrThrow({ where: { action: "ROLE_CHANGED", targetId: "s2" } });
    assert.equal(roleAudit.actorId, "a1");
    assert.equal(roleAudit.reason, "Hired");
    assert.deepEqual(roleAudit.before, { role: "student", teacherReview: null });
    assert.deepEqual(roleAudit.after, { role: "teacher", teacherReview: "APPROVED" });
    await assert.rejects(
      changeUserRole(prisma, "a1", { targetId: "s2", role: "student", expectedRole: "student" }),
      /changed/);

    // Subject creation (draft minimal) + publish toggle.
    const created = await createAdminSubject(prisma, "a1", {
      title: " Filipino ", description: "Wika", gradeLevel: "GRADE_9", teacherId: "t2",
    });
    assert.equal(created.title, "Filipino");
    assert.equal(created.published, false);
    assert.equal(created.juniorHighWorkflow, false);
    assert.equal(created.gradeLevel, "GRADE_9");
    assert.ok(await prisma.auditEvent.findFirst({ where: { action: "SUBJECT_CREATED", subjectId: created.id } }));
    await assert.rejects(createAdminSubject(prisma, "a1", {
      title: "X", gradeLevel: "GRADE_9", teacherId: "s4",
    }), /approved teacher/);
    await assert.rejects(createAdminSubject(prisma, "a1", {
      title: "X", gradeLevel: "GRADE_11" as never, teacherId: "t2",
    }), /grade level/);
    await assert.rejects(createAdminSubject(prisma, "a1", {
      title: "  ", gradeLevel: "GRADE_9", teacherId: "t2",
    }), /title/);
    await setSubjectPublished(prisma, "a1", { subjectId: created.id, published: true });
    const pubAuditCount = await prisma.auditEvent.count({ where: { action: "SUBJECT_PUBLISHED" } });
    assert.equal(pubAuditCount, 1);
    await setSubjectPublished(prisma, "a1", { subjectId: created.id, published: true });
    assert.equal(await prisma.auditEvent.count({ where: { action: "SUBJECT_PUBLISHED" } }), 1); // no-op, no audit

    // Last-active-admin guard (last: it consumes the second admin).
    await changeUserRole(prisma, "a1", { targetId: "a2", role: "student", expectedRole: "admin" });
    await assert.rejects(
      changeUserRole(prisma, "a1", { targetId: "a1", role: "student", expectedRole: "admin" }),
      /last active administrator/);

    // Teacher approval must not demote the last active administrator either:
    // allowed while another admin remains, refused when sole is the only one.
    await prisma.user.create({ data: {
      id: "sole", name: "sole", email: "sole@example.org", emailVerified: true,
      role: "admin", teacherReview: "PENDING",
    } });
    await reviewAccess(prisma, "a1", {
      kind: "teacher", id: "sole", expected: "PENDING", decision: "APPROVED", reason: null,
    });
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: "sole" } })).role, "teacher");
    await prisma.user.create({ data: {
      id: "sole2", name: "sole2", email: "sole2@example.org", emailVerified: true,
      role: "admin", teacherReview: "PENDING",
    } });
    await prisma.user.update({ where: { id: "a1" }, data: { banned: true } });
    await assert.rejects(
      reviewAccess(prisma, "sole2", {
        kind: "teacher", id: "sole2", expected: "PENDING", decision: "APPROVED", reason: null,
      }),
      /last active administrator/);
  } finally {
    await prisma.$disconnect();
    await server.stop();
    await db.close();
  }
});
