import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

import { isSubmissionWindowClosed, validateAcceptUntil } from "@/lib/lms/deadline";
import { deriveDisplayStatus } from "@/lib/lms/assessment-status";
import { deadlineInputToUtc, formatDateTime, toDateTimeLocalValue } from "@/lib/lms/format";

/** Fixed instants; every comparison is server-side and UTC. */
const DUE = new Date("2026-01-10T08:00:00.000Z");
const HOUR = 60 * 60 * 1000;

test("Manila deadline entry round-trips UTC instants with millisecond precision", () => {
  const utc = "2026-01-10T16:30:12.345Z";
  const local = toDateTimeLocalValue(new Date(utc));
  assert.equal(local, "2026-01-11T00:30:12.345");
  assert.equal(deadlineInputToUtc(local), utc);
  assert.equal(toDateTimeLocalValue(null), "");
  assert.equal(deadlineInputToUtc(""), "");
});

test("Manila midnight rolls into the next year while the inclusive cutoff stays in UTC", () => {
  const dueAt = new Date(deadlineInputToUtc("2026-12-31T23:59:59.999"));
  const acceptUntil = new Date(deadlineInputToUtc("2027-01-01T00:00"));
  assert.equal(acceptUntil.toISOString(), "2026-12-31T16:00:00.000Z");
  assert.equal(acceptUntil.getTime() - dueAt.getTime(), 1);
  assert.match(formatDateTime(dueAt), /Dec 31, 2026.*11:59 PM Philippine Standard Time/i);
  assert.match(formatDateTime(acceptUntil), /Jan 1, 2027.*12:00 AM Philippine Standard Time/i);
  assert.equal(isSubmissionWindowClosed({ dueAt, acceptUntil }, acceptUntil), false);
  assert.equal(isSubmissionWindowClosed({ dueAt, acceptUntil }, new Date(+acceptUntil + 1)), true);
});

test("cutoff validation accepts a strict deadline or grace period", () => {
  assert.equal(
    validateAcceptUntil(null, DUE),
    "Set a due date before adding an accept-until cutoff."
  );
  assert.match(
    validateAcceptUntil(DUE, new Date(DUE.getTime() - 1)) ?? "",
    /cannot be earlier/
  );
  assert.equal(validateAcceptUntil(DUE, DUE), null);
  assert.equal(validateAcceptUntil(DUE, new Date(DUE.getTime() + HOUR)), null);
});

test("window closes strictly after the cutoff and never without one", () => {
  assert.equal(
    isSubmissionWindowClosed({ dueAt: DUE, acceptUntil: DUE }, DUE),
    false
  );
  assert.equal(
    isSubmissionWindowClosed(
      { dueAt: DUE, acceptUntil: DUE },
      new Date(DUE.getTime() + 1)
    ),
    true
  );
  assert.equal(
    isSubmissionWindowClosed(
      { dueAt: DUE, acceptUntil: null },
      new Date(DUE.getTime() + 365 * 24 * HOUR)
    ),
    false
  );
});

test("submission integrity across deadlines, retries, concurrency and finalization", async () => {
  const db = await PGlite.create();
  const server = new PGLiteSocketServer({
    db,
    host: "127.0.0.1",
    port: 0,
    maxConnections: 10
  });
  await server.start();
  // Separate test process: never touch the configured database.
  process.env.DATABASE_URL = `postgresql://postgres@${server.getServerConn()}/postgres`;

  const { prisma } = await import("@/server/db/prisma");
  const { confirmSubmission, saveSubmissionDraft } = await import(
    "@/lib/lms/submission-write"
  );

  try {
    const directory = "prisma/migrations";
    const migrations = (await readdir(directory, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();

    for (const migration of migrations) {
      await db.exec(
        await readFile(`${directory}/${migration}/migration.sql`, "utf8")
      );
    }

    await prisma.user.createMany({
      data: ["teacher", "student", "outsider", "pending"].map((id) => ({
        id,
        name: id,
        email: `${id}@example.org`,
        emailVerified: true,
        role: id === "teacher" ? "teacher" : "student",
        teacherReview: id === "teacher" ? "APPROVED" : null
      }))
    });

    await prisma.subjectDefinition.create({
      data: { id: "def-shared", title: "Math", gradeLevel: { connect: { code: "GRADE_10" } } }
    });
    await prisma.subject.create({
      data: { id: "math", title: "Math", teacherId: "teacher", published: true, subjectDefinitionId: "def-shared" }
    });

    await prisma.enrollment.createMany({
      data: [
        { studentId: "student", subjectId: "math", reviewStatus: "APPROVED" },
        { studentId: "pending", subjectId: "math", reviewStatus: "PENDING" }
      ]
    });

    const term = await prisma.subjectTerm.create({
      data: { subjectId: "math", term: "PRELIM" }
    });
    const finalizedTerm = await prisma.subjectTerm.create({
      data: {
        subjectId: "math",
        term: "MIDTERM",
        finalizedAt: DUE,
        finalizedById: "teacher"
      }
    });

    // Module-scoped assessments need their parent module for the DB check
    // constraint, so each term gets its own module.
    const prelimModule = await prisma.module.create({
      data: { subjectId: "math", term: "PRELIM", title: "Prelim", position: 1 }
    });
    const midtermModule = await prisma.module.create({
      data: { subjectId: "math", term: "MIDTERM", title: "Midterm", position: 1 }
    });

    let position = 0;
    const makeAssessment = (
      id: string,
      termId: string,
      dueAt: Date | null,
      acceptUntil: Date | null
    ) =>
      prisma.assessment.create({
        data: {
          id,
          subjectTermId: termId,
          moduleId: termId === finalizedTerm.id ? midtermModule.id : prelimModule.id,
          scope: "MODULE",
          type: "QUIZ",
          title: id,
          dueAt,
          acceptUntil,
          maxScore: 100,
          position: (position += 1)
        }
      });

    await makeAssessment("draft", term.id, DUE, null);
    await makeAssessment("strict", term.id, DUE, DUE);
    await makeAssessment("strict-late", term.id, DUE, DUE);
    await makeAssessment("grace", term.id, DUE, new Date(DUE.getTime() + HOUR));
    await makeAssessment("race", term.id, null, null);
    await makeAssessment("race2", term.id, null, null);
    await makeAssessment("finalized", finalizedTerm.id, DUE, null);

    const input = (
      assessmentId: string,
      studentId: string,
      content: string,
      termId: string = term.id
    ) => ({ assessmentId, studentId, content, linkUrl: null, subjectTermId: termId });

    // A draft is preserved until the one confirmation.
    await saveSubmissionDraft(input("draft", "student", "first draft"), DUE);
    let row = await prisma.submission.findUniqueOrThrow({
      where: {
        assessmentId_studentId: { assessmentId: "draft", studentId: "student" }
      }
    });
    assert.equal(row.status, "IN_PROGRESS");
    assert.equal(row.content, "first draft");
    assert.equal(row.submittedAt, null);

    // No cutoff: work after the due date is still accepted (existing policy).
    const lateAt = new Date(DUE.getTime() + 10 * 24 * HOUR);
    assert.equal(
      await confirmSubmission(input("draft", "student", "first draft"), lateAt),
      "submitted"
    );
    row = await prisma.submission.findUniqueOrThrow({
      where: {
        assessmentId_studentId: { assessmentId: "draft", studentId: "student" }
      }
    });
    assert.equal(row.status, "SUBMITTED");
    assert.equal(row.content, "first draft");
    assert.equal(row.submittedAt?.getTime(), lateAt.getTime());

    // A retry is idempotent: answers and the original timestamp are kept.
    assert.equal(
      await confirmSubmission(
        input("draft", "student", "rewritten after submitting"),
        new Date(lateAt.getTime() + HOUR)
      ),
      "already-submitted"
    );
    row = await prisma.submission.findUniqueOrThrow({
      where: {
        assessmentId_studentId: { assessmentId: "draft", studentId: "student" }
      }
    });
    assert.equal(row.content, "first draft");
    assert.equal(row.submittedAt?.getTime(), lateAt.getTime());

    // Drafts can never edit confirmed work.
    await assert.rejects(
      saveSubmissionDraft(input("draft", "student", "draft overwrite"), lateAt),
      /already been turned in/
    );

    // A graded submission stays graded with its score even on retry.
    await prisma.submission.update({
      where: {
        assessmentId_studentId: { assessmentId: "draft", studentId: "student" }
      },
      data: { status: "GRADED", score: 91, feedback: "Well done", gradedAt: lateAt }
    });
    assert.equal(
      await confirmSubmission(input("draft", "student", "changed answer"), lateAt),
      "already-submitted"
    );
    row = await prisma.submission.findUniqueOrThrow({
      where: {
        assessmentId_studentId: { assessmentId: "draft", studentId: "student" }
      }
    });
    assert.equal(row.status, "GRADED");
    assert.equal(Number(row.score), 91);
    assert.equal(row.content, "first draft");
    await assert.rejects(
      saveSubmissionDraft(input("draft", "student", "late draft"), lateAt),
      /already been turned in/
    );

    // Strict deadline: on the cutoff instant is open, one millisecond later is not.
    assert.equal(
      await confirmSubmission(input("strict", "student", "on time"), DUE),
      "submitted"
    );
    await assert.rejects(
      confirmSubmission(
        input("strict-late", "student", "too late"),
        new Date(DUE.getTime() + 1)
      ),
      /window .* has closed/
    );
    assert.equal(
      await prisma.submission.count({
        where: { assessmentId: "strict-late" }
      }),
      0
    );
    await assert.rejects(
      saveSubmissionDraft(
        input("strict-late", "student", "draft too late"),
        new Date(DUE.getTime() + 1)
      ),
      /window .* has closed/
    );

    // Grace period: late but inside the cutoff is accepted.
    assert.equal(
      await confirmSubmission(
        input("grace", "student", "late within grace"),
        new Date(DUE.getTime() + HOUR)
      ),
      "submitted"
    );

    const graceWhere = { assessmentId_studentId: { assessmentId: "grace", studentId: "student" } };
    const grace = await prisma.submission.findUniqueOrThrow({ where: graceWhere });
    assert.equal(deriveDisplayStatus({ ...grace, dueAt: DUE, now: lateAt }), "SUBMITTED_LATE");
    assert.equal(await confirmSubmission(input("grace", "student", "retry"), lateAt), "already-submitted");
    assert.deepEqual(await prisma.submission.findUnique({ where: graceWhere }), grace);

    // Only approved enrollment on the assessment's subject may submit.
    await assert.rejects(
      confirmSubmission(input("grace", "outsider", "not enrolled"), DUE),
      /do not have access/
    );
    await assert.rejects(
      confirmSubmission(input("grace", "pending", "pending approval"), DUE),
      /do not have access/
    );

    // Finalized terms and mismatched term ids are rejected.
    await assert.rejects(
      confirmSubmission(
        input("finalized", "student", "after finalization", finalizedTerm.id),
        DUE
      ),
      /finalized/
    );
    // A mismatched but open term fails the assessment/term ownership check.
    const openTerm = await prisma.subjectTerm.create({
      data: { subjectId: "math", term: "FINALS" }
    });
    await assert.rejects(
      confirmSubmission(input("grace", "student", "wrong term", openTerm.id), DUE),
      /could not be found/
    );

    // Concurrent confirmations: exactly one row wins, and both callers succeed.
    const results = await Promise.allSettled([
      confirmSubmission(input("race", "student", "answer A"), DUE),
      confirmSubmission(input("race", "student", "answer B"), DUE)
    ]);
    assert.deepEqual(
      results.map((result) => result.status),
      ["fulfilled", "fulfilled"]
    );
    const outcomes = results
      .map((result) =>
        result.status === "fulfilled" ? result.value : "rejected"
      )
      .sort();
    assert.deepEqual(outcomes, ["already-submitted", "submitted"]);

    const raceRows = await prisma.submission.findMany({
      where: { assessmentId: "race" }
    });
    assert.equal(raceRows.length, 1);
    assert.equal(raceRows[0].status, "SUBMITTED");
    assert.ok(["answer A", "answer B"].includes(raceRows[0].content ?? ""));
    assert.ok(raceRows[0].submittedAt);

    // A draft racing a confirmation loses: the confirmed answer is final.
    const draftRace = await Promise.allSettled([
      saveSubmissionDraft(input("race2", "student", "draft"), DUE),
      confirmSubmission(input("race2", "student", "confirmed"), DUE)
    ]);
    const draftResult = draftRace[0];

    if (draftResult.status === "rejected") {
      assert.match(String(draftResult.reason), /already been turned in/);
    }

    const confirmedRow = await prisma.submission.findUniqueOrThrow({
      where: {
        assessmentId_studentId: { assessmentId: "race2", studentId: "student" }
      }
    });
    assert.equal(confirmedRow.status, "SUBMITTED");
    assert.equal(confirmedRow.content, "confirmed");
    assert.ok(confirmedRow.submittedAt);

    // Nontransactional sequence forces one real unique violation; querying in
    // the aborted transaction instead of opening a fresh one cannot succeed.
    await makeAssessment("conflict", term.id, null, null);
    await db.exec(`
      CREATE SEQUENCE fail_first_submission;
      CREATE FUNCTION fail_first_insert() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF nextval('fail_first_submission') = 1 THEN
          RAISE unique_violation USING MESSAGE = 'simulated conflicting insert';
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER fail_first BEFORE INSERT ON "Submission"
      FOR EACH ROW WHEN (NEW."assessmentId" = 'conflict') EXECUTE FUNCTION fail_first_insert();
    `);
    assert.equal(await confirmSubmission(input("conflict", "student", "retry insert"), DUE), "submitted");

    await prisma.subjectTerm.update({ where: { id: term.id }, data: { finalizedAt: lateAt } });
    assert.equal(await confirmSubmission(input("grace", "student", "finalized retry"), lateAt), "already-submitted");
    assert.deepEqual(await prisma.submission.findUnique({ where: graceWhere }), grace);

    // Start a submission while revocation holds the enrollment's write lock.
    await makeAssessment("revoked", openTerm.id, null, null);
    let pendingWrite!: Promise<unknown>;
    await prisma.$transaction(async tx => {
      await tx.enrollment.update({
        where: { studentId_subjectId: { studentId: "student", subjectId: "math" } },
        data: { reviewStatus: "REJECTED" }
      });
      pendingWrite = assert.rejects(
        confirmSubmission(input("revoked", "student", "stale approval", openTerm.id), DUE),
        /do not have access/
      );
    });
    await pendingWrite;
    assert.equal(await prisma.submission.count({ where: { assessmentId: "revoked" } }), 0);
    await assert.rejects(confirmSubmission(input("grace", "student", "revoked retry"), lateAt), /do not have access/);
  } finally {
    await prisma.$disconnect();
    await server.stop();
    await db.close();
  }
});
