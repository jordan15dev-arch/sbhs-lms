import { NextResponse } from "next/server";

import { accessErrorMessage, requireSubjectTeacher } from "@/lib/lms/access";
import {
  attachmentFormatFromName,
  attachmentsEnabled,
} from "@/lib/lms/attachment-provider";
import {
  AttachmentError,
  resolveAttachmentOwnerContext,
  signAttachmentUploadForTeacher,
  type AttachmentOwner,
} from "@/lib/lms/attachment-write";
import { TermFinalizedError } from "@/lib/lms/term-write";

export const instant = false;

/**
 * Mints signed direct-upload parameters for one teacher attachment
 * (FIL-02). The session writer gate and term freezes are checked
 * here and re-checked authoritatively at registration; the client
 * only ever receives params for a server-generated public_id inside
 * the owner-scoped folder.
 */
export async function POST(request: Request) {
  if (!attachmentsEnabled()) {
    return NextResponse.json({ error: "File uploads are not enabled." }, { status: 503 });
  }
  let body: { ownerKind?: unknown; ownerId?: unknown; format?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const owner: AttachmentOwner | null =
    (body.ownerKind === "lesson" || body.ownerKind === "assessment") &&
    typeof body.ownerId === "string" &&
    body.ownerId
      ? { kind: body.ownerKind, id: body.ownerId }
      : null;
  const format =
    typeof body.format === "string" ? attachmentFormatFromName(`file.${body.format}`) : null;
  if (!owner || !format) {
    return NextResponse.json({ error: "Missing or unsupported attachment details." }, { status: 400 });
  }
  const ctx = await resolveAttachmentOwnerContext(owner);
  if (!ctx) {
    return NextResponse.json({ error: "That item could not be found." }, { status: 404 });
  }
  const access = await requireSubjectTeacher(ctx.subjectId);
  if (!access.ok) {
    return NextResponse.json(
      { error: accessErrorMessage(access.reason) },
      { status: access.reason === "UNAUTHENTICATED" ? 401 : 403 },
    );
  }
  try {
    const signed = await signAttachmentUploadForTeacher({
      actorId: access.data.session.user.id,
      impersonated: false,
      owner,
      format,
    });
    return NextResponse.json(signed);
  } catch (error) {
    if (error instanceof TermFinalizedError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    if (error instanceof AttachmentError) {
      const conflict = /locked|maximum|not enabled/.test(error.message);
      return NextResponse.json(
        { error: error.message },
        { status: error.message.includes("not enabled") ? 503 : conflict ? 409 : 400 },
      );
    }
    return NextResponse.json({ error: "Could not prepare the upload." }, { status: 500 });
  }
}
