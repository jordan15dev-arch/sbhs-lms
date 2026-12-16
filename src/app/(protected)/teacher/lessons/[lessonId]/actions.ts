"use server";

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
import { withWritableTerm } from "@/lib/lms/term-write";
import { prisma } from "@/server/db/prisma";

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

export async function updateLesson(
  _prevState: unknown,
  formData: FormData
): Promise<{ ok: true } | { ok: false; error: string }> {
  const lessonId = formData.get("lessonId");
  const title = optionalText(formData.get("title"));
  const contentEntry = formData.get("content");
  const content = typeof contentEntry === "string" ? contentEntry : null;

  if (typeof lessonId !== "string" || !lessonId) {
    return failure("Missing lesson.");
  }

  if (!title) {
    return failure("Add a title.");
  }

  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    select: {
      id: true,
      module: { select: { id: true, subjectId: true, term: true } }
    }
  });

  if (!lesson) {
    return failure("That lesson could not be found.");
  }

  const access = await requireSubjectTeacher(lesson.module.subjectId);
  if (!access.ok) {
    return failure(accessErrorMessage(access.reason));
  }

  const subjectTerm = await ensureSubjectTerm(
    lesson.module.subjectId,
    lesson.module.term
  );

  try {
    await withWritableTerm(subjectTerm.id, access.data.session.user.id, async (tx) => {
      await tx.lesson.update({
        where: { id: lessonId },
        data: { title, content }
      });
    }, isImpersonatedSession(access.data.session));
  } catch (error) {
    return failure(
      error instanceof Error ? error.message : "Could not update the lesson."
    );
  }

  revalidateDashboard();
  return OK;
}
