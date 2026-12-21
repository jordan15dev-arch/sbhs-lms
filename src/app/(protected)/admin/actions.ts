"use server";

import { revalidatePath } from "next/cache";

import { prisma } from "@/server/db/prisma";
import { requireSession, isImpersonatedSession } from "@/lib/lms/access";
import { grantNotice } from "@/lib/lms/enrollment-grants";
import { parseReview, reviewAccess } from "@/lib/lms/access-review";
import { Prisma } from "@/generated/prisma/client";
import {
  changeUserRole, createAdminSubject, deleteBlockers, hasOnlyProfileFields, PROFILE_ADDITIONAL_FIELDS,
  reassignSubjectTeacher, setSubjectPublished, updateAdminUserProfile,
  type AdminUserProfileInput,
} from "@/lib/lms/admin-domain";
import { failure, optionalText, requiredText, OK, type ActionResult } from "@/lib/lms/action-result";
import type { AppRole } from "@/lib/roles";

function revalidateAdmin() {
  revalidatePath("/home", "layout");
  revalidatePath("/admin", "layout");
  revalidatePath("/student", "layout");
  revalidatePath("/teacher", "layout");
}

/** Form-post decision entry (non-JS fallback); throws on invalid/stale input. */
export async function decideAccess(form: FormData) {
  const auth = await requireSession(["admin"]);
  if (!auth.ok || isImpersonatedSession(auth.data)) throw new Error("Administrator access required.");
  const review = parseReview(form);
  if (!review) throw new Error("Invalid access decision.");
  await reviewAccess(prisma, auth.data.user.id, review);
  revalidateAdmin();
}

/** useActionState twin of decideAccess, for the review dialogs/rows. */
export async function decideAccessState(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await requireSession(["admin"]);
  if (!auth.ok || isImpersonatedSession(auth.data)) return failure("Administrator access required.");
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

/**
 * Combined profile (+ optional role) save for the Users inspector. One
 * domain transaction owns profile fields, the role transition, and their
 * audit records together — either everything commits or nothing does.
 */
export async function updateUserProfileAction(input: {
  targetId: string;
  expectedRole: string | null;
  desiredRole?: string;
  name?: string;
  email?: string;
  emailVerified?: boolean;
  additionalFields?: Record<string, unknown>;
  reason?: string | null;
}): Promise<ActionResult> {
  const auth = await requireSession(["admin"]);
  if (!auth.ok) return failure("Administrator access required.");
  if (!hasOnlyProfileFields(input)) return failure("Unknown profile field.");
  if (typeof input.targetId !== "string" || !input.targetId.trim()) {
    return failure("Unknown account.");
  }
  if (input.desiredRole !== undefined
    && input.desiredRole !== "teacher" && input.desiredRole !== "student" && input.desiredRole !== "admin") {
    return failure("Unknown role.");
  }
  if (input.desiredRole !== undefined && input.expectedRole !== null && typeof input.expectedRole !== "string") {
    return failure("Unknown role.");
  }
  if (input.name !== undefined
    && (typeof input.name !== "string" || !input.name.trim() || input.name.trim().length > 200)) {
    return failure("Enter a name.");
  }
  let email: string | undefined;
  if (input.email !== undefined) {
    if (typeof input.email !== "string") return failure("Enter a valid email address.");
    email = input.email.trim().toLowerCase();
    if (email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return failure("Enter a valid email address.");
    }
  }
  if (input.emailVerified !== undefined && typeof input.emailVerified !== "boolean") {
    return failure("Invalid verification setting.");
  }
  let additionalFields: AdminUserProfileInput["additionalFields"];
  if (input.additionalFields !== undefined) {
    if (typeof input.additionalFields !== "object" || input.additionalFields === null
      || Array.isArray(input.additionalFields)) {
      return failure("Invalid profile fields.");
    }
    additionalFields = {};
    for (const [key, raw] of Object.entries(input.additionalFields)) {
      if (!(PROFILE_ADDITIONAL_FIELDS as readonly string[]).includes(key)) {
        return failure("Unknown profile field.");
      }
      if (raw !== null && typeof raw !== "string") return failure("Invalid profile field value.");
      const normalized = raw?.trim() ? raw.trim() : null;
      if (normalized && normalized.length > 100) return failure("Profile field is too long.");
      additionalFields[key as (typeof PROFILE_ADDITIONAL_FIELDS)[number]] = normalized;
    }
  }
  if (input.reason !== undefined && input.reason !== null && typeof input.reason !== "string") {
    return failure("Invalid reason.");
  }
  try {
    await updateAdminUserProfile(prisma, auth.data.user.id, {
      targetId: input.targetId,
      expectedRole: input.expectedRole,
      ...(input.desiredRole !== undefined ? { desiredRole: input.desiredRole as AppRole } : {}),
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(email !== undefined ? { email } : {}),
      ...(input.emailVerified !== undefined ? { emailVerified: input.emailVerified } : {}),
      ...(additionalFields ? { additionalFields } : {}),
      reason: input.reason ?? null,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return failure("That email or username is already in use.");
    }
    return failure(error instanceof Error ? error.message : "Could not save changes.");
  }
  revalidateAdmin();
  return OK;
}

/**
 * Read-only deletion preflight for the Users danger zone. The delete
 * endpoint revalidates blockers server-side at confirmation time; this
 * only drives the dialog's disabled/blocked states and Ban steering.
 */
export async function getDeleteBlockersAction(
  targetId: string
): Promise<{ ok: true; blockers: string[] } | { ok: false; error: string }> {
  const auth = await requireSession(["admin"]);
  if (!auth.ok) return { ok: false, error: "Administrator access required." };
  if (typeof targetId !== "string" || !targetId.trim()) {
    return { ok: false, error: "Unknown account." };
  }
  try {
    return { ok: true, blockers: await deleteBlockers(prisma, targetId) };
  } catch {
    return { ok: false, error: "Could not check deletion blockers. Try again." };
  }
}

export async function createSubjectState(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await requireSession(["admin"]);
  if (!auth.ok || isImpersonatedSession(auth.data)) return failure("Administrator access required.");
  const subjectDefinitionId = requiredText(form.get("subjectDefinitionId"));
  const teacherId = requiredText(form.get("teacherId"));
  if (!subjectDefinitionId) return failure("Choose a subject.");
  if (!teacherId) return failure("Choose a teacher for this subject.");
  try {
    await createAdminSubject(prisma, auth.data.user.id, {
      subjectDefinitionId,
      teacherId,
      academicYear: optionalText(form.get("academicYear")),
    });
  } catch (error) {
    return failure(error instanceof Error ? error.message : "Could not create the subject.");
  }
  revalidateAdmin();
  return OK;
}

export async function reassignSubjectState(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await requireSession(["admin"]);
  if (!auth.ok || isImpersonatedSession(auth.data)) return failure("Administrator access required.");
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
  if (!auth.ok || isImpersonatedSession(auth.data)) return failure("Administrator access required.");
  if (!["true", "false"].includes(String(form.get("published")))) return failure("Invalid publication state.");
  let message: string | undefined;
  const subjectId = requiredText(form.get("subjectId"));
  if (!subjectId) return failure("Unknown subject.");
  try {
    const result = await setSubjectPublished(prisma, auth.data.user.id, {
      subjectId,
      published: form.get("published") === "true",
    });
    if (result.sync) message = `${result.subject.title} published. ${grantNotice(result.sync)}`;
  } catch (error) {
    return failure(error instanceof Error ? error.message : "Could not update the subject.");
  }
  revalidateAdmin();
  return message ? { ok: true, message } : OK;
}
