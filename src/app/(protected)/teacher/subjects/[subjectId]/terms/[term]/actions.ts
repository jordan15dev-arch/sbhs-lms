"use server";

import { prisma } from "@/server/db/prisma";
import {
  accessErrorMessage,
  isImpersonatedSession,
  requireSubjectTeacher
} from "@/lib/lms/access";
import { failure, OK, optionalText } from "@/lib/lms/action-result";
import {
  createAssessmentAction,
  revalidateDashboard,
  updateAssessmentAction
} from "@/lib/lms/assessment-mutations";
import { ensureSubjectTerm } from "@/lib/lms/teacher-queries";
import { weightsFromTerm } from "@/lib/lms/student-queries";
import { withWritableTerm } from "@/lib/lms/term-write";
import { positions } from "@/lib/lms/curriculum";
import { isTermValue } from "@/lib/lms/terms";
import { computeFinal, validateWeights } from "@/lib/lms/grades";
import { Prisma, type AssessmentType } from "@/generated/prisma/client";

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

  const access = await requireSubjectTeacher(subjectId);
  if (!access.ok) {
    return failure(accessErrorMessage(access.reason));
  }

  const subjectTerm = await ensureSubjectTerm(subjectId, termRaw);

  try {
    await withWritableTerm(subjectTerm.id, access.data.session.user.id, async (tx) => {
      const modules = await tx.module.findMany({
        where: { subjectId, term: termRaw }, select: { position: true }
      });
      const position = positions.find(n => !modules.some(m => m.position === n));
      if (modules.length >= 18 || !position) {
        throw new Error(
          "A subject term can hold at most 18 modules."
        );
      }

      await tx.module.create({
        data: {
          subjectId,
          term: termRaw,
          title,
          position
        }
      });
    }, isImpersonatedSession(access.data.session));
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
    where: { id: subjectTermId }, select: { subjectId: true }
  });

  if (!subjectTerm) {
    return failure("That subject term could not be found.");
  }

  const access = await requireSubjectTeacher(subjectTerm.subjectId);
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
    await withWritableTerm(subjectTermId, access.data.session.user.id, async (tx) => {
      await tx.subjectTerm.update({ where: { id: subjectTermId }, data: values });
    }, isImpersonatedSession(access.data.session));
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
    where: { id: subjectTermId }, select: { subjectId: true }
  });

  if (!subjectTerm) {
    return failure("That subject term could not be found.");
  }

  const access = await requireSubjectTeacher(subjectTerm.subjectId);
  if (!access.ok) {
    return failure(accessErrorMessage(access.reason));
  }

  const userId = access.data.session.user.id;
  const confirmFuture = formData.get("confirmFuture") === "on";
  try {
    await withWritableTerm(subjectTermId, userId, async (tx) => {
      const term = await tx.subjectTerm.findUniqueOrThrow({ where: { id: subjectTermId } });
      const weights = weightsFromTerm(term);
      if (validateWeights(weights)) throw new Error("Weights must total 100.");

      const assessments = await tx.assessment.findMany({
        where: { subjectTermId },
        select: {
          type: true, maxScore: true, dueAt: true,
          submissions: { select: { studentId: true, status: true, score: true } }
        }
      });
      if (assessments.some(a => a.submissions.some(s => s.status === "SUBMITTED"))) {
        throw new Error("Some submissions are still awaiting grading. Grade them first.");
      }
      const covered = new Set(assessments.map(a => a.type));
      const weightByType: [AssessmentType, number][] = [
        ["ACTIVITY", weights.activities], ["QUIZ", weights.quizzes],
        ["ASSIGNMENT", weights.assignments], ["EXAM", weights.exam]
      ];
      for (const [type, weight] of weightByType) {
        if (weight > 0 && !covered.has(type)) {
          throw new Error(`Add an ${type.toLowerCase()} assessment or set that weight to 0.`);
        }
      }

      const now = new Date();
      if (!confirmFuture && assessments.some(a => a.dueAt && a.dueAt > now)) {
        throw new Error("Some assessments are still due in the future. Confirm to finalize anyway.");
      }
      await tx.subjectTerm.update({
        where: { id: subjectTermId, finalizedAt: null },
        data: { finalizedAt: now, finalizedById: userId }
      });

      const students = await tx.enrollment.findMany({
        where: { subjectId: term.subjectId, reviewStatus: "APPROVED" },
        select: { studentId: true }
      });
      if (!students.length) return;

      // Each map belongs to one assessment, so the lookup uses both keys.
      const scoring = assessments.map(assessment => ({
        type: assessment.type,
        maxScore: Number(assessment.maxScore),
        byStudent: new Map(assessment.submissions
          .filter(row => row.status === "GRADED" && row.score !== null)
          .map(row => [row.studentId, Number(row.score)]))
      }));
      const rows = students.map(({ studentId }) => {
        const items = scoring.map(({ type, maxScore, byStudent }) => ({
          type, maxScore, score: byStudent.get(studentId) ?? null
        }));
        const result = computeFinal(items, weights);
        return {
          subjectTermId, studentId, weights,
          activitiesPct: result.categories.activities.percent,
          quizzesPct: result.categories.quizzes.percent,
          assignmentsPct: result.categories.assignments.percent,
          examPct: result.categories.exam.percent,
          finalGrade: result.grade ?? 0,
          finalizedAt: now, finalizedById: userId
        };
      });
      await tx.termGrade.createMany({ data: rows });
    }, isImpersonatedSession(access.data.session));
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      return failure("Could not finalize the term. No grades were changed.");
    }
    return failure(
      error instanceof Error ? error.message : "Could not finalize the term."
    );
  }

  revalidateDashboard();
  return OK;
}
