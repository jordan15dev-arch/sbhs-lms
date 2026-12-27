import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { reassignSubjectTeacher, setSubjectPublished } from "@/lib/lms/admin-domain";
import {
  createSection,
  createSubjectDefinition,
  decideSectionRequest,
  requestSectionEnrollment,
  setGradeTemplate
} from "@/lib/lms/section-domain";

/**
 * Teacher Students Phase 1 (TST-01…05): scoped query module on a disposable
 * PGlite database. Sections/memberships/transfers are created through the
 * real section domain; legacy rows and the JH curriculum are direct
 * fixtures. Verifies unique-student dedupe, section filtering (incl.
 * unassigned), any-status chips with REVOKED distinct, legacy preservation,
 * cross-teacher slicing/NOT_FOUND semantics, admin oversight scope, and
 * progress/eligibility/grade parity with the student-page primitives.
 */
test("teacher students: scoped list/detail, section filters, transfer, parity", async () => {
  const db = await PGlite.create();
  const server = new PGLiteSocketServer({ db, host: "127.0.0.1", port: 0, maxConnections: 10 });
  await server.start();
  // Own Node test process; never use the configured database.
  process.env.DATABASE_URL = `postgresql://postgres@${server.getServerConn()}/postgres`;
  const { prisma } = await import("@/server/db/prisma");
  const {
    UNASSIGNED_SECTION_FILTER,
    getTeacherStudentDetail,
    getTeacherStudents
  } = await import("@/lib/lms/teacher-students-queries");
  const { curriculumProgress, examEligibility } = await import("@/lib/lms/curriculum");
  const { computeProvisional } = await import("@/lib/lms/grades");
  const { getStudentSubjectPage } = await import("@/lib/lms/student-queries");
  try {
    const directory = "prisma/migrations";
    const migrations = (await readdir(directory, { withFileTypes: true }))
      .filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
    for (const migration of migrations) {
      await db.exec(await readFile(`${directory}/${migration}/migration.sql`, "utf8"));
    }

    const user = (
      id: string,
      role: string,
      name = id,
      teacherReview: "APPROVED" | null = null
    ) =>
      prisma.user.create({
        data: {
          id, name, email: `${id}@example.org`, emailVerified: true, role, teacherReview
        }
      });
    await user("a1", "admin", "Admin One");
    await user("t1", "teacher", "Teacher One", "APPROVED");
    await user("t2", "teacher", "Teacher Two", "APPROVED");
    await user("sA", "student", "Ada Dedupe");
    await user("sB", "student", "Ben Legacy");
    await user("sC", "student", "Cora Rejected");
    await user("sD", "student", "Dana Other");
    await user("sX", "student", "Xena Transfer");
    for (let i = 1; i <= 27; i += 1) {
      const pad = String(i).padStart(2, "0");
      await user(`p${pad}`, "student", `Page Student ${pad}`);
    }

    // Structure: Grade-10 template -> Mabini/Rizal sections with provisioned
    // offerings. t1 teaches Mabini Math+Science and Rizal Science; t2 teaches
    // Rizal Math. A standalone Grade-9 offering belongs to t1.
    const mathDef = await createSubjectDefinition(prisma, "a1", { title: "Mathematics 10", gradeLevelId: "grade_10" });
    const sciDef = await createSubjectDefinition(prisma, "a1", { title: "Science 10", gradeLevelId: "grade_10" });
    const math9Def = await createSubjectDefinition(prisma, "a1", { title: "Mathematics 9", gradeLevelId: "grade_9" });
    await setGradeTemplate(prisma, "a1", "grade_10", [mathDef.id, sciDef.id]);
    const { section: mabini } = await createSection(prisma, "a1", {
      name: "Mabini", gradeLevelId: "grade_10", academicYear: "2026-2027"
    });
    const { section: rizal } = await createSection(prisma, "a1", {
      name: "Rizal", gradeLevelId: "grade_10", academicYear: "2026-2027"
    });
    const offeringsOf = async (sectionId: string) =>
      (await prisma.sectionSubject.findMany({
        where: { sectionId, endedAt: null }, include: { subject: true }
      })).map(row => row.subject);
    const mathMab = (await offeringsOf(mabini.id)).find(s => s.title === "Mathematics 10")!;
    const sciMab = (await offeringsOf(mabini.id)).find(s => s.title === "Science 10")!;
    const mathRiz = (await offeringsOf(rizal.id)).find(s => s.title === "Mathematics 10")!;
    const sciRiz = (await offeringsOf(rizal.id)).find(s => s.title === "Science 10")!;
    for (const [subjectId, teacherId] of [
      [mathMab.id, "t1"], [sciMab.id, "t1"], [mathRiz.id, "t2"], [sciRiz.id, "t1"]
    ] as const) {
      await reassignSubjectTeacher(prisma, "a1", { subjectId, teacherId });
      await setSubjectPublished(prisma, "a1", { subjectId, published: true });
    }
    await prisma.subject.create({
      data: {
        id: "subG9", title: "Mathematics 9", teacherId: "t1",
        published: true, subjectDefinitionId: math9Def.id
      }
    });

    // Junior High curriculum on Mabini Math: 18 modules, each with a
    // published+required lesson slot and activity slot (36 required) plus
    // four unpublished slots; a TERM exam with no submission yet.
    await prisma.subject.update({ where: { id: mathMab.id }, data: { juniorHighWorkflow: true } });
    const prelim = await prisma.subjectTerm.findFirstOrThrow({
      where: { subjectId: mathMab.id, term: "PRELIM" }
    });
    const midterm = await prisma.subjectTerm.findFirstOrThrow({
      where: { subjectId: mathMab.id, term: "MIDTERM" }
    });
    for (let pos = 1; pos <= 18; pos += 1) {
      const mod = await prisma.module.create({
        data: { id: `mm${pos}`, title: `Module ${pos}`, position: pos, term: "PRELIM", subjectId: mathMab.id }
      });
      const lesson = await prisma.lesson.create({
        data: { id: `ml${pos}`, title: `Lesson ${pos}`, position: 1, moduleId: mod.id }
      });
      const act = await prisma.assessment.create({
        data: {
          id: `ma${pos}`, subjectTermId: prelim.id, moduleId: mod.id, scope: "MODULE",
          type: "ACTIVITY", title: `Activity ${pos}`, maxScore: 10, position: 1
        }
      });
      // DB check requires exactly one compatible target per slot: fill the
      // unpublished slots with their own lessons/assessments (published
      // required slots stay the first two; required total stays 36).
      const extraLessons = await Promise.all([2, 3].map(n =>
        prisma.lesson.create({
          data: { id: `ml${pos}-${n}`, title: `Lesson ${pos}.${n}`, position: n, moduleId: mod.id }
        })
      ));
      const extraAssessments = await Promise.all([
        ["QUIZ", "q"], ["ASSIGNMENT", "w"]
      ].map(([type, suffix]) =>
        prisma.assessment.create({
          data: {
            id: `ma${pos}-${suffix}`, subjectTermId: prelim.id, moduleId: mod.id,
            scope: "MODULE", type: type as never, title: `${type} ${pos}`, maxScore: 10, position: 2
          }
        })
      ));
      const slots: Array<[string, boolean, string | null, string | null, string | null]> = [
        ["TERM_ACTIVITY", true, null, act.id, "ACTIVITY"],
        ["LEARNING_MATERIAL", true, lesson.id, null, null],
        ["ANALYSIS_APPLICATION", false, extraLessons[0].id, null, null],
        ["GENERALIZATION", false, extraLessons[1].id, null, null],
        ["EVALUATION", false, null, extraAssessments[0].id, "QUIZ"],
        ["ASSIGNMENT", false, null, extraAssessments[1].id, "ASSIGNMENT"]
      ];
      for (const [kind, published, lessonId, assessmentId, assessmentType] of slots) {
        await prisma.curriculumSlot.create({
          data: {
            moduleId: mod.id, kind: kind as never, published,
            required: true, lessonId, assessmentId,
            assessmentType: assessmentType as never
          }
        });
      }
    }
    await prisma.assessment.create({
      data: {
        id: "mathExam", subjectTermId: prelim.id, scope: "TERM", type: "EXAM",
        title: "Prelim Exam", maxScore: 100, position: 99
      }
    });
    const simpleAssessment = async (subjectId: string, prefix: string) => {
      const term = await prisma.subjectTerm.findFirstOrThrow({ where: { subjectId, term: "PRELIM" } });
      const mod = await prisma.module.create({
        data: { id: `${prefix}-mod`, title: "M1", position: 1, term: "PRELIM", subjectId }
      });
      return prisma.assessment.create({
        data: {
          id: `${prefix}-act`, subjectTermId: term.id, moduleId: mod.id, scope: "MODULE",
          type: "ACTIVITY", title: `${prefix} activity`, maxScore: 10, position: 1
        }
      });
    };
    const sciAct = await simpleAssessment(sciMab.id, "sci");
    const rizAct = await simpleAssessment(mathRiz.id, "riz");

    // Section approvals through the domain (real memberships/enrollments).
    const approve = async (studentId: string, sectionId: string) => {
      const req = await requestSectionEnrollment(prisma, studentId, sectionId);
      assert.equal(req.kind, "requested");
      await decideSectionRequest(prisma, "a1", { ...req, decision: "APPROVED" });
    };
    await approve("sA", mabini.id);
    await approve("sX", mabini.id);
    // Xena's pre-transfer graded work stays attached to the old offering.
    await prisma.submission.create({
      data: {
        id: "sx-old", assessmentId: "ma1", studentId: "sX", content: "old work",
        status: "GRADED", score: 6, submittedAt: new Date("2026-08-01T00:00:00Z")
      }
    });
    await approve("sX", rizal.id); // transfer: Mabini rows -> REVOKED

    // Ada's progress/submissions in Mabini Math (lessons 1-3 read; activities
    // 1 graded 8, 2 submitted, 3 graded 7) and a submitted Science activity.
    const sAEnroll = (subjectId: string) =>
      prisma.enrollment.findUniqueOrThrow({
        where: { studentId_subjectId: { studentId: "sA", subjectId } }
      });
    const sAMath = await sAEnroll(mathMab.id);
    for (const pos of [1, 2, 3]) {
      await prisma.lessonProgress.create({
        data: { enrollmentId: sAMath.id, lessonId: `ml${pos}` }
      });
    }
    const sub = (id: string, assessmentId: string, studentId: string, data: object) =>
      prisma.submission.create({ data: { id, assessmentId, studentId, ...data } });
    await sub("sa-ma1", "ma1", "sA", {
      status: "GRADED", score: 8, feedback: "Good", content: "a1",
      submittedAt: new Date("2026-09-01T00:00:00Z"), gradedAt: new Date("2026-09-02T00:00:00Z")
    });
    await sub("sa-ma2", "ma2", "sA", {
      status: "SUBMITTED", content: "a2", submittedAt: new Date("2026-09-02T00:00:00Z")
    });
    await sub("sa-ma3", "ma3", "sA", {
      status: "GRADED", score: 7, content: "a3",
      submittedAt: new Date("2026-09-03T00:00:00Z"), gradedAt: new Date("2026-09-04T00:00:00Z")
    });
    await sub("sa-sci", sciAct.id, "sA", {
      status: "SUBMITTED", content: "sci", submittedAt: new Date("2026-09-05T00:00:00Z")
    });
    await sub("sx-riz", rizAct.id, "sX", {
      status: "SUBMITTED", content: "riz", submittedAt: new Date("2026-09-06T00:00:00Z")
    });

    // Finalized Midterm snapshot for Ada in Mabini Math.
    await prisma.subjectTerm.update({
      where: { id: midterm.id }, data: { finalizedAt: new Date("2026-10-01T00:00:00Z") }
    });
    await prisma.termGrade.create({
      data: {
        id: "tg-mid-sa", subjectTermId: midterm.id, studentId: "sA",
        activitiesPct: 90, quizzesPct: 80, assignmentsPct: 85, examPct: 88,
        finalGrade: 87,
        weights: { activities: 20, quizzes: 20, assignments: 30, exam: 30 },
        finalizedAt: new Date("2026-10-01T00:00:00Z"), finalizedById: "t1"
      }
    });

    // Legacy individual enrollments (no section, provenance preserved).
    const legacy = (studentId: string, subjectId: string, reviewStatus: never, enrolledAt: Date) =>
      prisma.enrollment.create({
        data: { studentId, subjectId, reviewStatus, enrolledAt, source: "LEGACY_INDIVIDUAL" }
      });
    await legacy("sB", mathMab.id, "APPROVED" as never, new Date("2026-01-05T00:00:00Z"));
    await legacy("sB", sciMab.id, "PENDING" as never, new Date("2026-01-06T00:00:00Z"));
    await legacy("sB", "subG9", "APPROVED" as never, new Date("2026-01-07T00:00:00Z"));
    await legacy("sC", sciMab.id, "REJECTED" as never, new Date("2026-02-01T00:00:00Z"));
    await legacy("sD", mathRiz.id, "APPROVED" as never, new Date("2026-02-02T00:00:00Z"));
    for (let i = 1; i <= 27; i += 1) {
      const pad = String(i).padStart(2, "0");
      await legacy(`p${pad}`, mathMab.id, "APPROVED" as never, new Date(Date.UTC(2026, 2, 1, 0, i)));
    }

    const ids = (rows: Array<{ student: { id: string } }>) => rows.map(r => r.student.id);

    // -- Dedupe + 25/page + clamp (t1: Ada, Ben, Cora, Xena + 27 page = 31)
    const page1 = await getTeacherStudents("t1", false);
    const page2 = await getTeacherStudents("t1", false, { page: 2 });
    const page99 = await getTeacherStudents("t1", false, { page: 99 });
    assert.equal(page1.total, 31);
    assert.equal(page1.pageCount, 2);
    assert.equal(page1.rows.length, 25);
    assert.equal(page2.rows.length, 6);
    assert.equal(page99.page, 2);
    assert.deepEqual(ids(page99.rows), ids(page2.rows));
    assert.equal(new Set(ids(page1.rows)).size, 25);
    const ada = page1.rows.find(r => r.student.id === "sA")!;
    assert.equal(ada.subjects.length, 2); // one row across both t1 subjects
    assert.deepEqual(ada.subjects.map(s => s.status), ["APPROVED", "APPROVED"]);
    assert.equal(ada.section?.name, "Mabini");
    assert.equal(ada.student.email, "sA@example.org");
    assert.equal(ada.awaitingGradingCount, 2); // ma2 (Math) + sci activity

    // -- Section filtering (prominent query support, incl. unassigned)
    const mabiniOnly = await getTeacherStudents("t1", false, { section: mabini.id });
    assert.deepEqual(ids(mabiniOnly.rows), ["sA"]);
    const rizalOnly = await getTeacherStudents("t1", false, { section: rizal.id });
    assert.deepEqual(ids(rizalOnly.rows), ["sX"]);
    assert.equal(rizalOnly.rows[0].section?.name, "Rizal");
    const unassigned = await getTeacherStudents("t1", false, { section: UNASSIGNED_SECTION_FILTER });
    assert.equal(unassigned.total, 29); // Ben, Cora, 27 page students
    assert.ok(!ids(unassigned.rows).includes("sA"));
    const unknownSection = await getTeacherStudents("t1", false, { section: "nope" });
    assert.equal(unknownSection.applied.section, undefined);
    assert.equal(unknownSection.total, 31);
    assert.deepEqual(page1.sections.map(s => s.name), ["Mabini", "Rizal"]);

    // -- Status distinction: pending / rejected / revoked / approved
    assert.deepEqual(ids((await getTeacherStudents("t1", false, { status: "PENDING" })).rows), ["sB"]);
    assert.deepEqual(ids((await getTeacherStudents("t1", false, { status: "REJECTED" })).rows), ["sC"]);
    const revoked = await getTeacherStudents("t1", false, { status: "REVOKED" });
    assert.deepEqual(ids(revoked.rows), ["sX"]);
    const approved = await getTeacherStudents("t1", false, { status: "APPROVED" });
    assert.equal(approved.total, 30); // Cora (rejected-only) excluded
    const benPending = (await getTeacherStudents("t1", false, { status: "PENDING" })).rows[0];
    assert.deepEqual(
      benPending.subjects.map(s => s.status).sort(),
      ["APPROVED", "APPROVED", "PENDING"] // chips keep full viewer slice
    );
    assert.equal(benPending.section, null);

    // -- Subject / grade filters (+ out-of-scope subject falls back to unset)
    const mathOnly = await getTeacherStudents("t1", false, { subjectId: mathMab.id });
    assert.equal(mathOnly.total, 30); // Cora has no Math enrollment
    const foreignSubject = await getTeacherStudents("t1", false, { subjectId: mathRiz.id });
    assert.equal(foreignSubject.applied.subjectId, undefined);
    assert.equal(foreignSubject.total, 31);
    assert.deepEqual(
      ids((await getTeacherStudents("t1", false, { gradeLevelId: "grade_9" })).rows),
      ["sB"]
    );

    // -- Search (literal % too) and sorts
    assert.deepEqual(ids((await getTeacherStudents("t1", false, { q: "ada" })).rows), ["sA"]);
    assert.deepEqual(ids((await getTeacherStudents("t1", false, { q: "P27@EXAMPLE" })).rows), ["p27"]);
    assert.equal((await getTeacherStudents("t1", false, { q: "%" })).total, 0);
    assert.equal((await getTeacherStudents("t1", false, { q: "_" })).total, 0);
    const bySection = await getTeacherStudents("t1", false, { sort: "section" });
    assert.deepEqual(ids(bySection.rows).slice(0, 2), ["sA", "sX"]); // unassigned last
    const recent = await getTeacherStudents("t1", false, { q: "Page Student", sort: "recent" });
    assert.equal(recent.rows[0].student.id, "p27");
    assert.equal(recent.rows[1].student.id, "p26");
    const byEmail = await getTeacherStudents("t1", false, { q: "Page Student", sort: "email" });
    assert.equal(byEmail.rows[0].student.id, "p01");

    // -- Cross-teacher isolation + admin oversight scope
    const t2List = await getTeacherStudents("t2", false);
    assert.deepEqual(new Set(ids(t2List.rows)), new Set(["sX", "sD"]));
    assert.deepEqual(t2List.sections.map(s => s.name), ["Rizal"]); // Mabini excluded
    assert.equal(await getTeacherStudentDetail("t1", false, "sD"), null);
    assert.equal(await getTeacherStudentDetail("t2", false, "sA"), null);
    const adminList = await getTeacherStudents("a1", true);
    assert.equal(adminList.total, 32);
    assert.deepEqual(ids((await getTeacherStudents("a1", true, { section: mabini.id })).rows), ["sA"]);
    const xenaAdmin = (await getTeacherStudents("a1", true, { q: "Xena" })).rows[0];
    assert.equal(xenaAdmin.awaitingGradingCount, 1); // submitted in t2's Rizal Math

    // -- Transfer: Xena's detail slices per teacher; history preserved in DB
    const xenaT1 = (await getTeacherStudentDetail("t1", false, "sX"))!;
    assert.equal(xenaT1.section?.name, "Rizal");
    assert.deepEqual(
      new Set(xenaT1.subjects.map(s => s.subjectId)),
      new Set([mathMab.id, sciMab.id, sciRiz.id]) // t2's Rizal Math excluded
    );
    const statusBySubject = new Map(xenaT1.subjects.map(s => [s.subjectId, s.enrollment.status]));
    assert.equal(statusBySubject.get(mathMab.id), "REVOKED");
    assert.equal(statusBySubject.get(sciMab.id), "REVOKED");
    assert.equal(statusBySubject.get(sciRiz.id), "APPROVED");
    assert.deepEqual(xenaT1.subjects.find(s => s.subjectId === mathMab.id)!.terms, []);
    assert.equal(
      await prisma.submission.count({ where: { studentId: "sX", assessmentId: "ma1" } }),
      1 // pre-transfer graded work untouched by revocation
    );
    const xenaT2 = (await getTeacherStudentDetail("t2", false, "sX"))!;
    assert.deepEqual(xenaT2.subjects.map(s => s.subjectId), [mathRiz.id]);

    // -- Legacy detail: status-only subjects carry no fabricated progress
    const ben = (await getTeacherStudentDetail("t1", false, "sB"))!;
    assert.equal(ben.section, null);
    const benSci = ben.subjects.find(s => s.subjectId === sciMab.id)!;
    assert.equal(benSci.enrollment.status, "PENDING");
    assert.equal(benSci.enrollment.source, "LEGACY_INDIVIDUAL");
    assert.deepEqual(benSci.terms, []);
    assert.deepEqual(benSci.submissions, []);
    const benG9 = ben.subjects.find(s => s.subjectId === "subG9")!;
    assert.equal(benG9.gradeLevel.code, "GRADE_9");
    assert.equal(benG9.terms.length, 3);
    assert.ok(benG9.terms.every(t => t.curriculum === null && t.examEligibility === null));
    const adaDetail = (await getTeacherStudentDetail("t1", false, "sA"))!;
    assert.equal(
      adaDetail.subjects.find(s => s.subjectId === mathMab.id)!.enrollment.source,
      "SECTION_APPROVAL"
    );

    // -- Calculation parity: curriculum, eligibility, provisional vs student primitives
    const adaMath = adaDetail.subjects.find(s => s.subjectId === mathMab.id)!;
    const prelimView = adaMath.terms.find(t => t.term === "PRELIM")!;
    const directProgress = await curriculumProgress(prisma, prelim.id, {
      id: sAMath.id, studentId: "sA"
    });
    assert.equal(prelimView.curriculum?.completed, directProgress.completed);
    assert.equal(prelimView.curriculum?.required, directProgress.required);
    assert.equal(prelimView.curriculum?.configured, directProgress.configured);
    assert.equal(prelimView.curriculum?.completed, 6); // 3 lessons + 3 submitted/graded
    assert.equal(prelimView.curriculum?.required, 36); // 18 modules x 2 published+required
    assert.equal(prelimView.curriculum?.configured, true);
    assert.equal(prelimView.examEligibility?.statusLabel, "Exam not confirmed");

    await prisma.subjectTerm.update({
      where: { id: prelim.id }, data: { curriculumReadyAt: new Date() }
    });
    const adaMath2 = (await getTeacherStudentDetail("t1", false, "sA"))!
      .subjects.find(s => s.subjectId === mathMab.id)!;
    const prelimView2 = adaMath2.terms.find(t => t.term === "PRELIM")!;
    const directEligibility = await examEligibility(
      prisma,
      { subjectTermId: prelim.id, scope: "TERM", dueAt: null, acceptUntil: null },
      { id: sAMath.id, studentId: "sA" },
      false,
      new Date()
    );
    assert.equal(prelimView2.examEligibility?.statusLabel, directEligibility?.statusLabel);
    assert.equal(prelimView2.examEligibility?.reason, directEligibility?.reason);
    assert.equal(prelimView2.examEligibility?.statusLabel, "Not ready yet");
    assert.match(prelimView2.examEligibility?.reason ?? "", /\(6\/36 completed\)/);

    const gradedScores: Record<number, number> = { 1: 8, 3: 7 };
    const expectedInputs = [
      ...Array.from({ length: 18 }, (_, i) => ({
        type: "ACTIVITY" as const,
        maxScore: 10,
        score: gradedScores[i + 1] ?? null
      })),
      ...Array.from({ length: 18 }, () => ({ type: "QUIZ" as const, maxScore: 10, score: null })),
      ...Array.from({ length: 18 }, () => ({ type: "ASSIGNMENT" as const, maxScore: 10, score: null })),
      { type: "EXAM" as const, maxScore: 100, score: null }
    ];
    const expected = computeProvisional(expectedInputs, prelimView2.weights);
    assert.equal(prelimView2.provisional.grade, expected.grade);
    assert.equal(prelimView2.provisional.grade, 75);
    assert.equal(prelimView2.provisional.categories.activities.percent, 75);

    const midtermView = adaMath2.terms.find(t => t.term === "MIDTERM")!;
    assert.equal(midtermView.final?.finalGrade, 87);
    assert.equal(midtermView.final?.activitiesPct, 90);
    assert.equal(midtermView.provisional.grade, null);

    // Compare the two actual page queries, including unpublished slots,
    // eligibility reasons, the frozen snapshot and the unconfigured term.
    for (const term of adaMath2.terms) {
      const student = await getStudentSubjectPage("sA", mathMab.id, term.term);
      assert.ok(student);
      assert.equal(student.selectedTerm, term.term);
      assert.deepEqual(term.curriculum, student.curriculum);
      assert.deepEqual(term.examEligibility, student.examEligibility);
      assert.deepEqual(term.provisional, student.grade.provisional);
      assert.deepEqual(term.final, student.grade.final);
    }
    assert.equal(await getStudentSubjectPage("sX", mathMab.id), null);

    assert.deepEqual(
      adaMath2.submissions.map(s => s.assessmentId),
      ["ma3", "ma2", "ma1"] // submittedAt desc
    );
    assert.ok(adaMath2.submissions.every(s => s.term === "PRELIM" && s.maxScore === 10));
    assert.equal(adaMath2.submissions[2].feedback, "Good");
    assert.equal(adaMath2.submissions[2].displayStatus, "GRADED");

    // Non-JH subject: no curriculum/eligibility fabricated.
    const adaSci = adaDetail.subjects.find(s => s.subjectId === sciMab.id)!;
    assert.ok(adaSci.terms.every(t => t.curriculum === null && t.examEligibility === null));
    assert.equal(adaSci.submissions.length, 1);
  } finally {
    await prisma.$disconnect();
    await server.stop();
    await db.close();
  }
});
