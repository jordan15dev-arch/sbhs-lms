"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db/prisma";
import { requireSession, isImpersonatedSession } from "@/lib/lms/access";
import { type ActionResult, failure, requiredText } from "@/lib/lms/action-result";
import { requestSectionEnrollment } from "@/lib/lms/section-domain";

export async function requestSection(_: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await requireSession(["student"]);
  if (!auth.ok || isImpersonatedSession(auth.data)) return failure("Sign in with your student account.");
  const id = requiredText(form.get("sectionId"));
  if (!id) return failure("Choose an available section.");
  try {
    const result = await requestSectionEnrollment(prisma, auth.data.user.id, id);
    if (result.kind === "already-member") return { ok: true, message: "You already belong to this section." };
  } catch (error) {
    return failure(error instanceof Error && error.constructor === Error && !error.message.includes("\n")
      ? error.message : "Section unavailable. Refresh the list and try again.");
  }
  revalidatePath("/student/sections");
  revalidatePath("/admin", "layout");
  return { ok: true, message: "Request sent for administrator approval." };
}
