"use server";

import { revalidateDashboard } from "@/lib/lms/assessment-mutations";
import {
  accessErrorMessage,
  requireStudentEnrollment
} from "@/lib/lms/access";
import { failure, OK } from "@/lib/lms/action-result";
import { withWritableTerm } from "@/lib/lms/term-write";
import { prisma } from "@/lib/prisma";

function isValidHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export async function saveDraft(
  _prevState: unknown,
  formData: FormData
): Promise<{ ok: true } | { ok: false; error: string }> {
  const assessmentId = formData.get("assessmentId");

  if (typeof assessmentId !== "string" || !assessmentId) {
    return failure("Missing assessment.");
  }

  const contentRaw = formData.get("content");
  const content = typeof contentRaw === "string" ? contentRaw : null;
  const linkEntry = formData.get("linkUrl");
  const linkRaw = typeof linkEntry === "string" ? linkEntry.trim() : "";
  const linkUrl = linkRaw.length > 0 ? linkRaw : null;

  const assessment = await prisma.assessment.findUnique({
    where: { id: assessmentId },
    select: {
      id: true,
      subjectTerm: { select: { id: true, subjectId: true } }
    }
  });

  if (!assessment) {
    return failure("That assessment could not be found.");
  }

  const access = await requireStudentEnrollment(
    assessment.subjectTerm.subjectId
  );

  if (!access.ok) {
    return failure(accessErrorMessage(access.reason));
  }

  if (linkUrl && !isValidHttpUrl(linkUrl)) {
    return failure("Enter a valid http(s) link.");
  }

  const studentId = access.data.session.user.id;

  try {
    await withWritableTerm(assessment.subjectTerm.id, async (tx) => {
      const existing = await tx.submission.findUnique({
        where: { assessmentId_studentId: { assessmentId, studentId } },
        select: { status: true }
      });

      if (
        existing &&
        (existing.status === "SUBMITTED" || existing.status === "GRADED")
      ) {
        throw new Error("This submission has already been turned in.");
      }

      await tx.submission.upsert({
        where: { assessmentId_studentId: { assessmentId, studentId } },
        create: {
          assessmentId,
          studentId,
          content,
          linkUrl,
          status: "IN_PROGRESS"
        },
        update: { content, linkUrl, status: "IN_PROGRESS" }
      });
    });
  } catch (error) {
    return failure(
      error instanceof Error ? error.message : "Could not save the draft."
    );
  }

  revalidateDashboard();
  return OK;
}

export async function submitAssessment(
  _prevState: unknown,
  formData: FormData
): Promise<{ ok: true } | { ok: false; error: string }> {
  const assessmentId = formData.get("assessmentId");

  if (typeof assessmentId !== "string" || !assessmentId) {
    return failure("Missing assessment.");
  }

  const contentRaw = formData.get("content");
  const content = typeof contentRaw === "string" ? contentRaw : null;
  const linkEntry = formData.get("linkUrl");
  const linkRaw = typeof linkEntry === "string" ? linkEntry.trim() : "";
  const linkUrl = linkRaw.length > 0 ? linkRaw : null;

  const assessment = await prisma.assessment.findUnique({
    where: { id: assessmentId },
    select: {
      id: true,
      subjectTerm: { select: { id: true, subjectId: true } }
    }
  });

  if (!assessment) {
    return failure("That assessment could not be found.");
  }

  const access = await requireStudentEnrollment(
    assessment.subjectTerm.subjectId
  );

  if (!access.ok) {
    return failure(accessErrorMessage(access.reason));
  }

  if (linkUrl && !isValidHttpUrl(linkUrl)) {
    return failure("Enter a valid http(s) link.");
  }

  if (!(content && content.trim().length > 0) && !linkUrl) {
    return failure("Add an answer or a link before submitting.");
  }

  const studentId = access.data.session.user.id;

  try {
    await withWritableTerm(assessment.subjectTerm.id, async (tx) => {
      const existing = await tx.submission.findUnique({
        where: { assessmentId_studentId: { assessmentId, studentId } },
        select: { status: true }
      });

      if (existing && existing.status === "GRADED") {
        throw new Error("This submission has already been graded.");
      }

      const now = new Date();

      await tx.submission.upsert({
        where: { assessmentId_studentId: { assessmentId, studentId } },
        create: {
          assessmentId,
          studentId,
          content,
          linkUrl,
          status: "SUBMITTED",
          submittedAt: now
        },
        update: {
          content,
          linkUrl,
          status: "SUBMITTED",
          submittedAt: now
        }
      });
    });
  } catch (error) {
    return failure(
      error instanceof Error ? error.message : "Could not submit the work."
    );
  }

  revalidateDashboard();
  return OK;
}

/** Idempotent "Mark as read"; a plain form action with no form state. */
export async function markLessonRead(formData: FormData): Promise<void> {
  const lessonId = formData.get("lessonId");

  if (typeof lessonId !== "string" || !lessonId) {
    return;
  }

  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    select: {
      id: true,
      module: { select: { subjectId: true } }
    }
  });

  if (!lesson) {
    return;
  }

  const access = await requireStudentEnrollment(lesson.module.subjectId);

  if (!access.ok) {
    return;
  }

  await prisma.lessonProgress.upsert({
    where: {
      enrollmentId_lessonId: {
        enrollmentId: access.data.enrollment.id,
        lessonId
      }
    },
    create: {
      enrollmentId: access.data.enrollment.id,
      lessonId
    },
    update: {}
  });

  revalidateDashboard();
}
