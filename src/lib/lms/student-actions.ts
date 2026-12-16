"use server";

import { revalidateDashboard } from "@/lib/lms/assessment-mutations";
import {
  accessErrorMessage,
  isImpersonatedSession,
  requireStudentEnrollment
} from "@/lib/lms/access";
import { failure, OK, type ActionResult } from "@/lib/lms/action-result";
import {
  confirmSubmission,
  startExam,
  saveSubmissionDraft,
  SubmissionClosedError,
  SubmissionConfirmedError,
  SubmissionUnavailableError,
  type SubmissionWriteInput
} from "@/lib/lms/submission-write";
import { NotFoundError, recordLessonRead, removeLessonRead, TermFinalizedError } from "@/lib/lms/term-write";
import { prisma } from "@/server/db/prisma";
import { CurriculumError } from "./curriculum";

function isValidHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * The action's pre-read only resolves ids for authorization. The authoritative
 * window, enrollment, status and finalization checks run in `submission-write`
 * inside one row-locked transaction with the write.
 */
async function readSubmissionTarget(
  formData: FormData,
  withContent: boolean
): Promise<
  | { ok: true; target: SubmissionWriteInput }
  | { ok: false; error: string; field?: "content" | "link" }
> {
  const assessmentId = formData.get("assessmentId");

  if (typeof assessmentId !== "string" || !assessmentId) {
    return { ok: false, error: "Missing assessment." };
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
    return { ok: false, error: "That assessment could not be found." };
  }

  const access = await requireStudentEnrollment(
    assessment.subjectTerm.subjectId
  );

  if (!access.ok) {
    return { ok: false, error: accessErrorMessage(access.reason) };
  }

  if (isImpersonatedSession(access.data.session)) {
    return { ok: false, error: "Academic writes are disabled while impersonating another account." };
  }

  if (linkUrl && !isValidHttpUrl(linkUrl)) {
    return { ok: false, error: "Enter a valid http(s) link.", field: "link" };
  }

  if (withContent && !(content && content.trim().length > 0) && !linkUrl) {
    return {
      ok: false,
      error: "Add an answer or a link before submitting.",
      field: "content"
    };
  }

  return {
    ok: true,
    target: {
      assessmentId,
      subjectTermId: assessment.subjectTerm.id,
      studentId: access.data.session.user.id,
      content,
      linkUrl,
      impersonated: isImpersonatedSession(access.data.session)
    }
  };
}

/**
 * Only the domain errors below carry a message meant for the student; anything
 * else (a driver failure, a lost race past the retry budget) gets the fallback
 * so internals never leak into the form.
 */
function writeFailure(error: unknown, fallback: string) {
  if (
    error instanceof SubmissionClosedError ||
    error instanceof CurriculumError ||
    error instanceof SubmissionConfirmedError ||
    error instanceof SubmissionUnavailableError ||
    error instanceof NotFoundError ||
    error instanceof TermFinalizedError
  ) {
    return failure(error.message);
  }

  console.error("[submissions]", error);
  return failure(fallback);
}

export async function saveDraft(
  _prevState: unknown,
  formData: FormData
): Promise<ActionResult> {
  const parsed = await readSubmissionTarget(formData, false);

  if (!parsed.ok) {
    return failure(parsed.error);
  }

  try {
    await saveSubmissionDraft(parsed.target);
  } catch (error) {
    return writeFailure(error, "Could not save the draft.");
  }

  revalidateDashboard();
  return OK;
}

export async function beginExam(_: unknown, form: FormData) {
  const parsed = await readSubmissionTarget(form, false);
  if (!parsed.ok) return failure(parsed.error);
  try {
    await startExam(parsed.target);
  } catch (error) {
    return writeFailure(error, "Could not open the exam.");
  }
  revalidateDashboard();
  return OK;
}

export async function submitAssessment(
  _prevState: unknown,
  formData: FormData
): Promise<ActionResult> {
  const parsed = await readSubmissionTarget(formData, true);

  if (!parsed.ok) {
    return failure(parsed.error);
  }

  try {
    // A repeated request is idempotent: the stored answers, timestamp and
    // grade of the first confirmed submission are returned unchanged.
    await confirmSubmission(parsed.target);
  } catch (error) {
    return writeFailure(error, "Could not submit the work.");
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

  if (!access.ok || isImpersonatedSession(access.data.session)) {
    return;
  }

  await recordLessonRead(access.data.session.user.id, lessonId, lesson.module.subjectId, isImpersonatedSession(access.data.session));

  revalidateDashboard();
}

/** Undo "Mark as read" for a mistaken click; same enrollment checks as marking. */
export async function unmarkLessonRead(formData: FormData): Promise<void> {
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

  if (!access.ok || isImpersonatedSession(access.data.session)) {
    return;
  }

  await removeLessonRead(access.data.session.user.id, lessonId, lesson.module.subjectId, isImpersonatedSession(access.data.session));

  revalidateDashboard();
}
