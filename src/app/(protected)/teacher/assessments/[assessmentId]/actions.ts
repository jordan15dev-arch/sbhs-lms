"use server";

import {
  accessErrorMessage,
  isImpersonatedSession,
  requireSubjectTeacher
} from "@/lib/lms/access";
import { failure, OK, optionalText } from "@/lib/lms/action-result";
import {
  revalidateDashboard,
  updateAssessmentAction
} from "@/lib/lms/assessment-mutations";
import { withWritableTerm } from "@/lib/lms/term-write";
import { prisma } from "@/server/db/prisma";

export async function updateAssessment(
  prevState: Parameters<typeof updateAssessmentAction>[0],
  formData: FormData
) {
  return updateAssessmentAction(prevState, formData);
}

export async function gradeSubmission(
  _prevState: unknown,
  formData: FormData
): Promise<{ ok: true } | { ok: false; error: string }> {
  const submissionId = formData.get("submissionId");

  if (typeof submissionId !== "string" || !submissionId) {
    return failure("Missing submission.");
  }

  const submission = await prisma.submission.findUnique({
    where: { id: submissionId },
    select: {
      id: true,
      status: true,
      assessment: {
        select: {
          id: true,
          maxScore: true,
          subjectTerm: {
            select: {
              id: true,
              subjectId: true,
              term: true
            }
          }
        }
      }
    }
  });

  if (!submission) {
    return failure("That submission could not be found.");
  }

  const subjectTermId = submission.assessment.subjectTerm.id;
  const subjectId = submission.assessment.subjectTerm.subjectId;

  const access = await requireSubjectTeacher(subjectId);
  if (!access.ok) {
    return failure(accessErrorMessage(access.reason));
  }

  if (submission.status === "IN_PROGRESS") {
    return failure(
      "Only submitted work can be graded. This is still a draft."
    );
  }

  const maxScore = Number(submission.assessment.maxScore);
  const rawScore = formData.get("score");
  const score =
    typeof rawScore === "string" && /^\d+(\.\d{1,2})?$/.test(rawScore.trim())
      ? Number(rawScore.trim())
      : null;

  if (score === null || score > maxScore) {
    return failure(
      `Score must be between 0 and ${maxScore}.`
    );
  }

  const feedback = optionalText(formData.get("feedback"));
  const userId = access.data.session.user.id;

  try {
    await withWritableTerm(subjectTermId, userId, async (tx) => {
      const current = await tx.submission.findUnique({
        where: { id: submissionId, assessment: { subjectTermId } },
        select: { status: true, assessment: { select: { maxScore: true } } }
      });

      if (!current || current.status === "IN_PROGRESS") {
        throw new Error(
          "Only submitted work can be graded. This is still a draft."
        );
      }

      if (score > Number(current.assessment.maxScore)) {
        throw new Error(`Score must be between 0 and ${current.assessment.maxScore}.`);
      }
      await tx.submission.update({
        where: { id: submissionId },
        data: {
          status: "GRADED",
          score,
          feedback,
          gradedAt: new Date(),
          gradedById: userId
        }
      });
    }, isImpersonatedSession(access.data.session));
  } catch (error) {
    return failure(
      error instanceof Error ? error.message : "Could not save the grade."
    );
  }

  revalidateDashboard();
  return OK;
}
