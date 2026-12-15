"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { auth } from "@/server/auth/auth";
import { prisma } from "@/server/db/prisma";
import { isImpersonatedSession } from "@/lib/lms/access";
import { revalidatePath } from "next/cache";

/**
 * Choosing student grants no subject access. Choosing teacher only queues a request.
 */
export async function chooseRole(formData: FormData): Promise<void> {
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session) {
    redirect("/auth/sign-in?redirectTo=/onboarding/role");
  }

  if (isImpersonatedSession(session)) {
    redirect("/onboarding/role");
  }

  const choice = formData.get("role");
  if ((choice !== "student" && choice !== "teacher") || !session.user.emailVerified) {
    redirect("/onboarding/role");
  }

  // ADR 0001 §3 re-request: a REJECTED teacher request may re-apply (back to
  // PENDING) or choose Student. PENDING/APPROVED accounts never reach here
  // (the page parks or redirects them), and the guards below keep it so.
  const openRequest = { OR: [{ teacherReview: null }, { teacherReview: "REJECTED" as const }] };
  const noRoleYet = { OR: [{ role: null }, { role: "teacher" }] };
  const result = choice === "student"
    ? await prisma.user.updateMany({
        where: { id: session.user.id, emailVerified: true, AND: [openRequest, noRoleYet] },
        data: { role: "student", teacherReview: null }
      })
    : await prisma.user.updateMany({
        where: { id: session.user.id, emailVerified: true, AND: [openRequest, noRoleYet] },
        data: { teacherReview: "PENDING" }
      });

  if (!result.count) {
    redirect("/onboarding/role");
  }

  revalidatePath("/home", "layout");
  redirect(choice === "teacher" ? "/onboarding/role" : "/home");
}

export async function resendVerification() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (session && !session.user.emailVerified) {
    await auth.api.sendVerificationEmail({
      headers: await headers(),
      body: { email: session.user.email, callbackURL: "/home" }
    });
  }
  redirect("/onboarding/role?sent=1");
}
