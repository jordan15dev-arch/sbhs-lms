"use server";

import {
  accessErrorMessage,
  isImpersonatedSession,
  requireSubjectTeacher,
} from "@/lib/lms/access";
import { failure, OK, type ActionResult } from "@/lib/lms/action-result";
import {
  AttachmentError,
  deleteAttachmentForTeacher,
  registerAttachmentForTeacher,
  resolveAttachmentOwnerContext,
  type AttachmentOwner,
} from "@/lib/lms/attachment-write";
import { attachmentFormatFromName } from "@/lib/lms/attachment-provider";
import { revalidateDashboard } from "@/lib/lms/assessment-mutations";
import { SubjectAccessError, TermFinalizedError } from "@/lib/lms/term-write";
import { prisma } from "@/server/db/prisma";

function ownerFromForm(formData: FormData): AttachmentOwner | null {
  const kind = formData.get("ownerKind");
  const id = formData.get("ownerId");
  if ((kind === "lesson" || kind === "assessment") && typeof id === "string" && id) {
    return { kind, id };
  }
  return null;
}

function errorMessage(error: unknown, fallback: string): string {
  if (
    error instanceof AttachmentError ||
    error instanceof TermFinalizedError ||
    error instanceof SubjectAccessError
  ) {
    return error.message;
  }
  return fallback;
}

/**
 * Register a directly-uploaded Cloudinary asset after the client
 * widget reports success. All verification (prefix, contents, scan,
 * cap-under-lock) happens in attachment-write.ts; this wrapper only
 * binds the session actor and translates errors (FIL-02/03/06).
 */
export async function registerAttachmentAction(
  _prevState: unknown,
  formData: FormData,
): Promise<ActionResult> {
  const owner = ownerFromForm(formData);
  const storageKey = formData.get("storageKey");
  const formatRaw = formData.get("format");
  const fileName = formData.get("fileName");
  if (!owner || typeof storageKey !== "string" || !storageKey) {
    return failure("Missing attachment details.");
  }
  const format =
    typeof formatRaw === "string" ? attachmentFormatFromName(`file.${formatRaw}`) : null;
  if (!format) return failure("This file type is not supported.");
  const ctx = await resolveAttachmentOwnerContext(owner);
  if (!ctx) return failure("That item could not be found.");
  const access = await requireSubjectTeacher(ctx.subjectId);
  if (!access.ok) return failure(accessErrorMessage(access.reason));
  try {
    await registerAttachmentForTeacher({
      actorId: access.data.session.user.id,
      impersonated: isImpersonatedSession(access.data.session),
      owner,
      storageKey,
      format,
      fileName: typeof fileName === "string" && fileName ? fileName : `attachment.${format}`,
    });
  } catch (error) {
    return failure(errorMessage(error, "Could not attach the file."));
  }
  revalidateDashboard();
  return OK;
}

export async function deleteAttachmentAction(
  _prevState: unknown,
  formData: FormData,
): Promise<ActionResult> {
  const attachmentId = formData.get("attachmentId");
  if (typeof attachmentId !== "string" || !attachmentId) {
    return failure("Missing attachment.");
  }
  const row = await prisma.attachment.findUnique({
    where: { id: attachmentId },
    select: { lessonId: true, assessmentId: true },
  });
  if (!row) return failure("That attachment could not be found.");
  const owner: AttachmentOwner = row.lessonId
    ? { kind: "lesson", id: row.lessonId }
    : { kind: "assessment", id: row.assessmentId! };
  const ctx = await resolveAttachmentOwnerContext(owner);
  if (!ctx) return failure("That item could not be found.");
  const access = await requireSubjectTeacher(ctx.subjectId);
  if (!access.ok) return failure(accessErrorMessage(access.reason));
  try {
    await deleteAttachmentForTeacher({
      actorId: access.data.session.user.id,
      impersonated: isImpersonatedSession(access.data.session),
      attachmentId,
    });
  } catch (error) {
    return failure(errorMessage(error, "Could not remove the attachment."));
  }
  revalidateDashboard();
  return OK;
}
