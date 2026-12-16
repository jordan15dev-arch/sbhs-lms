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

export async function updateModule(
  _prevState: unknown,
  formData: FormData
): Promise<{ ok: true } | { ok: false; error: string }> {
  const moduleId = formData.get("moduleId");
  const title = optionalText(formData.get("title"));

  if (typeof moduleId !== "string" || !moduleId) {
    return failure("Missing module.");
  }

  if (!title) {
    return failure("Add a title.");
  }

  const moduleRow = await prisma.module.findUnique({
    where: { id: moduleId },
    select: { id: true, subjectId: true, term: true }
  });

  if (!moduleRow) {
    return failure("That module could not be found.");
  }

  const access = await requireSubjectTeacher(moduleRow.subjectId);
  if (!access.ok) {
    return failure(accessErrorMessage(access.reason));
  }

  const subjectTerm = await ensureSubjectTerm(
    moduleRow.subjectId,
    moduleRow.term
  );

  try {
    await withWritableTerm(subjectTerm.id, access.data.session.user.id, async (tx) => {
      await tx.module.update({
        where: { id: moduleId },
        data: { title }
      });
    }, isImpersonatedSession(access.data.session));
  } catch (error) {
    return failure(
      error instanceof Error ? error.message : "Could not update the module."
    );
  }

  revalidateDashboard();
  return OK;
}

export async function createLesson(
  _prevState: unknown,
  formData: FormData
): Promise<{ ok: true } | { ok: false; error: string }> {
  const moduleId = formData.get("moduleId");
  const title = optionalText(formData.get("title"));
  const contentEntry = formData.get("content");
  const content = typeof contentEntry === "string" ? contentEntry : null;

  if (typeof moduleId !== "string" || !moduleId) {
    return failure("Missing module.");
  }

  if (!title) {
    return failure("Add a title.");
  }

  const moduleRow = await prisma.module.findUnique({
    where: { id: moduleId },
    select: { id: true, subjectId: true, term: true }
  });

  if (!moduleRow) {
    return failure("That module could not be found.");
  }

  const access = await requireSubjectTeacher(moduleRow.subjectId);
  if (!access.ok) {
    return failure(accessErrorMessage(access.reason));
  }

  const subjectTerm = await ensureSubjectTerm(
    moduleRow.subjectId,
    moduleRow.term
  );

  try {
    await withWritableTerm(subjectTerm.id, access.data.session.user.id, async (tx) => {
      const last = await tx.lesson.findFirst({
        where: { moduleId },
        orderBy: { position: "desc" },
        select: { position: true }
      });

      await tx.lesson.create({
        data: {
          moduleId,
          title,
          content,
          position: (last?.position ?? 0) + 1
        }
      });
    }, isImpersonatedSession(access.data.session));
  } catch (error) {
    return failure(
      error instanceof Error ? error.message : "Could not create the lesson."
    );
  }

  revalidateDashboard();
  return OK;
}
