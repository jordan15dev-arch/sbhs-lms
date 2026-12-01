"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { parseRoles } from "@/lib/roles";

/**
 * Enroll the signed-in student in a published subject.
 *
 * Idempotent thanks to @@unique([studentId, subjectId]) — the upsert just
 * returns the existing enrollment when they click twice.
 */
export async function enrollInSubject(formData: FormData): Promise<void> {
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session) {
    redirect("/auth/sign-in?redirectTo=/dashboard/student/subjects");
  }

  // Only students enroll (admins/teachers browse read-only).
  if (!parseRoles(session.user.role).includes("student")) {
    redirect("/dashboard/student/subjects");
  }

  const subjectId = formData.get("subjectId");

  if (typeof subjectId !== "string" || subjectId.length === 0) {
    redirect("/dashboard/student/subjects");
  }

  // Restrict to published subjects: an unpublished id simply won't match.
  const subject = await prisma.subject.findFirst({
    where: { id: subjectId, published: true },
    select: { id: true }
  });

  if (!subject) {
    redirect("/dashboard/student/subjects");
  }

  await prisma.enrollment.upsert({
    where: {
      studentId_subjectId: {
        studentId: session.user.id,
        subjectId: subject.id
      }
    },
    create: { studentId: session.user.id, subjectId: subject.id },
    update: {}
  });

  revalidatePath("/dashboard/student");
  redirect("/dashboard/student/subjects");
}
