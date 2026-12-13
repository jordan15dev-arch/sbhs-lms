import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { academicRoles, onboardingChange } from "@/lib/roles";
import { parseReview, reviewAccess } from "@/lib/lms/access-review";

test("onboarding cannot grant a privileged role", () => {
  assert.equal(onboardingChange("admin"), null);
  assert.equal(onboardingChange("student,admin"), null);
  assert.deepEqual(onboardingChange("teacher"), { teacherReview: "PENDING" });
  assert.deepEqual(onboardingChange("student"), { role: "student" });
});

test("reject invalid review decisions and target types", () => {
  const form = new FormData();
  form.set("kind", "teacher");
  form.set("id", "applicant");
  form.set("expected", "PENDING");
  form.set("decision", "admin");
  assert.equal(parseReview(form), null);
  form.set("decision", "APPROVED");
  form.set("kind", "role");
  assert.equal(parseReview(form), null);
  // Reversal (expected already decided) requires an internal reason.
  form.set("kind", "teacher");
  form.set("expected", "APPROVED");
  form.set("decision", "REJECTED");
  assert.equal(parseReview(form), null);
  form.set("reason", "Moved to another school");
  assert.deepEqual(parseReview(form), {
    kind: "teacher", id: "applicant", expected: "APPROVED", decision: "REJECTED", reason: "Moved to another school",
  });
  form.set("reason", "x".repeat(501));
  assert.equal(parseReview(form), null);
});

test("teacher access needs a verified account, active role and approval independent of provider", () => {
  const user = { role: "teacher", emailVerified: true, teacherReview: "APPROVED", banned: false, banExpires: null };
  assert.deepEqual(academicRoles(user), ["teacher"]);
  assert.deepEqual(academicRoles({ ...user, emailVerified: false }), []);
  assert.deepEqual(academicRoles({ ...user, banned: true }), []);
  assert.deepEqual(academicRoles({ ...user, role: "student" }), ["student"]);
  assert.deepEqual(academicRoles({ ...user, role: "admin,teacher", teacherReview: "PENDING" }), ["admin"]);
});

test("migration pauses legacy access; administrator decisions gate reads and persist history", async () => {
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
      if (migration === "20261208000000_academic_access_review") {
        await db.exec(`
          INSERT INTO "User" (id,name,email,"updatedAt","emailVerified",role) VALUES
          ('a','Admin','a@example.org',now(),true,'admin'),
          ('t','Teacher','t@example.org',now(),true,'teacher'),
          ('s','Student','s@example.org',now(),true,'student');
          INSERT INTO "Subject" (id,title,"teacherId","updatedAt",published) VALUES ('math','Math','t',now(),true);
          INSERT INTO "Enrollment" (id,"subjectId","studentId") VALUES ('e','math','s');
          INSERT INTO "SubjectTerm" (id,"subjectId",term,"updatedAt") VALUES ('pre','math','PRELIM',now());
          INSERT INTO "Assessment" (id,"subjectTermId",scope,type,title,"maxScore",position,"updatedAt")
          VALUES ('exam','pre','TERM','EXAM','Exam',100,1,now());
          INSERT INTO "Submission" (id,"assessmentId","studentId",content,status,score,"updatedAt")
          VALUES ('work','exam','s','Original answer','GRADED',85,now());
          INSERT INTO "TermGrade" (id,"subjectTermId","studentId","finalGrade",weights,"finalizedAt")
          VALUES ('grade','pre','s',85,'{}',now());
        `);
      }
      await db.exec(await readFile(`${directory}/${migration}/migration.sql`, "utf8"));
    }
    const { getStudentSubjectPage, getStudentAssessmentPage } = await import("@/lib/lms/student-queries");
    const { getStudentDashboard } = await import("@/features/performance/student");
    const teacher = () => prisma.user.findUniqueOrThrow({ where: { id: "t" } });
    assert.deepEqual(academicRoles(await teacher()), []);
    assert.equal(await getStudentSubjectPage("s", "math"), null);
    assert.equal(await getStudentAssessmentPage("s", "exam"), null);
    assert.equal((await getStudentDashboard("s")).stats.enrolled, 0);
    const approval = { kind: "teacher", expected: "PENDING", id: "t", decision: "APPROVED", reason: null } as const;
    await assert.rejects(reviewAccess(prisma, "t", approval), /Administrator/);
    await reviewAccess(prisma, "a", approval);
    assert.deepEqual(academicRoles(await teacher()), ["teacher"]);
    await assert.rejects(reviewAccess(prisma, "a", approval), /changed/);
    const enrollment = { ...approval, kind: "enrollment", id: "e" } as const;
    await assert.rejects(reviewAccess(prisma, "s", enrollment), /Administrator/);
    await reviewAccess(prisma, "a", enrollment);
    assert.ok(await getStudentSubjectPage("s", "math"));
    assert.ok(await getStudentAssessmentPage("s", "exam"));
    assert.equal((await getStudentDashboard("s")).stats.enrolled, 1);
    const { countDueSoon, getUpcomingDeadlines } = await import("@/features/assessments/student-deadlines");
    const now = new Date("2026-12-09T00:00:00Z");
    const nextWeek = new Date(+now + 7 * 86_400_000);
    const calendarModule = await prisma.module.create({ data: { title: "Calendar module", position: 1, subjectId: "math" } });
    for (const [id, dueAt] of [["today", now], ["next-week", nextWeek]] as const) {
      await prisma.assessment.create({ data: {
        id, dueAt, subjectTermId: "pre", moduleId: calendarModule.id, scope: "MODULE", type: "QUIZ",
        title: id, maxScore: 10, position: 2
      } });
    }
    assert.equal(await countDueSoon("s", now), 1);
    assert.equal(await countDueSoon("t", now), 0);
    assert.deepEqual((await getUpcomingDeadlines("s", now)).map(item => item.id), ["today", "next-week"]);
    await prisma.submission.create({ data: { assessmentId: "today", studentId: "s", status: "IN_PROGRESS" } });
    assert.equal(await countDueSoon("s", now), 1);
    await prisma.submission.update({ where: { assessmentId_studentId: { assessmentId: "today", studentId: "s" } }, data: { status: "SUBMITTED" } });
    assert.equal(await countDueSoon("s", now), 0);
    await prisma.subject.update({ where: { id: "math" }, data: { juniorHighWorkflow: true } });
    assert.deepEqual(await getUpcomingDeadlines("s", now), []);
    await prisma.curriculumSlot.create({ data: {
      moduleId: calendarModule.id, kind: "EVALUATION", assessmentId: "next-week", assessmentType: "QUIZ", published: true
    } });
    assert.deepEqual((await getUpcomingDeadlines("s", now)).map(item => item.id), ["next-week"]);
    assert.equal(await getStudentSubjectPage("t", "math"), null);
    await reviewAccess(prisma, "a", { ...enrollment, expected: "APPROVED", decision: "REJECTED", reason: "Schedule conflict" });
    assert.equal(await getStudentSubjectPage("s", "math"), null);
    assert.deepEqual(await getUpcomingDeadlines("s", now), []);
    // Reassign-first: the approved teacher still owns Math, so reversal is blocked.
    await assert.rejects(
      reviewAccess(prisma, "a", { ...approval, expected: "APPROVED", decision: "REJECTED", reason: "Moved" }),
      /Reassign subjects first/);
    await prisma.user.create({ data: {
      id: "t2", name: "Teacher Two", email: "t2@example.org", emailVerified: true,
      role: "teacher", teacherReview: "APPROVED",
    } });
    await prisma.subject.update({ where: { id: "math" }, data: { teacherId: "t2" } });
    await reviewAccess(prisma, "a", { ...approval, expected: "APPROVED", decision: "REJECTED", reason: "Moved to another school" });
    assert.deepEqual(academicRoles(await teacher()), []);
    const history = await prisma.auditEvent.findMany({ orderBy: { createdAt: "asc" } });
    assert.equal(history.length, 4);
    assert.ok(history.every(row => row.actorId === "a"));
    assert.deepEqual(history.map(row => row.action).sort(),
      ["ENROLLMENT_APPROVED", "ENROLLMENT_REJECTED", "TEACHER_APPROVED", "TEACHER_REJECTED"]);
    const enrollmentReversal = history.find(row => row.action === "ENROLLMENT_REJECTED");
    assert.equal(enrollmentReversal?.reason, "Schedule conflict");
    assert.deepEqual(enrollmentReversal?.before, { reviewStatus: "APPROVED" });
    assert.deepEqual(enrollmentReversal?.after, { reviewStatus: "REJECTED" });
    assert.equal(await prisma.accessDecision.count(), 0); // OPEN-3: legacy table frozen, no new writes
    assert.equal(await prisma.enrollment.count(), 1);
    assert.equal((await prisma.submission.findUniqueOrThrow({ where: { id: "work" } })).content, "Original answer");
    assert.equal(Number((await prisma.termGrade.findUniqueOrThrow({ where: { id: "grade" } })).finalGrade), 85);
    const applicant = await prisma.user.create({ data: {
      id: "new", email: "new@example.org", name: "Applicant", emailVerified: true,
      teacherReview: "PENDING",
      accounts: { create: { id: "google-account", providerId: "google", accountId: "google-id" } }
    } });
    assert.deepEqual(academicRoles(applicant), []);
    await reviewAccess(prisma, "a", { ...approval, id: applicant.id });
    assert.deepEqual(academicRoles(await prisma.user.findUniqueOrThrow({ where: { id: applicant.id } })), ["teacher"]);
  } finally {
    await prisma.$disconnect();
    await server.stop();
    await db.close();
  }
});
