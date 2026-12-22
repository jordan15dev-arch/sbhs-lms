import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { assertDeletable, reassignSubjectTeacher, setSubjectPublished } from "@/lib/lms/admin-domain";
import {
  archiveGradeLevel,
  archiveSection,
  assignOfferingToSection,
  createGradeLevel,
  createOfferingForSection,
  createSection,
  createSubjectDefinition,
  decideSectionRequest,
  removeOfferingFromSection,
  updateSubjectDefinition,
  requestSectionEnrollment,
  reverseSectionEnrollment,
  setGradeTemplate,
  unassignSectionStudent
} from "@/lib/lms/section-domain";

test("populated grade migration preserves legacy identity and rolls back transactionally", async () => {
  const db = await PGlite.create();
  try {
    const target = "20261221120000_section_enrollment_grades";
    for (const entry of (await readdir("prisma/migrations", { withFileTypes: true }))
      .filter(row => row.isDirectory() && row.name < target).map(row => row.name).sort()) {
      await db.exec(await readFile(`prisma/migrations/${entry}/migration.sql`, "utf8"));
    }
    await db.exec(`
      INSERT INTO "User" (id,name,email,"updatedAt") VALUES ('u','Original','old@example.org',now());
      INSERT INTO "Subject" (id,title,"teacherId","gradeLevel","updatedAt")
      SELECT 's'||n,'Math','u',('GRADE_'||n)::"GradeLevel",now() FROM generate_series(7,10) n;
      INSERT INTO "Enrollment" (id,"studentId","subjectId","reviewStatus") VALUES ('e','u','s7','APPROVED');
      INSERT INTO "SubjectTerm" (id,"subjectId",term,"finalizedAt","updatedAt") VALUES ('past','s7','PRELIM',now(),now());
      INSERT INTO "Module" (id,"subjectId",title,position) VALUES ('m','s7','First',1);
      INSERT INTO "Lesson" (id,"moduleId",title,position) VALUES ('l','m','First lesson',1);
      INSERT INTO "LessonProgress" (id,"enrollmentId","lessonId") VALUES ('lp','e','l');
      INSERT INTO "Assessment" (id,"subjectTermId","moduleId",scope,type,title,"maxScore",position,"updatedAt")
        VALUES ('work','past','m','MODULE','ACTIVITY','First activity',100,1,now());
      INSERT INTO "Submission" (id,"assessmentId","studentId",content,status,score,feedback,"updatedAt")
        VALUES ('sub','work','u','Original answer','GRADED',83,'Original feedback',now());
      INSERT INTO "TermGrade" (id,"studentId","subjectTermId","finalGrade",weights,"finalizedAt")
      VALUES ('snapshot','u','past',83,'{}',now());
    `);
    const snapshot = async () => (await db.query(`SELECT row_to_json(g) AS grade, row_to_json(t) AS term,
      row_to_json(s) AS submission, row_to_json(p) AS progress
      FROM "TermGrade" g, "SubjectTerm" t, "Submission" s, "LessonProgress" p`)).rows;
    const before = await snapshot();
    assert.equal(before.length, 1);
    const migration = await readFile(`prisma/migrations/${target}/migration.sql`, "utf8");
    await db.exec(`BEGIN;\n${migration}\nROLLBACK;`);
    assert.deepEqual((await db.query(`SELECT "gradeLevel" FROM "Subject" WHERE id='s7'`)).rows, [{ gradeLevel: "GRADE_7" }]);
    await db.exec(migration);
    assert.deepEqual((await db.query(`SELECT s.id, g.code FROM "Subject" s
      JOIN "SubjectDefinition" d ON d.id=s."subjectDefinitionId"
      JOIN "GradeLevel" g ON g.id=d."gradeLevelId" ORDER BY g."sortOrder"`)).rows,
      [7,8,9,10].map(n => ({ id: `s${n}`, code: `GRADE_${n}` })));
    assert.deepEqual((await db.query(`SELECT id,"subjectId","reviewStatus",source,"sectionRequestId" FROM "Enrollment"`)).rows,
      [{ id: "e", subjectId: "s7", reviewStatus: "APPROVED", source: "LEGACY_INDIVIDUAL", sectionRequestId: null }]);
    assert.deepEqual(await snapshot(), before);
    assert.deepEqual((await db.query(`SELECT (SELECT count(*) FROM "Section")::int AS sections,
      (SELECT count(*) FROM "GradeSubjectTemplate")::int AS templates,
      (SELECT count(*) FROM "StudentSectionMembership")::int AS memberships`)).rows,
      [{ sections: 0, templates: 0, memberships: 0 }]);
  } finally {
    await db.close();
  }
});

/**
 * Phase 2 backend: multi-grade structure (SEC-18/19/20), section-based
 * enrollment lifecycle (SEC-11…17, SEC-21 enroll-on-publish), provenance and
 * REVOKED semantics. Browser coverage lives in tests/browser/sections.spec.ts.
 */
test("section domain: grades, templates, provisioning, approval, transfer, reversal", async () => {
  const db = await PGlite.create();
  const server = new PGLiteSocketServer({ db, host: "127.0.0.1", port: 0, maxConnections: 10 });
  await server.start();
  process.env.DATABASE_URL = `postgresql://postgres@${server.getServerConn()}/postgres`;
  const { prisma } = await import("@/server/db/prisma");
  const { withWritableTerm, SubjectAccessError } = await import("@/lib/lms/term-write");
  try {
    const directory = "prisma/migrations";
    const migrations = (await readdir(directory, { withFileTypes: true }))
      .filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
    for (const migration of migrations) {
      await db.exec(await readFile(`${directory}/${migration}/migration.sql`, "utf8"));
    }
    const user = (id: string, role: string, teacherReview: "APPROVED" | null = null) =>
      prisma.user.create({ data: { id, name: id, email: `${id}@example.org`, emailVerified: true, role, teacherReview } });
    await user("a1", "admin");
    await user("t1", "teacher", "APPROVED");
    await user("t2", "teacher", "APPROVED");
    await user("s1", "student");
    await user("s2", "student");
    await user("s3", "student");

    // Migration seeded Grade 7-10 rows; a brand-new grade works with no code change.
    const grade11 = await createGradeLevel(prisma, "a1", { code: "GRADE_11", name: "Grade 11", sortOrder: 11 });
    assert.equal(grade11.code, "GRADE_11");
    await archiveGradeLevel(prisma, "a1", grade11.id);

    // Definitions + Grade-10 template (defaults for future sections only).
    const mathDef = await createSubjectDefinition(prisma, "a1", { title: "Mathematics 10", gradeLevelId: "grade_10" });
    const sciDef = await createSubjectDefinition(prisma, "a1", { title: "Science 10", gradeLevelId: "grade_10" });
    const engDef = await createSubjectDefinition(prisma, "a1", { title: "English 10", gradeLevelId: "grade_10" });
    const math9Def = await createSubjectDefinition(prisma, "a1", { title: "Mathematics 9", gradeLevelId: "grade_9" });
    await assert.rejects(archiveGradeLevel(prisma, "a1", "grade_10"), /still in use/);
    await setGradeTemplate(prisma, "a1", "grade_10", [mathDef.id, sciDef.id]);
    await assert.rejects(updateSubjectDefinition(prisma, "a1", mathDef.id, { gradeLevelId: "grade_9" }), /template/);
    await assert.rejects(setGradeTemplate(prisma, "a1", "grade_10", [math9Def.id]), /another grade/);

    // Section creation provisions template offerings (draft, teacher-less).
    const auditCount = await prisma.auditEvent.count();
    await db.exec(`ALTER TABLE "AuditEvent" ADD CONSTRAINT fail_provision CHECK (action <> 'SECTION_CREATED')`);
    await assert.rejects(createSection(prisma, "a1", {
      name: "Failed provisioning", gradeLevelId: "grade_10", academicYear: "2026-2027"
    }), /fail_provision/);
    assert.equal(await prisma.section.count(), 0);
    assert.equal(await prisma.subject.count(), 0);
    assert.equal(await prisma.auditEvent.count(), auditCount);
    await db.exec(`ALTER TABLE "AuditEvent" DROP CONSTRAINT fail_provision`);
    const { section: mabini, provisionedSubjectIds } = await createSection(prisma, "a1", {
      name: "Mabini", gradeLevelId: "grade_10", academicYear: "2026-2027"
    });
    assert.equal(provisionedSubjectIds.length, 2);
    await assert.rejects(createSection(prisma, "a1", {
      name: " mabini ", gradeLevelId: "grade_10", academicYear: "2026-2027"
    }), /already exists/);
    await assert.rejects(createOfferingForSection(prisma, "a1", {
      sectionId: mabini.id, subjectDefinitionId: math9Def.id
    }), /another grade/);
    const offeringsOf = async (sectionId: string) =>
      (await prisma.sectionSubject.findMany({
        where: { sectionId, endedAt: null }, include: { subject: true }
      })).map(row => row.subject);
    const mabiniOfferings = await offeringsOf(mabini.id);
    const mathOff = mabiniOfferings.find(s => s.title === "Mathematics 10")!;
    const sciOff = mabiniOfferings.find(s => s.title === "Science 10")!;
    assert.equal(mathOff.teacherId, null);
    assert.equal(mathOff.published, false);
    assert.equal(mathOff.academicYear, "2026-2027");
    assert.equal(await prisma.subjectTerm.count({ where: { subjectId: mathOff.id } }), 3);

    // Template edits never modify the existing section (snapshot semantics).
    await setGradeTemplate(prisma, "a1", "grade_10", [mathDef.id]);
    assert.equal((await offeringsOf(mabini.id)).length, 2);

    // Publish gate: teacher-less offerings cannot publish; assign then publish.
    await assert.rejects(setSubjectPublished(prisma, "a1", { subjectId: mathOff.id, published: true }), /Assign a teacher/);
    await reassignSubjectTeacher(prisma, "a1", { subjectId: mathOff.id, teacherId: "t1" });
    await reassignSubjectTeacher(prisma, "a1", { subjectId: sciOff.id, teacherId: "t2" });
    await setSubjectPublished(prisma, "a1", { subjectId: mathOff.id, published: true });
    await setSubjectPublished(prisma, "a1", { subjectId: sciOff.id, published: true });

    // Legacy individual rows predating approval: s1 PENDING in Science, s2 REJECTED in Math.
    await prisma.enrollment.create({ data: { studentId: "s1", subjectId: sciOff.id, reviewStatus: "PENDING" } });
    await prisma.enrollment.create({ data: { studentId: "s2", subjectId: mathOff.id, reviewStatus: "REJECTED" } });

    // Requests: duplicate pending refused; decision by non-admin refused.
    const req1 = await requestSectionEnrollment(prisma, "s1", mabini.id);
    assert.equal(req1.kind, "requested");
    await assert.rejects(archiveSection(prisma, "a1", mabini.id), /pending/);
    await prisma.user.update({ where: { id: "s2" }, data: { emailVerified: false } });
    await assert.rejects(requestSectionEnrollment(prisma, "s2", mabini.id), /student/);
    await prisma.user.update({ where: { id: "s2" }, data: { emailVerified: true } });
    await assert.rejects(requestSectionEnrollment(prisma, "s1", mabini.id), /pending/);
    await assert.rejects(requestSectionEnrollment(prisma, "t1", mabini.id), /student/);
    const s1RequestId = req1.kind === "requested" ? req1.requestId : "";
    await assert.rejects(
      decideSectionRequest(prisma, "s1", { ...req1, decision: "APPROVED" }),
      /Administrator/);

    // Approval: creates Math, flips legacy PENDING Science, audits atomically.
    const out1 = await decideSectionRequest(prisma, "a1", { ...req1, decision: "APPROVED" });
    assert.equal((await requestSectionEnrollment(prisma, "s1", mabini.id)).kind, "already-member");
    await assert.rejects(assertDeletable(prisma, "s1"), /membership history/);
    assert.equal(out1.created, 1);
    assert.equal(out1.flippedPending, 1);
    const s1Math = await prisma.enrollment.findUniqueOrThrow({
      where: { studentId_subjectId: { studentId: "s1", subjectId: mathOff.id } }
    });
    assert.equal(s1Math.reviewStatus, "APPROVED");
    assert.equal(s1Math.source, "SECTION_APPROVAL");
    assert.equal(s1Math.sectionRequestId, s1RequestId);
    const s1Sci = await prisma.enrollment.findUniqueOrThrow({
      where: { studentId_subjectId: { studentId: "s1", subjectId: sciOff.id } }
    });
    assert.equal(s1Sci.reviewStatus, "APPROVED");
    assert.equal(s1Sci.source, "SECTION_APPROVAL");
    assert.ok(await prisma.auditEvent.findFirst({ where: { action: "SECTION_ENROLLMENT_APPROVED", targetId: "s1" } }));

    // s2: REJECTED legacy row preserved + named in the outcome.
    const req2 = await requestSectionEnrollment(prisma, "s2", mabini.id);
    assert.equal(req2.kind, "requested");
    await decideSectionRequest(prisma, "a1", { ...req2, decision: "REJECTED" });
    const retry = await requestSectionEnrollment(prisma, "s2", mabini.id);
    assert.equal(retry.kind, "re-requested");
    await assert.rejects(decideSectionRequest(prisma, "a1", { ...req2, decision: "APPROVED" }), /changed/);
    await prisma.user.update({ where: { id: "s2" }, data: { banned: true } });
    await assert.rejects(decideSectionRequest(prisma, "a1", { ...retry, decision: "APPROVED" }), /active student/);
    await prisma.user.update({ where: { id: "s2" }, data: { banned: false } });
    const out2 = await decideSectionRequest(prisma, "a1", { ...retry, decision: "APPROVED" });
    assert.equal(out2.created, 1);
    assert.deepEqual(out2.skippedRejected.map(row => row.title), ["Mathematics 10 (t1)"]);
    assert.equal(
      (await prisma.enrollment.findUniqueOrThrow({
        where: { studentId_subjectId: { studentId: "s2", subjectId: mathOff.id } }
      })).reviewStatus,
      "REJECTED");

    // SEC-21 enroll-on-publish: a new draft offering for the section enrolls
    // current members at publish time, in the publish transaction.
    const engOff = await createOfferingForSection(prisma, "a1", {
      sectionId: mabini.id, subjectDefinitionId: engDef.id, teacherId: "t1"
    });
    assert.equal(engOff.published, false);
    await db.exec(`ALTER TABLE "Enrollment" ADD CONSTRAINT fail_sync CHECK ("studentId" <> 's2' OR "subjectId" <> '${engOff.id}')`);
    await assert.rejects(setSubjectPublished(prisma, "a1", { subjectId: engOff.id, published: true }), /fail_sync/);
    assert.equal(await prisma.enrollment.count({ where: { subjectId: engOff.id } }), 0);
    assert.equal((await prisma.subject.findUniqueOrThrow({ where: { id: engOff.id } })).published, false);
    await db.exec(`ALTER TABLE "Enrollment" DROP CONSTRAINT fail_sync`);
    const published = await setSubjectPublished(prisma, "a1", { subjectId: engOff.id, published: true });
    assert.equal(published.sync?.created, 2);
    assert.equal(
      (await prisma.enrollment.findUniqueOrThrow({
        where: { studentId_subjectId: { studentId: "s2", subjectId: engOff.id } }
      })).reviewStatus,
      "APPROVED");

    // Academic records in Mabini Math for s1 (must survive the transfer unmerged).
    const mathTerm = await prisma.subjectTerm.findFirstOrThrow({ where: { subjectId: mathOff.id, term: "PRELIM" } });
    const moduleRow = await prisma.module.create({
      data: { id: "mabini-math-m1", subjectId: mathOff.id, term: "PRELIM", title: "M1", position: 1 }
    });
    const lesson = await prisma.lesson.create({
      data: { id: "mabini-math-l1", title: "L1", position: 1, moduleId: moduleRow.id }
    });
    await prisma.lessonProgress.create({ data: { enrollmentId: s1Math.id, lessonId: lesson.id } });
    const assessment = await prisma.assessment.create({
      data: {
        id: "mabini-math-act", subjectTermId: mathTerm.id, scope: "MODULE", moduleId: moduleRow.id, type: "ACTIVITY",
        title: "Record check", maxScore: 100, position: 1
      }
    });
    await prisma.submission.create({
      data: {
        id: "s1-math-sub", assessmentId: assessment.id, studentId: "s1",
        status: "GRADED", score: 88, feedback: "Well done"
      }
    });
    await prisma.termGrade.create({
      data: {
        id: "s1-math-grade", subjectTermId: mathTerm.id, studentId: "s1",
        finalGrade: 88, weights: {}, finalizedAt: new Date()
      }
    });

    // Transfer s1 Mabini -> Rizal (template now holds Math only: one provisioned offering).
    const { section: rizal } = await createSection(prisma, "a1", {
      name: "Rizal", gradeLevelId: "grade_10", academicYear: "2026-2027"
    });
    const rizalOfferings = await offeringsOf(rizal.id);
    assert.equal(rizalOfferings.length, 1);
    const rizalMath = rizalOfferings[0];
    assert.equal(rizalMath.title, "Mathematics 10");
    await reassignSubjectTeacher(prisma, "a1", { subjectId: rizalMath.id, teacherId: "t2" });
    await setSubjectPublished(prisma, "a1", { subjectId: rizalMath.id, published: true });

    const req1b = await requestSectionEnrollment(prisma, "s1", rizal.id);
    const s1RizalRequestId = req1b.kind === "requested" ? req1b.requestId : "";
    assert.equal(req1b.kind, "requested");
    await removeOfferingFromSection(prisma, "a1", { sectionId: mabini.id, subjectId: sciOff.id });
    const outT = await decideSectionRequest(prisma, "a1", { ...req1b, decision: "APPROVED" });
    assert.equal((await prisma.enrollment.findUniqueOrThrow({ where: { id: s1Sci.id } })).reviewStatus, "REVOKED");
    await assert.rejects(reverseSectionEnrollment(prisma, "a1", { requestId: s1RequestId, reason: "Stale" }), /superseded/);
    assert.equal((await prisma.sectionEnrollmentRequest.findUniqueOrThrow({ where: { id: s1RequestId } })).reviewStatus, "APPROVED");
    assert.equal(outT.created, 1);
    assert.ok(outT.revokedSolelyPrevious >= 2);
    // Old offerings revoked, new granted; records preserved, never merged.
    assert.equal(
      (await prisma.enrollment.findUniqueOrThrow({
        where: { studentId_subjectId: { studentId: "s1", subjectId: mathOff.id } }
      })).reviewStatus,
      "REVOKED");
    assert.equal(
      (await prisma.enrollment.findUniqueOrThrow({
        where: { studentId_subjectId: { studentId: "s1", subjectId: rizalMath.id } }
      })).reviewStatus,
      "APPROVED");
    const surviving = await prisma.submission.findUniqueOrThrow({ where: { id: "s1-math-sub" } });
    assert.equal(Number(surviving.score), 88);
    assert.equal(surviving.feedback, "Well done");
    assert.equal(await prisma.lessonProgress.count({ where: { enrollmentId: s1Math.id } }), 1);
    assert.ok(await prisma.termGrade.findUnique({ where: { id: "s1-math-grade" } }));
    assert.equal(await prisma.enrollment.count({
      where: { studentId: "s1", subjectId: rizalMath.id, lessonProgress: { some: {} } }
    }), 0);
    assert.equal(await prisma.studentSectionMembership.count({
      where: { studentId: "s1", endedAt: null }
    }), 1);

    // Teacher isolation: t1 does not own Rizal Math (t2 does).
    const rizalTerm = await prisma.subjectTerm.findFirstOrThrow({ where: { subjectId: rizalMath.id, term: "PRELIM" } });
    await assert.rejects(
      withWritableTerm(rizalTerm.id, "t1", async tx => {
        await tx.subjectTerm.update({ where: { id: rizalTerm.id }, data: { activitiesWeight: 20 } });
      }),
      SubjectAccessError);

    // Unassign s2: section rows revoked, legacy REJECTED untouched.
    const membership = await prisma.studentSectionMembership.findFirstOrThrow({ where: { studentId: "s2", endedAt: null } });
    await assert.rejects(unassignSectionStudent(prisma, "a1", { studentId: "s2", membershipId: "stale" }), /Membership changed/);
    const outU = await unassignSectionStudent(prisma, "a1", { studentId: "s2", membershipId: membership.id, reason: "Moved schools" });
    assert.ok(outU.revokedSolelyPrevious >= 2);
    assert.equal(
      (await prisma.enrollment.findUniqueOrThrow({
        where: { studentId_subjectId: { studentId: "s2", subjectId: mathOff.id } }
      })).reviewStatus,
      "REJECTED");

    // Reversal of s1's current (Rizal) approval, with reason; repeat is refused.
    const outR = await reverseSectionEnrollment(prisma, "a1", { requestId: s1RizalRequestId, reason: "Wrong section" });
    assert.ok(outR.revokedSolelyPrevious >= 1);
    assert.equal(
      (await prisma.sectionEnrollmentRequest.findUniqueOrThrow({ where: { id: s1RizalRequestId } })).reviewStatus,
      "REVOKED");
    assert.equal(
      (await prisma.enrollment.findUniqueOrThrow({
        where: { studentId_subjectId: { studentId: "s1", subjectId: rizalMath.id } }
      })).reviewStatus,
      "REVOKED");
    await assert.rejects(
      reverseSectionEnrollment(prisma, "a1", { requestId: s1RizalRequestId, reason: "Again" }),
      /changed|superseded/);

    const rejoin = await requestSectionEnrollment(prisma, "s1", mabini.id);
    assert.equal(rejoin.kind, "requested");
    const revived = await decideSectionRequest(prisma, "a1", { ...rejoin, decision: "APPROVED" });
    assert.equal(revived.revivedRevoked, 2);
    assert.equal((await prisma.enrollment.findUniqueOrThrow({ where: { id: s1Math.id } })).sectionRequestId, rejoin.requestId);
    assert.equal(await prisma.lessonProgress.count({ where: { enrollmentId: s1Math.id } }), 1);
    await reverseSectionEnrollment(prisma, "a1", { requestId: rejoin.requestId, reason: "End rejoin check" });

    // Concurrent approvals of one request: exactly one wins, one membership.
    const legacy = await prisma.enrollment.create({ data: { studentId: "s3", subjectId: mathOff.id, reviewStatus: "APPROVED" } });
    const req3 = await requestSectionEnrollment(prisma, "s3", mabini.id);
    assert.equal(req3.kind, "requested");
    const settled = await Promise.allSettled([
      decideSectionRequest(prisma, "a1", { ...req3, decision: "APPROVED" }),
      decideSectionRequest(prisma, "a1", { ...req3, decision: "APPROVED" })
    ]);
    assert.equal(settled.filter(row => row.status === "fulfilled").length, 1);
    assert.equal(settled.filter(row => row.status === "rejected").length, 1);
    assert.equal(await prisma.studentSectionMembership.count({
      where: { studentId: "s3", endedAt: null }
    }), 1);
    const backfill = await assignOfferingToSection(prisma, "a1", { sectionId: mabini.id, subjectId: sciOff.id });
    assert.equal(backfill.created, 1);
    await assert.rejects(assignOfferingToSection(prisma, "a1", { sectionId: rizal.id, subjectId: sciOff.id }), /already belongs/);
    await setSubjectPublished(prisma, "a1", { subjectId: rizalMath.id, published: false });
    const transfer = await requestSectionEnrollment(prisma, "s3", rizal.id);
    assert.equal(transfer.kind, "requested");
    await Promise.all([
      decideSectionRequest(prisma, "a1", { ...transfer, decision: "APPROVED" }),
      setSubjectPublished(prisma, "a1", { subjectId: rizalMath.id, published: true })
    ]);
    assert.deepEqual(await prisma.enrollment.findMany({
      where: { studentId: "s3", reviewStatus: "APPROVED", source: "SECTION_APPROVAL" }, select: { subjectId: true }
    }), [{ subjectId: rizalMath.id }]);
    assert.deepEqual(await prisma.enrollment.findUnique({ where: { id: legacy.id } }), legacy);
  } finally {
    await prisma.$disconnect();
    await server.stop();
    await db.close();
  }
});

/**
 * Migration 16 (MIG-09 / SEC-24): additive Section number + adviser.
 * Populated pre-16 database is preserved byte-for-byte; number uniqueness
 * covers archived sections; positivity is enforced by CHECK; adviser FK
 * is SET NULL on user delete and refused for unknown users.
 */
test("migration 16 preserves populated data and enforces number/adviser constraints", async () => {
  const db = await PGlite.create();
  try {
    const target = "20261222120000_section_number_adviser";
    for (const entry of (await readdir("prisma/migrations", { withFileTypes: true }))
      .filter(row => row.isDirectory() && row.name < target).map(row => row.name).sort()) {
      await db.exec(await readFile(`prisma/migrations/${entry}/migration.sql`, "utf8"));
    }
    await db.exec(`
      INSERT INTO "User" (id,name,email,"updatedAt") VALUES
        ('admin16','Admin','admin16@example.org',now()),
        ('teacher16','Teacher','teacher16@example.org',now()),
        ('student16','Student','student16@example.org',now());
      INSERT INTO "SubjectDefinition" (id,title,"gradeLevelId","createdAt","updatedAt")
        VALUES ('def16','Mathematics 10','grade_10',now(),now());
      INSERT INTO "Subject" (id,title,"teacherId","subjectDefinitionId",published,"academicYear","updatedAt")
        VALUES ('subj16','Mathematics 10','teacher16','def16',true,'2026-2027',now());
      INSERT INTO "SubjectTerm" (id,"subjectId",term,"updatedAt")
        VALUES ('term16','subj16','PRELIM',now());
      INSERT INTO "Enrollment" (id,"studentId","subjectId","reviewStatus")
        VALUES ('enroll16','student16','subj16','APPROVED');
      INSERT INTO "Section" (id,name,"gradeLevelId","academicYear","createdById","updatedAt")
        VALUES ('sec-active','Mabini','grade_10','2026-2027','admin16',now()),
               ('sec-archived','Rizal','grade_10','2026-2027','admin16',now());
      UPDATE "Section" SET "archivedAt" = now() WHERE id = 'sec-archived';
      INSERT INTO "AuditEvent" (id,"actorId",actor,action,"targetId","createdAt")
        VALUES ('audit16','admin16','admin16@example.org','SECTION_CREATED','sec-active',now());
    `);
    type SnapshotRow = { users: number; subjects: number; terms: number; enrollments: number; audits: number;
      sections_digest: string; subjects_digest: string; enrollments_digest: string };
    const snapshot = async () => (await db.query(`
      SELECT (SELECT count(*)::int FROM "User") AS users,
        (SELECT count(*)::int FROM "Subject") AS subjects,
        (SELECT count(*)::int FROM "SubjectTerm") AS terms,
        (SELECT count(*)::int FROM "Enrollment") AS enrollments,
        (SELECT count(*)::int FROM "AuditEvent") AS audits,
        (SELECT md5(string_agg(row_to_json(s)::text, ',' ORDER BY s.id)) FROM "Section" s) AS sections_digest,
        (SELECT md5(string_agg(row_to_json(s)::text, ',' ORDER BY s.id)) FROM "Subject" s) AS subjects_digest,
        (SELECT md5(string_agg(row_to_json(e)::text, ',' ORDER BY e.id)) FROM "Enrollment" e) AS enrollments_digest`)).rows as SnapshotRow[];
    const before = await snapshot();
    const migration = await readFile(`prisma/migrations/${target}/migration.sql`, "utf8");
    // Transactional rehearsal: inside BEGIN the new columns exist; after
    // ROLLBACK they are gone and the snapshot is untouched.
    await db.exec(`BEGIN;\n${migration}\nROLLBACK;`);
    assert.deepEqual(await snapshot(), before);
    await db.exec(migration);
    const after = await snapshot();
    assert.deepEqual(
      { users: after[0].users, subjects: after[0].subjects, terms: after[0].terms,
        enrollments: after[0].enrollments, audits: after[0].audits,
        subjects_digest: after[0].subjects_digest, enrollments_digest: after[0].enrollments_digest },
      { users: before[0].users, subjects: before[0].subjects, terms: before[0].terms,
        enrollments: before[0].enrollments, audits: before[0].audits,
        subjects_digest: before[0].subjects_digest, enrollments_digest: before[0].enrollments_digest });
    assert.deepEqual((await db.query(
      `SELECT id, number, "adviserId" FROM "Section" ORDER BY id`)).rows, [
      { id: "sec-active", number: null, adviserId: null },
      { id: "sec-archived", number: null, adviserId: null }]);

    const insertSection = (id: string, number: number | null, extra = "NULL") => db.query(
      `INSERT INTO "Section" (id,name,number,"gradeLevelId","academicYear","archivedAt","updatedAt") VALUES
        ('${id}','${id}',${number === null ? "NULL" : number},'grade_10','2026-2027',${extra},now())`);
    await insertSection("sec-1", 1);
    await assert.rejects(insertSection("sec-1-dup", 1), /Section_active_number_key/);
    await db.query(`UPDATE "Section" SET "archivedAt" = now() WHERE id = 'sec-1'`);
    await assert.rejects(insertSection("sec-1-after-archive", 1), /Section_active_number_key/);
    await assert.rejects(insertSection("sec-zero", 0), /Section_number_positive/);
    await assert.rejects(insertSection("sec-neg", -3), /Section_number_positive/);
    await insertSection("sec-null-1", null);
    await insertSection("sec-null-2", null);
    // Same number in another year or grade is a distinct scope.
    await db.query(`INSERT INTO "Section" (id,name,number,"gradeLevelId","academicYear","updatedAt")
      VALUES ('sec-1-other-year','sec-1-other-year',1,'grade_10','2027-2028',now()),
              ('sec-1-other-grade','sec-1-other-grade',1,'grade_9','2026-2027',now())`);

    await db.query(`UPDATE "Section" SET "adviserId" = 'teacher16' WHERE id = 'sec-active'`);
    await assert.rejects(db.query(
      `UPDATE "Section" SET "adviserId" = 'no-such-user' WHERE id = 'sec-active'`), /Section_adviserId_fkey/);
    // The teacher also owns subj16 (teacherId RESTRICT): direct delete is
    // refused while an offering references them; once unassigned at SQL
    // level, the section FK proves SET NULL and the section survives.
    await assert.rejects(db.query(`DELETE FROM "User" WHERE id = 'teacher16'`), /Subject_teacherId_fkey/);
    await db.query(`UPDATE "Subject" SET "teacherId" = NULL WHERE id = 'subj16'`);
    await db.query(`DELETE FROM "User" WHERE id = 'teacher16'`);
    assert.deepEqual((await db.query(
      `SELECT "adviserId" FROM "Section" WHERE id = 'sec-active'`)).rows, [{ adviserId: null }]);
    assert.equal(((await db.query(
      `SELECT count(*)::int AS c FROM "Section" WHERE id = 'sec-active'`)).rows as Array<{ c: number }>)[0].c, 1);
  } finally {
    await db.close();
  }
});
