import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { TestContext } from "node:test";
import { prisma } from "@/server/db/prisma";
import type { AssessmentType, Term } from "@/generated/prisma/client";
import { changeCurriculum, curriculumProgress, kinds, positions } from "@/lib/lms/curriculum";
import { confirmSubmission, saveSubmissionDraft, startExam } from "@/lib/lms/submission-write";
import { getStudentAssessmentPage, getStudentSubjectPage } from "@/lib/lms/student-queries";
import { finalizeTerm, updateAssessment } from "@/app/(protected)/teacher/subjects/[subjectId]/terms/[term]/actions";
import type { ActionResult } from "@/lib/lms/action-result";

const lessonKinds = ["LEARNING_MATERIAL", "ANALYSIS_APPLICATION", "GENERALIZATION"];
const assessmentTypes: Record<string, AssessmentType> = { TERM_ACTIVITY: "ACTIVITY", EVALUATION: "QUIZ", ASSIGNMENT: "ASSIGNMENT" };

async function fixture(term: Term = "PRELIM") {
  const subjectId = randomUUID();
  const termId = `${subjectId}-${term}`;
  const definitionId = `def-${subjectId}`;
  await prisma.subjectDefinition.create({
    data: { id: definitionId, title: "Math", gradeLevel: { connect: { code: "GRADE_10" } } }
  });
  await prisma.subject.create({ data: { id: subjectId, title: "Math", teacherId: "teacher", subjectDefinitionId: definitionId } });
  const enrollment = await prisma.enrollment.create({ data: { subjectId, studentId: "alice", reviewStatus: "APPROVED" } });
  await prisma.enrollment.create({ data: { subjectId, studentId: "applicant", reviewStatus: "PENDING" } });
  await prisma.subjectTerm.create({ data: { id: termId, subjectId, term, examWeight: 100,
    assignmentsWeight: 0, quizzesWeight: 0, activitiesWeight: 0 } });
  const exam = await prisma.assessment.create({ data: { title: "Exam", subjectTermId: termId, scope: "TERM",
    type: "EXAM", position: 1, instructions: "Protected exam body", maxScore: 100 } });
  const change = (revision: number, op: Parameters<typeof changeCurriculum>[3]) => changeCurriculum(termId, "teacher", revision, op);
  await change(0, { action: "designate" });
  const input = { assessmentId: exam.id, studentId: "alice", subjectTermId: termId, content: "answer", linkUrl: null };
  const modules = positions.map(position => ({ id: `${termId}-${position}`, term, subjectId, position, title: `Module ${position}` }));
  await prisma.module.createMany({ data: modules });
  const slots = modules.flatMap(m => kinds.map(kind => {
    const lesson = lessonKinds.includes(kind);
    const target = `${m.id}-${kind}`;
    return { moduleId: m.id, kind, assessmentId: lesson ? null : target, lessonId: lesson ? target : null,
      assessmentType: lesson ? null : assessmentTypes[kind], required: kind !== "ASSIGNMENT", published: kind !== "EVALUATION" };
  }));
  await prisma.lesson.createMany({ data: slots.flatMap(s => s.lessonId ? [{
    id: s.lessonId, moduleId: s.moduleId, title: s.kind, position: kinds.indexOf(s.kind) + 1
  }] : []) });
  await prisma.assessment.createMany({ data: slots.flatMap(s => s.assessmentId && s.assessmentType ? [{
    id: s.assessmentId, moduleId: s.moduleId, subjectTermId: termId, title: s.kind, position: kinds.indexOf(s.kind) + 1,
    maxScore: 100, scope: "MODULE" as const, type: s.assessmentType
  }] : []) });
  async function fill() {
    await prisma.curriculumSlot.createMany({ data: slots });
    await prisma.lessonProgress.createMany({ data: slots.flatMap(s => s.lessonId ? [{ enrollmentId: enrollment.id, lessonId: s.lessonId }] : []) });
    await prisma.submission.createMany({ data: slots.flatMap(s => s.assessmentId && s.kind === "TERM_ACTIVITY" ? [{
      assessmentId: s.assessmentId, studentId: "alice", status: "GRADED" as const, score: 0
    }] : []) });
  }
  return { termId, subjectId, exam, enrollment, change, input, modules, slots, fill };
}

type Op = () => Promise<ActionResult>;
export async function testWorkflow(t: TestContext, race: (table: "SubjectTerm", id: string, first: Op, second: Op) => Promise<ActionResult[]>) {
  await t.test("migration preserves legacy outliers and snapshots without inference", async () => {
    assert.equal((await prisma.subject.findUniqueOrThrow({ where: { id: "historic" } })).juniorHighWorkflow, false);
    assert.equal((await prisma.module.findUniqueOrThrow({ where: { id: "outlier" } })).position, 19);
    assert.equal(Number((await prisma.termGrade.findUniqueOrThrow({ where: { id: "snapshot" } })).finalGrade), 83);
    assert.equal(await prisma.curriculumSlot.count({ where: { moduleId: "outlier" } }), 0);
    // The position trigger only reacts to a position change, so a legacy
    // outlier can still be renamed without being renumbered.
    await prisma.module.update({ where: { id: "outlier" }, data: { title: "Legacy renamed" } });
    assert.equal((await prisma.module.findUniqueOrThrow({ where: { id: "outlier" } })).position, 19);
  });
  for (const term of ["PRELIM", "MIDTERM", "FINALS"] as const) {
    await t.test(`${term}: explicit readiness, protected reads and authoritative completion`, async () => {
      const f = await fixture(term);
      const page = () => getStudentAssessmentPage("alice", f.exam.id);
      await assert.rejects(f.change(0, { action: "confirm" }), /all six slots/);
      await f.fill();
      const summary = await curriculumProgress(prisma, f.termId, f.enrollment);
      assert.deepEqual(summary.modules.map(m => m.position), positions);
      assert.equal(summary.required, 72);
      assert.equal(summary.completed, 72);
      assert.equal((await page())?.assessment.instructions, null);
      await assert.rejects(startExam(f.input), /not confirmed/);
      const work = { assessmentId_studentId: { assessmentId: f.slots[0].assessmentId!, studentId: "alice" } };
      await prisma.submission.update({ where: work, data: { status: "IN_PROGRESS", score: null } });
      await f.change(0, { action: "confirm" });
      await assert.rejects(saveSubmissionDraft(f.input), /71\/72/);
      await assert.rejects(confirmSubmission(f.input), /71\/72/);
      await prisma.submission.update({ where: work, data: { status: "SUBMITTED" } });
      const subject = await getStudentSubjectPage("alice", f.subjectId, term);
      assert.equal(subject?.termExam?.instructions, null);
      assert.equal(subject?.curriculum?.completed, 72);
      assert.equal(await getStudentAssessmentPage("bob", f.exam.id), null);
      await assert.rejects(startExam({ ...f.input, studentId: "bob" }), /access/);
      assert.equal(await getStudentAssessmentPage("applicant", f.exam.id), null);
      await assert.rejects(startExam({ ...f.input, studentId: "applicant" }), /access/);
      assert.equal((await page())?.eligibility?.reason, null);
      assert.equal((await page())?.assessment.instructions, null);
      await startExam(f.input);
      assert.ok((await prisma.subjectTerm.findUniqueOrThrow({ where: { id: f.termId } })).examStartedAt);
      assert.equal((await page())?.assessment.instructions, "Protected exam body");
      await saveSubmissionDraft(f.input);
      await startExam(f.input);
      assert.equal((await page())?.assessment.submission?.content, "answer");
      // Deleting the draft must not reopen the shared settings.
      await prisma.submission.delete({ where: { assessmentId_studentId: { assessmentId: f.exam.id, studentId: "alice" } } });
      await assert.rejects(f.change(1, { action: "withdraw" }), /started/);
      await startExam(f.input);
      assert.equal(await confirmSubmission(f.input), "submitted");
      assert.match((await page())?.eligibility?.reason ?? "", /attempt/);
      assert.equal((await page())?.assessment.instructions, null);
      assert.equal(await confirmSubmission({ ...f.input, content: "replacement" }), "already-submitted");
    });
  }
  await t.test("slot constraints and stale readiness confirmation", async () => {
    const f = await fixture();
    await f.fill();
    const slot = f.slots[0];
    await assert.rejects(prisma.module.create({ data: { subjectId: f.subjectId, title: "invalid", position: 19 } }));
    await assert.rejects(prisma.module.create({ data: { subjectId: f.subjectId, title: "invalid", position: 0 } }));
    await assert.rejects(prisma.curriculumSlot.create({ data: slot }));
    await prisma.curriculumSlot.delete({ where: { moduleId_kind: { moduleId: slot.moduleId, kind: slot.kind } } });
    await assert.rejects(f.change(0, { action: "confirm" }), /all six/);
    const map = { action: "map", moduleId: slot.moduleId, kind: slot.kind, published: true, required: true,
      target: `assessment:${slot.assessmentId}` } as const;
    await assert.rejects(f.change(0, { ...map, target: `lesson:${f.slots[1].lessonId}` }), /compatible/);
    await assert.rejects(prisma.curriculumSlot.create({ data: { ...slot, moduleId: f.modules[1].id, kind: "TERM_ACTIVITY" } }));
    await assert.rejects(prisma.curriculumSlot.create({ data: { ...slot, assessmentType: "QUIZ" } }));
    await f.change(0, map);
    await assert.rejects(f.change(0, { action: "confirm" }), /changed/);
    await f.change(1, { action: "confirm" });
    await f.change(2, { ...map, required: false });
    await assert.rejects(startExam(f.input), /not confirmed/);
    await f.change(3, { action: "confirm" });
    await f.change(4, { ...map, published: false });
    await assert.rejects(confirmSubmission(f.input), /not confirmed/);
  });
  await t.test("exam gating, schedule bounds and mapping integrity", async () => {
    const f = await fixture();
    await f.fill();
    const quiz = f.slots.find(s => s.kind === "EVALUATION")!;
    await assert.rejects(startExam({ ...f.input, assessmentId: quiz.assessmentId! }), /not a Junior High examination/);
    await assert.rejects(changeCurriculum(f.termId, "alice", 0, { action: "confirm" }), /access/);
    const dueAt = new Date("2027-02-01T00:00:00Z");
    await prisma.assessment.update({ where: { id: f.exam.id }, data: { dueAt, acceptUntil: dueAt } });
    await assert.rejects(f.change(0, { action: "schedule", opensAt: new Date(+dueAt + 1) }), /no later than the due date/);
    await f.change(0, { action: "schedule", opensAt: new Date(+dueAt - 60000) });
    const edited = new FormData();
    for (const [key, value] of Object.entries({ subjectTermId: f.termId, assessmentId: f.exam.id,
      scope: "TERM", type: "EXAM", title: "Exam", maxScore: "100",
      dueAt: new Date(+dueAt - 120000).toISOString() })) edited.set(key, value);
    assert.deepEqual(await updateAssessment({ ok: true }, edited),
      { ok: false, error: "The due date cannot precede exam opening." });
    const [first, second] = [f.modules[0], f.modules[1]];
    const lesson = (moduleId: string, kind: string) => f.slots
      .find(s => s.moduleId === moduleId && s.kind === kind)!.lessonId!;
    const map = (moduleId: string, kind: "LEARNING_MATERIAL" | "ANALYSIS_APPLICATION" | "TERM_ACTIVITY", target: string) =>
      ({ action: "map", moduleId, kind, target, required: true, published: true }) as const;
    await assert.rejects(f.change(1, map(first.id, "LEARNING_MATERIAL",
      `lesson:${lesson(second.id, "LEARNING_MATERIAL")}`)), /compatible/);
    const otherTerm = await prisma.subjectTerm.create({ data: { subjectId: f.subjectId, term: "MIDTERM" } });
    const other = await prisma.assessment.create({ data: { subjectTermId: otherTerm.id, moduleId: first.id,
      scope: "MODULE", type: "ACTIVITY", title: "Other term", position: 99, maxScore: 10 } });
    await assert.rejects(f.change(1, map(first.id, "TERM_ACTIVITY", `assessment:${other.id}`)), /compatible/);
    await assert.rejects(f.change(1, map(first.id, "ANALYSIS_APPLICATION",
      `lesson:${lesson(first.id, "LEARNING_MATERIAL")}`)), (error: unknown) =>
      (error as { code?: string }).code === "P2002");
    await assert.rejects(prisma.module.update({ where: { id: first.id }, data: { position: 19 } }));
  });
  await t.test("concurrent first starts preserve the first examStartedAt marker", async () => {
    const f = await fixture();
    await f.fill();
    await f.change(0, { action: "confirm" });
    await prisma.enrollment.create({ data: { subjectId: f.subjectId, studentId: "zero", reviewStatus: "APPROVED" } });
    const zero = await prisma.enrollment.findUniqueOrThrow({
      where: { studentId_subjectId: { subjectId: f.subjectId, studentId: "zero" } }
    });
    await prisma.lessonProgress.createMany({ data: f.slots.flatMap(s => s.lessonId
      ? [{ enrollmentId: zero.id, lessonId: s.lessonId }] : []) });
    await prisma.submission.createMany({ data: f.slots.flatMap(s => s.assessmentId && s.kind === "TERM_ACTIVITY"
      ? [{ assessmentId: s.assessmentId, studentId: "zero", status: "GRADED" as const, score: 0 }] : []) });
    const first = new Date("2027-03-01T00:00:00Z");
    const second = new Date(+first + 5000);
    const third = new Date(+first + 10000);
    await Promise.all([
      startExam({ ...f.input, studentId: "alice" }, first),
      startExam({ ...f.input, studentId: "zero" }, second)
    ]);
    const marker = (await prisma.subjectTerm.findUniqueOrThrow({ where: { id: f.termId } })).examStartedAt;
    assert.ok(marker && [first.getTime(), second.getTime()].includes(marker.getTime()));
    assert.equal(await prisma.submission.count({ where: { assessmentId: f.exam.id } }), 2);
    await startExam({ ...f.input, studentId: "alice" }, third);
    assert.equal((await prisma.subjectTerm.findUniqueOrThrow({ where: { id: f.termId } })).examStartedAt?.getTime(), marker.getTime());
  });
  await t.test("failed draft creation rolls back the start marker", async () => {
    const f = await fixture();
    await f.fill();
    await f.change(0, { action: "confirm" });
    await prisma.$executeRawUnsafe(`CREATE FUNCTION fail_start() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW."assessmentId" = '${f.exam.id}' THEN RAISE check_violation USING MESSAGE = 'blocked start'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER fail_start BEFORE INSERT ON "Submission" FOR EACH ROW EXECUTE FUNCTION fail_start()`);
    try {
      await assert.rejects(startExam(f.input));
      assert.equal((await prisma.subjectTerm.findUniqueOrThrow({ where: { id: f.termId } })).examStartedAt, null);
      assert.equal(await prisma.submission.count({ where: { assessmentId: f.exam.id } }), 0);
    } finally {
      await prisma.$executeRawUnsafe('DROP TRIGGER IF EXISTS fail_start ON "Submission"; DROP FUNCTION IF EXISTS fail_start()');
    }
  });
  await t.test("omitted instructions survive and stale exam forms are refused", async () => {
    const f = await fixture();
    await f.fill();
    await f.change(0, { action: "confirm" });
    const form = (fields: Record<string, string>) => {
      const data = new FormData();
      for (const [key, value] of Object.entries(fields)) data.set(key, value);
      return data;
    };
    const base = { subjectTermId: f.termId, assessmentId: f.exam.id, scope: "TERM",
      type: "EXAM", title: "Exam", maxScore: "100", dueAt: new Date(Date.now() + 86_400_000).toISOString() };
    assert.deepEqual(await updateAssessment({ ok: true }, form(base)), { ok: true });
    const kept = await prisma.assessment.findUniqueOrThrow({ where: { id: f.exam.id } });
    assert.equal(kept.instructions, "Protected exam body");
    const stale = String(kept.updatedAt.getTime());
    assert.deepEqual(await updateAssessment({ ok: true }, form({ ...base, instructions: "Second body",
      expectedUpdatedAt: stale })), { ok: true });
    await new Promise(resolve => setTimeout(resolve, 5));
    assert.deepEqual(await updateAssessment({ ok: true }, form({ ...base, instructions: "First body",
      expectedUpdatedAt: stale })), { ok: false, error: "This assessment changed. Refresh before saving." });
    const current = await prisma.assessment.findUniqueOrThrow({ where: { id: f.exam.id } });
    assert.equal(current.instructions, "Second body");
    assert.deepEqual(await updateAssessment({ ok: true }, form({ ...base, instructions: "Third body",
      expectedUpdatedAt: String(current.updatedAt.getTime()) })), { ok: true });
    assert.equal((await prisma.assessment.findUniqueOrThrow({ where: { id: f.exam.id } })).instructions, "Third body");
  });
  await t.test("exam opening and cutoff instants are inclusive", async () => {
    const f = await fixture();
    await f.fill();
    const open = new Date("2027-01-01T00:00:00+08:00");
    const end = new Date(open.getTime() + 60000);
    await prisma.assessment.update({ where: { id: f.exam.id }, data: { dueAt: end, acceptUntil: end } });
    await f.change(0, { action: "schedule", opensAt: open });
    await f.change(1, { action: "confirm" });
    await assert.rejects(startExam(f.input, new Date(+open - 1)), /Philippine Standard Time/);
    await startExam(f.input, open);
    await assert.rejects(confirmSubmission(f.input, new Date(+end + 1)), /closed/);
    assert.equal(await confirmSubmission(f.input, end), "submitted");
    assert.equal(await confirmSubmission(f.input, new Date(+end + 1)), "already-submitted");
  });
  for (const operation of ["open", "draft", "submit", "finalize"]) {
    for (const changeFirst of [true, false]) {
      await t.test(`eligibility vs ${operation}: ${changeFirst ? "withdrawal" : operation} first`, async () => {
        const f = await fixture();
        await f.fill();
        await f.change(0, { action: "confirm" });
        const wrap = (fn: () => Promise<unknown>): Op => async () => {
          try { await fn(); return { ok: true }; }
          catch (e) { return { ok: false, error: String(e) }; }
        };
        const withdraw = wrap(() => f.change(1, { action: "withdraw" }));
        const data = new FormData();
        data.set("subjectTermId", f.termId);
        const op = operation === "finalize" ? () => finalizeTerm(null, data)
          : wrap(() => operation === "open" ? startExam(f.input)
            : operation === "draft" ? saveSubmissionDraft(f.input) : confirmSubmission(f.input));
        const [first, second] = await race("SubjectTerm", f.termId, changeFirst ? withdraw : op, changeFirst ? op : withdraw);
        assert.deepEqual(first, { ok: true });
        if (changeFirst && operation === "finalize") assert.deepEqual(second, { ok: true });
        else assert.ok(!second.ok && /not confirmed|started|finalized/.test(second.error), JSON.stringify(second));
        const row = await prisma.submission.findUnique({ where: { assessmentId_studentId: { assessmentId: f.exam.id, studentId: "alice" } } });
        if (changeFirst || operation === "finalize") assert.equal(row, null);
        else assert.equal(row?.status, operation === "submit" ? "SUBMITTED" : "IN_PROGRESS");
        if (operation === "finalize") {
          assert.equal(await prisma.termGrade.count({ where: { subjectTermId: f.termId } }), 1);
          await assert.rejects(startExam(f.input), /finalized/);
        }
      });
    }
  }
  await t.test("oversight: administrator and impersonated actors cannot write (Option C)", async () => {
    const f = await fixture();
    await assert.rejects(changeCurriculum(f.termId, "admin", 0, { action: "withdraw" }), /access/);
    await assert.rejects(changeCurriculum(f.termId, "teacher", 1, { action: "withdraw" }, true), /impersonating/);
    await assert.rejects(confirmSubmission({ ...f.input, impersonated: true }), /impersonating/);
    await assert.rejects(saveSubmissionDraft({ ...f.input, impersonated: true }), /impersonating/);
    assert.equal(await prisma.submission.findUnique({
      where: { assessmentId_studentId: { assessmentId: f.exam.id, studentId: "alice" } }
    }), null);
    assert.equal((await prisma.subjectTerm.findUniqueOrThrow({ where: { id: f.termId } })).curriculumReadyAt, null);
  });
}
