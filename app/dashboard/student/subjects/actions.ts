"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { academicPageSession } from "@/lib/lms/access";
import { prisma } from "@/lib/prisma";

/**
 * Request review for a published subject; retries never change a decision.
 *
 * Idempotent thanks to @@unique([studentId, subjectId]) — the upsert just
 * returns the existing enrollment when they click twice.
 */
export async function enrollInSubject(formData: FormData): Promise<void> {
  const session = await academicPageSession(["student"]);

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
