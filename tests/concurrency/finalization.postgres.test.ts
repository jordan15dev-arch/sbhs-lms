import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import Module from "node:module";
import { test } from "node:test";
import { Client } from "pg";
import type { ActionResult } from "@/lib/lms/action-result";

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

// The test process supplies a signed-in identity and no Next router cache.
// All transaction-level authorization, actions and database queries are real.
function substitute(path: string, exports: object) {
  const id = require.resolve(path);
  const stub = new Module(id);
  stub.exports = exports;
  stub.loaded = true;
  require.cache[id] = stub;
}

test("PostgreSQL finalization", async t => {
  const url = new URL(process.env.FINALIZATION_TEST_POSTGRES_URL ?? "");
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname), "Use a local test server");
  const admin = new Client({ connectionString: url.href });
  await admin.connect();
  const database = `finalization_${randomUUID().replaceAll("-", "")}`;
  await admin.query(`CREATE DATABASE "${database}"`);
  url.pathname = `/${database}`;
  process.env.DATABASE_URL = url.href;
  const gate = new Client({ connectionString: url.href });
  t.after(async () => {
    await gate.end();
    await admin.query(`DROP DATABASE "${database}" WITH (FORCE)`);
    await admin.end();
  });
  await gate.connect();
  for (const entry of (await readdir("prisma/migrations", { withFileTypes: true }))
    .filter(entry => entry.isDirectory()).map(entry => entry.name).sort()) {
    if (entry === "20261208020000_grade10_workflow") {
      await gate.query(`
        INSERT INTO "User" (id,name,email,"updatedAt") VALUES ('historical','Original','historic@example.org',now());
        INSERT INTO "Subject" (id,title,"teacherId","updatedAt") VALUES ('historic','Grade 10 historic','historical',now());
        INSERT INTO "Module" (id,"subjectId",title,position) VALUES ('outlier','historic','Original',19);
        INSERT INTO "SubjectTerm" (id,"subjectId",term,"finalizedAt","updatedAt") VALUES ('past','historic','PRELIM',now(),now());
        INSERT INTO "TermGrade" (id,"studentId","subjectTermId","finalGrade",weights,"finalizedAt")
        VALUES ('snapshot','historical','past',83,'{}',now())`);
    }
    await gate.query(await readFile(`prisma/migrations/${entry}/migration.sql`, "utf8"));
  }
  substitute("@/lib/lms/access", {
    requireSubjectManager: async () => ({ ok: true, data: { session: { user: { id: "teacher" } } } }),
    requireSubjectTeacher: async () => ({ ok: true, data: { session: { user: { id: "teacher" } } } }),
    isImpersonatedSession: () => false
  });
  substitute("next/cache", { revalidatePath() {} });
  const { prisma } = await import("@/server/db/prisma");
  const terms = await import("@/app/(protected)/teacher/subjects/[subjectId]/terms/[term]/actions");
  const modules = await import("@/app/(protected)/teacher/modules/[moduleId]/actions");
  const lessons = await import("@/app/(protected)/teacher/lessons/[lessonId]/actions");
  const grading = await import("@/app/(protected)/teacher/assessments/[assessmentId]/actions");
  const { reviewAccess } = await import("@/lib/lms/access-review");
  const { changeUserRole, reassignSubjectTeacher } = await import("@/lib/lms/admin-domain");
  const { recordLessonRead } = await import("@/lib/lms/term-write");
  const { confirmSubmission, saveSubmissionDraft } = await import("@/lib/lms/submission-write");
  const students = ["alice", "bob", "zero", "missing", "applicant"];
  await prisma.user.createMany({ data: ["teacher", "teacher2", "admin", ...students].map(id => ({
    id, name: id, email: `${id}@example.org`, emailVerified: true,
    role: students.includes(id) ? "student" : id === "admin" ? "admin" : "teacher",
    teacherReview: id === "teacher" || id === "teacher2" ? "APPROVED" : null
  })) });
  async function fixture() {
    const definitionId = `def-${randomUUID()}`;
    await prisma.subjectDefinition.create({
      data: { id: definitionId, title: "Math", gradeLevel: { connect: { code: "GRADE_10" } } }
    });
    const { id: subjectId } = await prisma.subject.create({ data: { title: "Math", teacherId: "teacher", subjectDefinitionId: definitionId } });
    await prisma.enrollment.createMany({ data: students.map(studentId => ({
      studentId, subjectId, reviewStatus: studentId === "applicant" ? "PENDING" : "APPROVED"
    })) });
    const { id: term } = await prisma.subjectTerm.create({ data: {
      subjectId, term: "PRELIM", activitiesWeight: 0, assignmentsWeight: 0, examWeight: 100, quizzesWeight: 0
    } });
    const { id: mod } = await prisma.module.create({ data: { subjectId, title: "M", position: 1 } });
    const { id: lesson } = await prisma.lesson.create({ data: { moduleId: mod, title: "L", position: 1 } });
    const { id: exam } = await prisma.assessment.create({ data: {
      subjectTermId: term, scope: "TERM", type: "EXAM", title: "Exam", maxScore: 100, position: 1
    } });
    const { id: quiz } = await prisma.assessment.create({ data: {
      subjectTermId: term, moduleId: mod, scope: "MODULE", type: "QUIZ", title: "Quiz", maxScore: 100, position: 1
    } });
    for (const [studentId, score] of [["alice", 90], ["bob", 40], ["zero", 0]] as const) {
      await prisma.submission.create({ data: { studentId, assessmentId: exam, score, status: "GRADED" } });
    }
    await prisma.submission.create({ data: {
      assessmentId: quiz, studentId: "bob", score: 70, status: "GRADED"
    } });
    return { subjectId, term, mod, lesson, exam, quiz };
  }

  async function waitForWaiters(count: number) {
    const limit = Date.now() + 3500;
    do {
      const result = await admin.query(`SELECT count(*) FROM pg_stat_activity
        WHERE datname = $1 AND cardinality(pg_blocking_pids(pid)) > 0`, [database]);
      if (Number(result.rows[0].count) === count) return;
    } while (Date.now() < limit);
    assert.fail(`Expected ${count} blocked connections`);
  }

  type Op = () => Promise<ActionResult>;
  async function race(table: "SubjectTerm" | "Subject" | "User", id: string, first: Op, second: Op) {
    await gate.query("BEGIN");
    try {
      await gate.query(`SELECT id FROM "${table}" WHERE id=$1 FOR UPDATE`, [id]);
      const a = first();
      await waitForWaiters(1);
      const b = second();
      await waitForWaiters(2);
      await gate.query("COMMIT");
      return await Promise.all([a, b]);
    } finally {
      // Release the gate on fixture or assertion failure, too.
      if (gate.getTransactionStatus() === "T") await gate.query("ROLLBACK");
    }
  }

  const sections = await import("@/lib/lms/section-domain");
  async function pendingSection(subjectId: string) {
    const { section } = await sections.createSection(prisma, "admin", {
      name: randomUUID(), academicYear: "2026-2027", gradeLevelId: "grade_10"
    });
    await prisma.subject.update({ where: { id: subjectId }, data: { published: true } });
    await sections.assignOfferingToSection(prisma, "admin", { sectionId: section.id, subjectId });
    const request = await sections.requestSectionEnrollment(prisma, "applicant", section.id);
    assert.equal(request.kind, "requested");
    return request;
  }
  await t.test("competing section approvals create one active membership and one audit", async () => {
    const { subjectId } = await fixture();
    const request = await pendingSection(subjectId);
    const approve: Op = async () => {
      try {
        await sections.decideSectionRequest(prisma, "admin", { ...request, decision: "APPROVED" });
        return { ok: true };
      } catch (error) {
        assert.match(String(error), /request changed/);
        return { ok: false, error: "stale" };
      }
    };
    const results = await race("Subject", subjectId, approve, approve);
    assert.equal(results.filter(r => r.ok).length, 1);
    assert.equal(await prisma.studentSectionMembership.count({ where: { studentId: "applicant", endedAt: null } }), 1);
    assert.equal(await prisma.enrollment.count({ where: { sectionRequestId: request.requestId, reviewStatus: "APPROVED" } }), 1);
    assert.equal(await prisma.auditEvent.count({ where: { action: "SECTION_ENROLLMENT_APPROVED", targetId: "applicant" } }), 1);
  });
  for (const kind of ["grading", "submission", "draft", "create assessment", "edit assessment",
    "create module", "edit module", "create lesson", "edit lesson", "lesson progress",
    "weights", "approval", "section approval", "revocation", "finalization"]) {
    for (const finalizeFirst of [false, true]) {
      await t.test(`${kind}: ${finalizeFirst ? "finalization" : "other request"} commits first`, async () => {
        const { subjectId, term, mod, lesson, exam, quiz } = await fixture();
        const finalize = () => terms.finalizeTerm(null, form({ subjectTermId: term }));
        const input = { assessmentId: exam, subjectTermId: term, studentId: "missing", content: "answer", linkUrl: null };
        const assessment = form({ subjectTermId: term, scope: "MODULE", term: "PRELIM", moduleId: mod,
          assessmentId: quiz, title: "Changed", type: "QUIZ", maxScore: "100" });
        let op: Op;
        const alice = await prisma.submission.findUniqueOrThrow({
          where: { assessmentId_studentId: { assessmentId: exam, studentId: "alice" } }
        });
        const roster = kind === "approval" || kind === "section approval" || kind === "revocation";
        switch (kind) {
          case "grading":
            op = () => grading.gradeSubmission(null, form({ submissionId: alice.id, score: "75" }));
            break;
          case "submission":
          case "draft":
            op = async () => {
              try {
                if (kind === "submission") await confirmSubmission(input);
                else await saveSubmissionDraft(input);
                return { ok: true };
              } catch (error) { return { ok: false, error: String(error) }; }
            };
            break;
          case "create assessment": op = () => terms.createAssessment({ ok: true }, assessment); break;
          case "edit assessment": op = () => terms.updateAssessment({ ok: true }, assessment); break;
          case "create module": op = () => terms.createModule(null, form({ subjectId, term: "PRELIM", title: "Changed" })); break;
          case "edit module": op = () => modules.updateModule(null, form({ moduleId: mod, title: "Changed" })); break;
          case "create lesson": op = () => modules.createLesson(null, form({ moduleId: mod, title: "Changed" })); break;
          case "edit lesson": op = () => lessons.updateLesson(null, form({ lessonId: lesson, title: "Changed" })); break;
          case "lesson progress":
            op = async () => { await recordLessonRead("alice", lesson, subjectId); return { ok: true }; };
            break;
          case "weights": op = () => terms.updateWeights(null, form({ subjectTermId: term,
            activitiesWeight: "0", quizzesWeight: "50", assignmentsWeight: "0", examWeight: "50" })); break;
          case "section approval": {
            const request = await pendingSection(subjectId);
            op = async () => {
              await sections.decideSectionRequest(prisma, "admin", { ...request, decision: "APPROVED" });
              return { ok: true };
            };
            break;
          }
          case "approval":
          case "revocation": {
            const approval = kind === "approval";
            const row = await prisma.enrollment.findUniqueOrThrow({ where: {
              studentId_subjectId: { subjectId, studentId: approval ? "applicant" : "bob" }
            } });
            op = async () => {
              await reviewAccess(prisma, "admin", { kind: "enrollment", id: row.id,
                expected: approval ? "PENDING" : "APPROVED", decision: approval ? "APPROVED" : "REJECTED",
                reason: approval ? null : "Concurrency race fixture reversal" });
              return { ok: true };
            };
            break;
          }
          default: op = finalize;
        }
        const subjectGate = roster || kind === "lesson progress";
        const results = await race(subjectGate ? "Subject" : "SubjectTerm", subjectGate ? subjectId : term,
          finalizeFirst ? finalize : op, finalizeFirst ? op : finalize);
        const [final, mutation] = finalizeFirst ? results : results.reverse();
        if (kind === "finalization") {
          assert.equal(results.filter(r => r.ok).length, 1);
        } else {
          if (kind === "submission" && !finalizeFirst) {
            assert.ok(!final.ok && /awaiting grading/.test(final.error));
            assert.equal(await prisma.termGrade.count({ where: { subjectTermId: term } }), 0);
            assert.equal((await prisma.subjectTerm.findUniqueOrThrow({ where: { id: term } })).finalizedAt, null);
            assert.ok(mutation.ok);
            return;
          }
          assert.deepEqual(final, { ok: true });
          if (finalizeFirst && !roster && kind !== "lesson progress") {
            assert.ok(!mutation.ok && /finalized/.test(mutation.error), JSON.stringify(mutation));
          } else assert.deepEqual(mutation, { ok: true });
        }
        const expected: Record<string, number> = { alice: 90, bob: 40, zero: 0, missing: 0 };
        if (!finalizeFirst) {
          if (kind === "approval" || kind === "section approval") expected.applicant = 0;
          if (kind === "revocation") delete expected.bob;
          if (kind === "grading") expected.alice = 75;
          if (kind === "weights") { expected.alice = 45; expected.bob = 55; }
        }
        const snapshots = () => prisma.termGrade.findMany({ where: { subjectTermId: term }, orderBy: { studentId: "asc" } });
        const rows = await snapshots();
        assert.equal(rows.length, Object.keys(expected).length);
        assert.deepEqual(Object.fromEntries(rows.map(r => [r.studentId, Number(r.finalGrade)])), expected);
        const examWeight = kind === "weights" && !finalizeFirst ? 50 : 100;
        for (const snapshot of rows) {
          assert.deepEqual(snapshot.weights, { activities: 0, assignments: 0, quizzes: 100 - examWeight, exam: examWeight });
        }
        const changed = Number(!finalizeFirst);
        if (kind.endsWith("assessment")) assert.equal(await prisma.assessment.count({ where: { subjectTermId: term, title: "Changed" } }), changed);
        if (kind.endsWith("module")) assert.equal(await prisma.module.count({ where: { subjectId, title: "Changed" } }), changed);
        if (kind.endsWith("lesson")) assert.equal(await prisma.lesson.count({ where: { moduleId: mod, title: "Changed" } }), changed);
        if (kind === "lesson progress") assert.equal(await prisma.lessonProgress.count({ where: { lessonId: lesson } }), changed);
        if (kind === "draft") assert.equal(await prisma.submission.count({ where: { assessmentId: exam, status: "IN_PROGRESS" } }), changed);
        const original = await prisma.submission.findUniqueOrThrow({ where: { id: alice.id } });
        assert.equal(await confirmSubmission({ ...input, studentId: "alice" }), "already-submitted");
        assert.deepEqual(await prisma.submission.findUnique({ where: { id: alice.id } }), original);
        assert.deepEqual(await snapshots(), rows);
      });
    }
  }
  const { testWorkflow } = await import("./workflow.postgres-cases");
  await testWorkflow(t, race);
  await t.test("snapshot failure rolls back term claim and preserves existing history", async () => {
    const { term } = await fixture();
    const old = await prisma.termGrade.create({ data: { subjectTermId: term, studentId: "alice",
      weights: {}, finalGrade: 17, finalizedAt: new Date(0) } });
    const result = await terms.finalizeTerm(null, form({ subjectTermId: term }));
    assert.equal(result.ok, false);
    assert.deepEqual(await prisma.termGrade.findMany({ where: { subjectTermId: term } }), [old]);
    assert.equal((await prisma.subjectTerm.findUniqueOrThrow({ where: { id: term } })).finalizedAt, null);
  });
  for (const change of ["teacher approval", "teacher assignment"]) {
    await t.test(`${change} is rechecked after waiting for the term lock`, async () => {
      const { term, subjectId } = await fixture();
      await gate.query("BEGIN");
      await gate.query('SELECT id FROM "SubjectTerm" WHERE id=$1 FOR UPDATE', [term]);
      const pending = terms.finalizeTerm(null, form({ subjectTermId: term }));
      try {
        await waitForWaiters(1);
        if (change === "teacher approval") {
          await gate.query(`UPDATE "User" SET "teacherReview"='REJECTED' WHERE id='teacher'`);
        } else {
          await gate.query(`UPDATE "Subject" SET "teacherId"='admin' WHERE id=$1`, [subjectId]);
        }
        await gate.query("COMMIT");
        const result = await pending;
        assert.ok(!result.ok && /access/.test(result.error));
        assert.equal(await prisma.termGrade.count({ where: { subjectTermId: term } }), 0);
      } finally {
        if (gate.getTransactionStatus() === "T") await gate.query("ROLLBACK");
        await prisma.user.update({ where: { id: "teacher" }, data: { teacherReview: "APPROVED" } });
      }
    });
  }
  await t.test("reassignment racing grading commits in one consistent order (Option C locks)", async () => {
    const { subjectId, exam } = await fixture();
    const alice = await prisma.submission.findUniqueOrThrow({
      where: { assessmentId_studentId: { assessmentId: exam, studentId: "alice" } }
    });
    const grade = () => grading.gradeSubmission(null, form({ submissionId: alice.id, score: "75" }));
    const reassign = async (): Promise<ActionResult> => {
      try {
        await reassignSubjectTeacher(prisma, "admin", { subjectId, teacherId: "teacher2" });
        return { ok: true };
      } catch (error) { return { ok: false, error: String(error) }; }
    };
    const [graded, reassigned] = await race("Subject", subjectId, grade, reassign);
    assert.ok(reassigned.ok, JSON.stringify(reassigned));
    assert.equal((await prisma.subject.findUniqueOrThrow({ where: { id: subjectId } })).teacherId, "teacher2");
    const after = await prisma.submission.findUniqueOrThrow({ where: { id: alice.id } });
    if (graded.ok) {
      // Grading won the lock queue while "teacher" still owned the subject.
      assert.equal(Number(after.score), 75);
      assert.equal(after.gradedById, "teacher");
    } else {
      // Reassignment committed first; the former owner is denied on re-read.
      assert.equal(Number(after.score), 90);
      assert.notEqual(after.gradedById, "teacher");
    }
    // Either way the former owner can no longer write to the subject.
    const again = await grading.gradeSubmission(null, form({ submissionId: alice.id, score: "1" }));
    assert.equal(again.ok, false);
  });
  // Phase 1A requirement 3: a teacher ban and a permitted role transition
  // racing academic mutations, in both commit orders. The ban commits with
  // the same row lock the mutation's authorization re-read waits on; the
  // loser must observe the winner's committed state (READ COMMITTED re-read).
  async function banTeacher(): Promise<ActionResult> {
    const client = new Client({ connectionString: url.href });
    await client.connect();
    try {
      await client.query("BEGIN");
      await client.query(`SELECT id FROM "User" WHERE id = 'teacher' FOR UPDATE`);
      await client.query(`UPDATE "User" SET banned = true WHERE id = 'teacher'`);
      await client.query("COMMIT");
      return { ok: true };
    } finally {
      await client.end();
    }
  }
  for (const banFirst of [true, false]) {
    await t.test(`teacher ban vs grading: ${banFirst ? "ban" : "grading"} commits first`, async () => {
      try {
        const { exam } = await fixture();
        const alice = await prisma.submission.findUniqueOrThrow({
          where: { assessmentId_studentId: { assessmentId: exam, studentId: "alice" } },
        });
        const grade = () => grading.gradeSubmission(null, form({ submissionId: alice.id, score: "75" }));
        const [first, second] = banFirst
          ? await race("User", "teacher", banTeacher, grade)
          : await race("User", "teacher", grade, banTeacher);
        const gradeResult = banFirst ? second : first;
        const banResult = banFirst ? first : second;
        assert.deepEqual(banResult, { ok: true });
        assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: "teacher" } })).banned, true);
        const after = await prisma.submission.findUniqueOrThrow({ where: { id: alice.id } });
        if (gradeResult.ok) {
          // Grading held the authorization SHARE first; the ban landed after.
          assert.equal(Number(after.score), 75);
          assert.equal(after.gradedById, "teacher");
        } else {
          // The ban committed first; grading re-read the banned actor and stopped.
          assert.match(gradeResult.ok === false ? gradeResult.error : "", /access/);
          assert.equal(Number(after.score), 90);
          assert.notEqual(after.gradedById, "teacher");
        }
      } finally {
        await prisma.user.update({ where: { id: "teacher" }, data: { banned: false, teacherReview: "APPROVED" } });
      }
    });
  }
  for (const roleFirst of [true, false]) {
    await t.test(`permitted role transition vs submission: ${roleFirst ? "role change" : "submission"} commits first`, async () => {
      try {
        const { term, exam } = await fixture();
        const input = { assessmentId: exam, subjectTermId: term, studentId: "missing", content: "answer", linkUrl: null };
        const confirm = async (): Promise<ActionResult> => {
          try { await confirmSubmission(input); return { ok: true }; }
          catch (error) { return { ok: false, error: String(error) }; }
        };
        const transition = async (): Promise<ActionResult> => {
          try {
            await changeUserRole(prisma, "admin", { targetId: "missing", role: "teacher", expectedRole: "student" });
            return { ok: true };
          } catch (error) { return { ok: false, error: String(error) }; }
        };
        const [first, second] = roleFirst
          ? await race("User", "missing", transition, confirm)
          : await race("User", "missing", confirm, transition);
        const confirmResult = roleFirst ? second : first;
        const transitionResult = roleFirst ? first : second;
        assert.deepEqual(transitionResult, { ok: true });
        const user = await prisma.user.findUniqueOrThrow({ where: { id: "missing" } });
        assert.equal(user.role, "teacher");
        assert.equal(user.teacherReview, "APPROVED");
        const submission = await prisma.submission.findUnique({
          where: { assessmentId_studentId: { assessmentId: exam, studentId: "missing" } },
        });
        if (confirmResult.ok) {
          assert.equal(submission?.status, "SUBMITTED");
        } else {
          assert.match(confirmResult.ok === false ? confirmResult.error : "", /access/);
          assert.equal(submission, null);
        }
      } finally {
        await prisma.user.update({ where: { id: "missing" }, data: { role: "student", teacherReview: null } });
      }
    });
  }
  await t.test("serialization failure during snapshot insert retries the entire finalization", async () => {
    const { term } = await fixture();
    // PostgreSQL sequences survive rollback. The first insert really aborts
    // the transaction after the term claim; only a fresh transaction can win.
    await gate.query(`CREATE SEQUENCE fail_once;
      CREATE FUNCTION interrupt_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF nextval('fail_once') = 1 THEN RAISE serialization_failure; END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER interrupt BEFORE INSERT ON "TermGrade"
      FOR EACH ROW EXECUTE FUNCTION interrupt_snapshot()`);
    const result = await terms.finalizeTerm(null, form({ subjectTermId: term }));
    assert.deepEqual(result, { ok: true });
    assert.equal(await prisma.termGrade.count({ where: { subjectTermId: term } }), 4);
    assert.equal((await gate.query("SELECT last_value FROM fail_once")).rows[0].last_value, "5");
  });
  await prisma.$disconnect();
});
