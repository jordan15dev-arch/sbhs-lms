"use server";

import { prisma } from "@/lib/prisma";
import {
  accessErrorMessage,
  requireSubjectManager
} from "@/lib/lms/access";
import { failure, OK, optionalText } from "@/lib/lms/action-result";
import {
  createAssessmentAction,
  revalidateDashboard,
  updateAssessmentAction
} from "@/lib/lms/assessment-mutations";
import { ensureSubjectTerm } from "@/lib/lms/teacher-queries";
import { withWritableTerm } from "@/lib/lms/term-write";
import { isTermValue } from "@/lib/lms/terms";
import { computeFinal, validateWeights } from "@/lib/lms/grades";
import { Prisma, type AssessmentType } from "@/src/generated/prisma/client";

export async function createAssessment(
  prevState: Parameters<typeof createAssessmentAction>[0],
  formData: FormData
) {
  return createAssessmentAction(prevState, formData);
}

export async function updateAssessment(
  prevState: Parameters<typeof updateAssessmentAction>[0],
  formData: FormData
) {
  return updateAssessmentAction(prevState, formData);
}

export async function createModule(
  _prevState: unknown,
  formData: FormData
): Promise<{ ok: true } | { ok: false; error: string }> {
  const subjectId = formData.get("subjectId");
  const termRaw = formData.get("term");
  const title = optionalText(formData.get("title"));

  if (typeof subjectId !== "string" || !subjectId) {
    return failure("Missing subject.");
  }

  if (typeof termRaw !== "string" || !isTermValue(termRaw)) {
    return failure("Missing or invalid term.");
  }

  if (!title) {
    return failure("Add a title.");
  }

  const access = await requireSubjectManager(subjectId);
  if (!access.ok) {
    return failure(accessErrorMessage(access.reason));
  }

  const subjectTerm = await ensureSubjectTerm(subjectId, termRaw);

  try {
    await withWritableTerm(subjectTerm.id, async (tx) => {
      const count = await tx.module.count({
        where: { subjectId, term: termRaw }
      });

      if (count >= 18) {
        throw new Error(
          "A subject term can hold at most 18 modules."
        );
      }

      const last = await tx.module.findFirst({
        where: { subjectId, term: termRaw },
        orderBy: { position: "desc" },
        select: { position: true }
      });

      await tx.module.create({
        data: {
          subjectId,
          term: termRaw,
          title,
          position: (last?.position ?? 0) + 1
        }
      });
    });
  } catch (error) {
    return failure(
      error instanceof Error ? error.message : "Could not create the module."
    );
  }

  revalidateDashboard();
  return OK;
}

export async function updateWeights(
  _prevState: unknown,
  formData: FormData
): Promise<{ ok: true } | { ok: false; error: string }> {
  const subjectTermId = formData.get("subjectTermId");

  if (typeof subjectTermId !== "string" || !subjectTermId) {
    return failure("Missing subject term.");
  }

  const subjectTerm = await prisma.subjectTerm.findUnique({
    where: { id: subjectTermId }
  });

  if (!subjectTerm) {
    return failure("That subject term could not be found.");
  }

  const access = await requireSubjectManager(subjectTerm.subjectId);
  if (!access.ok) {
    return failure(accessErrorMessage(access.reason));
  }

  const keys = [
    "activitiesWeight",
    "quizzesWeight",
    "assignmentsWeight",
    "examWeight"
  ] as const;

  const values: Record<string, number> = {};

  for (const key of keys) {
    const raw = formData.get(key);
    const value = typeof raw === "string" ? Number(raw) : Number.NaN;

    if (!Number.isInteger(value) || value < 0) {
      return failure("Weights must be non-negative whole numbers.");
    }

    values[key] = value;
  }

  if (validateWeights({
    activities: values.activitiesWeight,
    quizzes: values.quizzesWeight,
    assignments: values.assignmentsWeight,
    exam: values.examWeight
  })) {
    return failure("Weights must total 100.");
  }

  try {
    await withWritableTerm(subjectTermId, async (tx) => {
      await tx.subjectTerm.update({ where: { id: subjectTermId }, data: values });
    });
  } catch (error) {
    return failure(
      error instanceof Error ? error.message : "Could not save the weights."
    );
  }

  revalidateDashboard();
  return OK;
}

export async function finalizeTerm(
  _prevState: unknown,
  formData: FormData
): Promise<{ ok: true } | { ok: false; error: string }> {
  const subjectTermId = formData.get("subjectTermId");

  if (typeof subjectTermId !== "string" || !subjectTermId) {
    return failure("Missing subject term.");
  }

  const subjectTerm = await prisma.subjectTerm.findUnique({
    where: { id: subjectTermId }
  });

  if (!subjectTerm) {
    return failure("That subject term could not be found.");
  }

  const access = await requireSubjectManager(subjectTerm.subjectId);
  if (!access.ok) {
    return failure(accessErrorMessage(access.reason));
  }

  const userId = access.data.session.user.id;
  const confirmFuture = formData.get("confirmFuture") === "on";
  const weights = {
    activities: subjectTerm.activitiesWeight,
    quizzes: subjectTerm.quizzesWeight,
    assignments: subjectTerm.assignmentsWeight,
    exam: subjectTerm.examWeight
  };

  if (validateWeights(weights)) {
    return failure("Weights must total 100.");
  }

  try {
    await prisma.$transaction(
      async (tx) => {
        const term = await tx.subjectTerm.findUnique({
          where: { id: subjectTermId }
        });

        if (!term) {
          throw new Error("That subject term could not be found.");
        }

        if (term.finalizedAt) {
          throw new Error("This term is already finalized.");
        }

        const assessments = await tx.assessment.findMany({
          where: { subjectTermId },
          select: {
            type: true,
            maxScore: true,
            dueAt: true,
            submissions: { select: { status: true, score: true } }
          }
        });

        if (
          assessments.some((assessment) =>
            assessment.submissions.some(
              (submission) => submission.status === "SUBMITTED"
            )
          )
        ) {
          throw new Error(
            "Some submissions are still awaiting grading. Grade them first."
          );
        }

        const covered = new Set(
          assessments.map((assessment) => assessment.type)
        );
        const weightByType: [AssessmentType, number][] = [
          ["ACTIVITY", weights.activities],
          ["QUIZ", weights.quizzes],
          ["ASSIGNMENT", weights.assignments],
          ["EXAM", weights.exam]
        ];

        for (const [type, weight] of weightByType) {
          if (weight > 0 && !covered.has(type)) {
            throw new Error(
              `Add an ${type.toLowerCase()} assessment or set that weight to 0.`
            );
          }
        }

        const now = new Date();

        if (
          !confirmFuture &&
          assessments.some(
            (assessment) => assessment.dueAt && assessment.dueAt > now
          )
        ) {
          throw new Error(
            "Some assessments are still due in the future. Confirm to finalize anyway."
          );
        }

        const claim = await tx.subjectTerm.updateMany({
          where: { id: subjectTermId, finalizedAt: null },
          data: { finalizedAt: now, finalizedById: userId }
        });

        if (claim.count !== 1) {
          throw new Error("This term was already finalized.");
        }

        const students = await tx.enrollment.findMany({
          where: { subjectId: subjectTerm.subjectId, reviewStatus: "APPROVED" },
          select: { studentId: true }
        });

        if (students.length === 0) {
          return;
        }

        const rows = students.map((student) => {
          const items = assessments.map((assessment) => {
            const graded = assessment.submissions.find(
              (submission) => submission.status === "GRADED"
            );

            return {
              type: assessment.type,
              maxScore: Number(assessment.maxScore),
              score:
                graded && graded.score !== null
                  ? Number(graded.score)
                  : null
            };
          });

          const result = computeFinal(items, weights);

          return {
            subjectTermId,
            studentId: student.studentId,
            activitiesPct: result.categories.activities.percent,
            quizzesPct: result.categories.quizzes.percent,
            assignmentsPct: result.categories.assignments.percent,
            examPct: result.categories.exam.percent,
            finalGrade: result.grade ?? 0,
            weights,
            finalizedAt: now,
            finalizedById: userId
          };
        });

        await tx.termGrade.createMany({
          data: rows,
          skipDuplicates: true
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    );
  } catch (error) {
    return failure(
      error instanceof Error ? error.message : "Could not finalize the term."
    );
  }

  revalidateDashboard();
  return OK;
}
