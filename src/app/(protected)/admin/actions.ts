"use server";

import { revalidatePath } from "next/cache";

import { prisma } from "@/server/db/prisma";
import { requireSession } from "@/lib/lms/access";
import { parseReview, reviewAccess } from "@/lib/lms/access-review";
import {
  changeUserRole, createAdminSubject, reassignSubjectTeacher, setSubjectPublished,
} from "@/lib/lms/admin-domain";
import { failure, optionalText, requiredText, OK, type ActionResult } from "@/lib/lms/action-result";
import { isGradeLevelValue } from "@/lib/lms/grade-level";
import type { AppRole } from "@/lib/roles";

function revalidateAdmin() {
  revalidatePath("/home", "layout");
}

/** Form-post decision entry (non-JS fallback); throws on invalid/stale input. */
export async function decideAccess(form: FormData) {
  const auth = await requireSession(["admin"]);
  if (!auth.ok) throw new Error("Administrator access required.");
  const review = parseReview(form);
  if (!review) throw new Error("Invalid access decision.");
  await reviewAccess(prisma, auth.data.user.id, review);
  revalidateAdmin();
}

/** useActionState twin of decideAccess, for the review dialogs/rows. */
export async function decideAccessState(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await requireSession(["admin"]);
  if (!auth.ok) return failure("Administrator access required.");
  const review = parseReview(form);
  if (!review) return failure("Invalid access decision. If this reverses a decision, a reason is required.");
  try {
    await reviewAccess(prisma, auth.data.user.id, review);
  } catch (error) {
    return failure(error instanceof Error ? error.message : "Could not record the decision.");
  }
  revalidateAdmin();
  return OK;
}

/**
 * The audited role-change entry for the Users screen (ADR 0001 §3). Returns
 * a result instead of throwing so guard messages (last administrator,
 * reassign subjects first) reach the dialog intact.
 */
export async function changeRoleAction(input: {
  targetId: string;
  role: string;
  /** Stored role the dialog showed when opened; the stale-form guard. */
  expectedRole: string | null;
  reason?: string | null;
}): Promise<ActionResult> {
  const auth = await requireSession(["admin"]);
  if (!auth.ok) return failure("Administrator access required.");
  if (input.role !== "teacher" && input.role !== "student" && input.role !== "admin") {
    return failure("Unknown role.");
  }
  if (input.expectedRole !== null && typeof input.expectedRole !== "string") {
    return failure("Unknown role.");
  }
  try {
    await changeUserRole(prisma, auth.data.user.id, {
      targetId: input.targetId,
      role: input.role as AppRole,
      expectedRole: input.expectedRole,
      reason: input.reason ?? null,
    });
  } catch (error) {
    return failure(error instanceof Error ? error.message : "Could not change the role.");
  }
  revalidateAdmin();
  return OK;
}

export async function createSubjectState(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await requireSession(["admin"]);
  if (!auth.ok) return failure("Administrator access required.");
  const title = requiredText(form.get("title")) ?? "";
  const gradeLevel = form.get("gradeLevel");
  const teacherId = requiredText(form.get("teacherId"));
  if (!teacherId) return failure("Choose a teacher for this subject.");
  if (typeof gradeLevel !== "string" || !isGradeLevelValue(gradeLevel)) {
    return failure("Choose a grade level.");
  }
  try {
    await createAdminSubject(prisma, auth.data.user.id, {
      title,
      description: optionalText(form.get("description")),
      gradeLevel,
      teacherId,
    });
  } catch (error) {
    return failure(error instanceof Error ? error.message : "Could not create the subject.");
  }
  revalidateAdmin();
  return OK;
}

export async function reassignSubjectState(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await requireSession(["admin"]);
  if (!auth.ok) return failure("Administrator access required.");
  const subjectId = requiredText(form.get("subjectId"));
  const teacherId = requiredText(form.get("teacherId"));
  if (!subjectId || !teacherId) return failure("Choose a teacher.");
  try {
    await reassignSubjectTeacher(prisma, auth.data.user.id, { subjectId, teacherId });
  } catch (error) {
    return failure(error instanceof Error ? error.message : "Could not reassign the subject.");
  }
  revalidateAdmin();
  return OK;
}

export async function setPublishedState(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await requireSession(["admin"]);
  if (!auth.ok) return failure("Administrator access required.");
  const subjectId = requiredText(form.get("subjectId"));
  if (!subjectId) return failure("Unknown subject.");
  try {
    await setSubjectPublished(prisma, auth.data.user.id, {
      subjectId,
      published: form.get("published") === "true",
    });
  } catch (error) {
    return failure(error instanceof Error ? error.message : "Could not update the subject.");
  }
  revalidateAdmin();
  return OK;
}
