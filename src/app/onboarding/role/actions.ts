"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { auth } from "@/server/auth/auth";
import { prisma } from "@/server/db/prisma";
import { onboardingChange } from "@/lib/roles";
import { revalidatePath } from "next/cache";

/**
 * Choosing student grants no subject access. Choosing teacher only queues a request.
 */
export async function chooseRole(formData: FormData): Promise<void> {
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session) {
    redirect("/auth/sign-in?redirectTo=/onboarding/role");
  }

  const change = onboardingChange(formData.get("role"));
  if (!change || !session.user.emailVerified) {
    redirect("/onboarding/role");
  }

  await prisma.user.updateMany({
    where: {
      id: session.user.id, emailVerified: true, teacherReview: null,
      OR: change.teacherReview ? [{ role: null }, { role: "teacher" }] : [{ role: null }]
    },
    data: change
  });

  revalidatePath("/home", "layout");
  redirect(change.teacherReview ? "/onboarding/role" : "/home");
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
