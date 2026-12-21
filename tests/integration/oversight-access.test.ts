import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import {
  changeUserRole, createAdminSubject, reassignSubjectTeacher, setSubjectPublished
} from "@/lib/lms/admin-domain";
import { reviewAccess } from "@/lib/lms/access-review";

/**
 * Option C (read-only Academic Oversight) + prerequisite guards #3/#10/#11.
 * Transaction-level enforcement: admins and impersonated actors must fail
 * inside the same lockSubjectAccess transaction every academic write uses.
 */
test("oversight: viewer/writer separation, impersonation blocks, stored-state guards", async () => {
  const db = await PGlite.create();
  const server = new PGLiteSocketServer({ db, host: "127.0.0.1", port: 0, maxConnections: 10 });
  await server.start();
  // Own Node test process; never use the configured database.
  process.env.DATABASE_URL = `postgresql://postgres@${server.getServerConn()}/postgres`;
  const { prisma } = await import("@/server/db/prisma");
  const { withWritableTerm, recordLessonRead, SubjectAccessError } = await import("@/lib/lms/term-write");
  const { changeCurriculum } = await import("@/lib/lms/curriculum");
  const { confirmSubmission, saveSubmissionDraft } = await import("@/lib/lms/submission-write");
  const { sbhsDatabaseHooks } = await import("@/server/auth/admin-audit-plugin");
  try {
    const directory = "prisma/migrations";
    const migrations = (await readdir(directory, { withFileTypes: true }))
      .filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
    for (const migration of migrations) {
      await db.exec(await readFile(`${directory}/${migration}/migration.sql`, "utf8"));
    }
    const user = (id: string, role: string | null, extra: object = {}) =>
      prisma.user.create({ data: { id, name: id, email: `${id}@example.org`, emailVerified: true, role, ...extra } });
    await user("a1", "admin");
    await user("a2", "admin");
    await user("t1", "teacher", { teacherReview: "APPROVED" });
    await user("t2", "teacher", { teacherReview: "APPROVED" });
    await user("tbanned", "teacher", { teacherReview: "APPROVED", banned: true });
    await prisma.user.create({ data: {
      id: "tunver", name: "tunver", email: "tunver@example.org", emailVerified: false,
      role: "teacher", teacherReview: "APPROVED"
    } });
    await user("s1", "student");
    await prisma.subjectDefinition.create({
      data: { id: "def-shared", title: "Math", gradeLevel: { connect: { code: "GRADE_10" } } }
    });
    await prisma.subject.create({ data: { id: "sub1", title: "Math", teacherId: "t1", published: true, subjectDefinitionId: "def-shared" } });
    const term = await prisma.subjectTerm.create({ data: { id: "pre1", subjectId: "sub1", term: "PRELIM" } });
    const mod = await prisma.module.create({ data: { id: "mod1", title: "M1", position: 1, term: "PRELIM", subjectId: "sub1" } });
    const act = await prisma.assessment.create({ data: {
      id: "act1", subjectTermId: term.id, scope: "MODULE", moduleId: mod.id, type: "ACTIVITY", title: "Act", maxScore: 10, position: 1
    } });
    const enrollment = await prisma.enrollment.create({
      data: { studentId: "s1", subjectId: "sub1", reviewStatus: "APPROVED" }
    });
    const lesson = await prisma.lesson.create({ data: { id: "les1", title: "L1", position: 1, moduleId: mod.id } });
    await prisma.subject.create({ data: { id: "subBanned", title: "BannedTeachSub", teacherId: "tbanned", published: true, subjectDefinitionId: "def-shared" } });
    await prisma.subject.create({ data: { id: "subUnver", title: "UnverTeachSub", teacherId: "tunver", published: true, subjectDefinitionId: "def-shared" } });
    await prisma.subject.create({ data: { id: "draftBanned", title: "DraftBanned", teacherId: "tbanned", published: false, subjectDefinitionId: "def-shared" } });

    const probe = async (tx: Parameters<Parameters<typeof withWritableTerm>[2]>[0]) => {
      await tx.subjectTerm.update({ where: { id: term.id }, data: { activitiesWeight: 20 } });
    };

    // T1: administrator and non-owner teacher are blocked at the transaction
    // layer; the owner teacher passes. Nothing is written on failure.
    await assert.rejects(withWritableTerm(term.id, "a1", probe), SubjectAccessError);
    await assert.rejects(withWritableTerm(term.id, "t2", probe), SubjectAccessError);
    await withWritableTerm(term.id, "t1", probe);
    assert.equal((await prisma.subjectTerm.findUniqueOrThrow({ where: { id: term.id } })).activitiesWeight, 20);

    // T1b: curriculum configuration (designate) is equally closed to admins
    // and to impersonated teachers.
    await assert.rejects(changeCurriculum(term.id, "a1", 0, { action: "designate" }), /access/);
    await assert.rejects(changeCurriculum(term.id, "t1", 0, { action: "designate" }, true), /impersonating/);
    assert.equal((await prisma.subject.findUniqueOrThrow({ where: { id: "sub1" } })).juniorHighWorkflow, false);
    await changeCurriculum(term.id, "t1", 0, { action: "designate" });
    assert.equal((await prisma.subject.findUniqueOrThrow({ where: { id: "sub1" } })).juniorHighWorkflow, true);

    // T2 (tx layer): impersonated manager write is refused before any write.
    await assert.rejects(withWritableTerm(term.id, "t1", probe, true), /impersonating/);

    // Impersonated student: draft/confirm/lesson-progress writes refused and
    // leave no rows; the same writes succeed unimpersonated (control).
    const input = { assessmentId: act.id, subjectTermId: term.id, studentId: "s1", content: "answer", linkUrl: null };
    await assert.rejects(saveSubmissionDraft({ ...input, impersonated: true }), /impersonating/);
    await assert.rejects(confirmSubmission({ ...input, impersonated: true }), /impersonating/);
    assert.equal(await prisma.submission.count({ where: { studentId: "s1" } }), 0);
    await assert.rejects(recordLessonRead("s1", lesson.id, "sub1", true), /impersonating/);
    assert.equal(await prisma.lessonProgress.count({ where: { enrollmentId: enrollment.id } }), 0);
    await saveSubmissionDraft(input);
    assert.equal(await prisma.submission.count({ where: { studentId: "s1", status: "IN_PROGRESS" } }), 1);
    await recordLessonRead("s1", lesson.id, "sub1");
    assert.equal(await prisma.lessonProgress.count({ where: { enrollmentId: enrollment.id } }), 1);

    // #11: publishing revalidates teacher eligibility; unpublishing always works.
    await assert.rejects(
      setSubjectPublished(prisma, "a1", { subjectId: "draftBanned", published: true }), /approved teacher/);
    await setSubjectPublished(prisma, "a1", { subjectId: "subBanned", published: false });

    // #3: reassign-first uses stored state, so banned/unverified teachers are
    // still blocked on reversal and role change until subjects move.
    await assert.rejects(
      reviewAccess(prisma, "a1", { kind: "teacher", id: "tbanned", expected: "APPROVED", decision: "REJECTED", reason: "policy" }),
      /Reassign subjects first/);
    await assert.rejects(
      reviewAccess(prisma, "a1", { kind: "teacher", id: "tunver", expected: "APPROVED", decision: "REJECTED", reason: "policy" }),
      /Reassign subjects first/);
    await assert.rejects(
      changeUserRole(prisma, "a1", { targetId: "tbanned", role: "student", expectedRole: "teacher" }),
      /Reassign subjects first/);
    await reassignSubjectTeacher(prisma, "a1", { subjectId: "subBanned", teacherId: "t2" });
    await reassignSubjectTeacher(prisma, "a1", { subjectId: "draftBanned", teacherId: "t2" });
    await changeUserRole(prisma, "a1", { targetId: "tbanned", role: "student", expectedRole: "teacher" });

    // Subject creation seeds all three terms in the creation transaction.
    await prisma.subjectDefinition.create({
      data: { id: "def-science", title: "Science", gradeLevel: { connect: { code: "GRADE_10" } } }
    });
    const created = await createAdminSubject(prisma, "a1", {
      subjectDefinitionId: "def-science", teacherId: "t2"
    });
    const seeded = await prisma.subjectTerm.findMany({ where: { subjectId: created.id }, orderBy: { term: "asc" } });
    assert.deepEqual(seeded.map(row => row.term).sort(), ["FINALS", "MIDTERM", "PRELIM"]);

    // Sequential lock-order evidence: a teacher banned after assignment can
    // no longer write (eligibility re-read under the transaction locks).
    await prisma.user.update({ where: { id: "t2" }, data: { banned: true } });
    const t2Term = seeded[0];
    await assert.rejects(
      withWritableTerm(t2Term.id, "t2", tx => tx.subjectTerm.update({ where: { id: t2Term.id }, data: { activitiesWeight: 20 } })),
      SubjectAccessError);

    // Last-admin delete guard (DB hook backstop): with two admins the hook
    // passes for a2; once a1 is the sole active admin it refuses.
    await sbhsDatabaseHooks.user.delete.before({ id: "a2" }, { path: "/admin/remove-user" });
    await changeUserRole(prisma, "a1", { targetId: "a2", role: "student", expectedRole: "admin" });
    await assert.rejects(
      sbhsDatabaseHooks.user.delete.before({ id: "a1" }, { path: "/admin/remove-user" }),
      /last active administrator/);
  } finally {
    await prisma.$disconnect();
    await server.stop();
    await db.close();
  }
});
