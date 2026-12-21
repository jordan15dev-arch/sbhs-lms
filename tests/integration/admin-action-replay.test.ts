import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import Module from "node:module";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

/**
 * Phase 1A requirement 2: direct replay of the grading, curriculum, and
 * finalization server actions as an authenticated Administrator must be
 * denied by the real access gates and leave stored state unchanged, while
 * the same actions succeed for the assigned teacher (controls).
 *
 * Only the session transport is substituted (Better Auth `getSession` and
 * `next/headers`); `requireSubjectTeacher`/`requireSession`, the actions,
 * and every transaction are the production code paths, with role state read
 * from the database on each call.
 */
let actor: { id: string; impersonatedBy: string | null } = { id: "admin", impersonatedBy: null };

function substitute(path: string, exports: object) {
  const id = require.resolve(path);
  const stub = new Module(id);
  stub.exports = exports;
  stub.loaded = true;
  require.cache[id] = stub;
}

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

test("administrator replay of grading/curriculum/finalization is denied; teacher controls succeed", async () => {
  const db = await PGlite.create();
  const server = new PGLiteSocketServer({ db, host: "127.0.0.1", port: 0, maxConnections: 10 });
  await server.start();
  // Own Node test process; never use the configured database.
  process.env.DATABASE_URL = `postgresql://postgres@${server.getServerConn()}/postgres`;
  substitute("@/server/auth/auth", {
    auth: {
      api: {
        getSession: async () => ({
          user: { id: actor.id, email: `${actor.id}@example.org`, name: actor.id, emailVerified: true },
          session: { id: `sess-${actor.id}`, userId: actor.id, impersonatedBy: actor.impersonatedBy },
        }),
      },
    },
  });
  substitute("next/headers", { headers: async () => new Headers() });
  substitute("next/cache", { revalidatePath() {}, revalidateTag() {} });
  const { prisma } = await import("@/server/db/prisma");
  const { gradeSubmission } = await import("@/app/(protected)/teacher/assessments/[assessmentId]/actions");
  const { finalizeTerm } = await import("@/app/(protected)/teacher/subjects/[subjectId]/terms/[term]/actions");
  const { configureCurriculum } = await import("@/lib/lms/curriculum-actions");
  try {
    const directory = "prisma/migrations";
    const migrations = (await readdir(directory, { withFileTypes: true }))
      .filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
    for (const migration of migrations) {
      await db.exec(await readFile(`${directory}/${migration}/migration.sql`, "utf8"));
    }
    const user = (id: string, role: string | null, extra: object = {}) =>
      prisma.user.create({ data: { id, name: id, email: `${id}@example.org`, emailVerified: true, role, ...extra } });
    await user("admin", "admin");
    await user("teacher", "teacher", { teacherReview: "APPROVED" });
    await user("s1", "student");
    const { manageSection } = await import("@/app/(protected)/admin/sections/actions");
    const { requestSection } = await import("@/app/(protected)/student/sections/actions");
    const { decideAccess, decideAccessState, setPublishedState, reassignSubjectState } = await import("@/app/(protected)/admin/actions");
    const create = form({ operation: "create", name: "North", gradeLevelId: "grade_10", academicYear: "2026-2027" });
    for (const id of ["teacher", "s1", "admin"]) {
      actor = { id, impersonatedBy: id === "admin" ? "other" : null };
      assert.equal((await manageSection({ ok: true }, create)).ok, false);
    }
    assert.equal(await prisma.section.count(), 0);
    const review = form({ kind: "enrollment", id: "e", expected: "REVOKED", decision: "APPROVED", reason: "Replay" });
    await assert.rejects(decideAccess(review), /Administrator access required/);
    for (const action of [decideAccessState, setPublishedState, reassignSubjectState]) {
      assert.deepEqual(await action({ ok: true }, review), { ok: false, error: "Administrator access required." });
    }
    actor = { id: "admin", impersonatedBy: null };
    assert.equal((await manageSection({ ok: true }, create)).ok, true);
    const section = await prisma.section.findFirstOrThrow();
    const request = form({ studentId: "admin", sectionId: section.id });
    for (const id of ["admin", "teacher", "s1"]) {
      actor = { id, impersonatedBy: id === "s1" ? "admin" : null };
      assert.equal((await requestSection({ ok: true }, request)).ok, false);
    }
    assert.equal(await prisma.sectionEnrollmentRequest.count(), 0);
    actor = { id: "s1", impersonatedBy: null };
    assert.equal((await requestSection({ ok: true }, request)).ok, true);
    assert.equal((await prisma.sectionEnrollmentRequest.findFirstOrThrow()).studentId, "s1");
    await prisma.subjectDefinition.create({
      data: { id: "def-shared", title: "Math", gradeLevel: { connect: { code: "GRADE_10" } } }
    });
    const subject = await prisma.subject.create({
      data: { id: "sub1", title: "Math", teacherId: "teacher", published: true, subjectDefinitionId: "def-shared" },
    });
    const term = await prisma.subjectTerm.create({
      data: {
        id: "term1", subjectId: subject.id, term: "PRELIM",
        activitiesWeight: 100, quizzesWeight: 0, assignmentsWeight: 0, examWeight: 0,
      },
    });
    // The graded work is a module activity: a TERM-exam submission would make
    // the domain itself refuse the designation control (started-exam lock),
    // which would mask the authorization control this test exists to prove.
    const moduleRow = await prisma.module.create({
      data: { id: "mod1", subjectId: subject.id, term: "PRELIM", title: "Module 1", position: 1 },
    });
    await prisma.assessment.create({
      data: { id: "exam1", subjectTermId: term.id, scope: "TERM", type: "EXAM", title: "Exam", maxScore: 100, position: 1 },
    });
    const activity = await prisma.assessment.create({
      data: {
        id: "act1", subjectTermId: term.id, scope: "MODULE", moduleId: moduleRow.id,
        type: "ACTIVITY", title: "Activity", maxScore: 100, position: 1,
      },
    });
    await prisma.enrollment.create({
      data: { studentId: "s1", subjectId: subject.id, reviewStatus: "APPROVED" },
    });
    const submission = await prisma.submission.create({
      data: { id: "subm1", assessmentId: activity.id, studentId: "s1", status: "SUBMITTED", content: "answer" },
    });

    const snapshot = async () => ({
      submission: await prisma.submission.findUniqueOrThrow({ where: { id: submission.id } }),
      subject: await prisma.subject.findUniqueOrThrow({ where: { id: subject.id } }),
      term: await prisma.subjectTerm.findUniqueOrThrow({ where: { id: term.id } }),
      grades: await prisma.termGrade.findMany({ where: { subjectTermId: term.id } }),
    });
    const before = await snapshot();

    // --- Administrator direct replay: every action denied, nothing changes.
    actor = { id: "admin", impersonatedBy: null };
    const graded = await gradeSubmission(null, form({ submissionId: submission.id, score: "75", feedback: "replay" }));
    assert.equal(graded.ok, false);
    assert.match(graded.ok === false ? graded.error : "", /permission/i);

    const configured = await configureCurriculum(null, form({ termId: term.id, revision: "0", action: "designate" }));
    assert.equal(configured.ok, false);

    const finalized = await finalizeTerm(null, form({ subjectTermId: term.id }));
    assert.equal(finalized.ok, false);
    assert.match(finalized.ok === false ? finalized.error : "", /permission/i);

    const afterAdmin = await snapshot();
    assert.deepEqual(afterAdmin.submission, before.submission);
    assert.equal(afterAdmin.submission.status, "SUBMITTED");
    assert.equal(afterAdmin.submission.score, null);
    assert.equal(afterAdmin.submission.gradedById, null);
    assert.equal(afterAdmin.subject.juniorHighWorkflow, before.subject.juniorHighWorkflow);
    assert.equal(afterAdmin.term.curriculumRevision, before.term.curriculumRevision);
    assert.equal(afterAdmin.term.curriculumReadyAt, null);
    assert.equal(afterAdmin.term.finalizedAt, null);
    assert.equal(afterAdmin.term.finalizedById, null);
    assert.equal(afterAdmin.grades.length, 0);

    // --- Assigned-teacher controls: the same payloads succeed.
    actor = { id: "teacher", impersonatedBy: null };
    assert.deepEqual(
      await gradeSubmission(null, form({ submissionId: submission.id, score: "75", feedback: "control" })),
      { ok: true },
    );
    const gradedRow = await prisma.submission.findUniqueOrThrow({ where: { id: submission.id } });
    assert.equal(gradedRow.status, "GRADED");
    assert.equal(Number(gradedRow.score), 75);
    assert.equal(gradedRow.gradedById, "teacher");

    assert.deepEqual(
      await configureCurriculum(null, form({ termId: term.id, revision: "0", action: "designate" })),
      { ok: true },
    );
    assert.equal((await prisma.subject.findUniqueOrThrow({ where: { id: subject.id } })).juniorHighWorkflow, true);

    assert.deepEqual(await finalizeTerm(null, form({ subjectTermId: term.id })), { ok: true });
    const finalizedRow = await prisma.subjectTerm.findUniqueOrThrow({ where: { id: term.id } });
    assert.ok(finalizedRow.finalizedAt);
    assert.equal(finalizedRow.finalizedById, "teacher");
    const grades = await prisma.termGrade.findMany({ where: { subjectTermId: term.id } });
    assert.equal(grades.length, 1);
    assert.equal(grades[0].studentId, "s1");
    assert.equal(Number(grades[0].finalGrade), 75);
  } finally {
    await prisma.$disconnect();
    await server.stop();
    await db.close();
  }
});
