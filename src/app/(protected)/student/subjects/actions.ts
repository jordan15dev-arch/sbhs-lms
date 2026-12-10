"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { academicPageSession } from "@/lib/lms/access";
import { prisma } from "@/server/db/prisma";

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
    redirect("/student/subjects?notice=unavailable");
  }

  // Restrict to published subjects: an unpublished id simply won't match.
  const subject = await prisma.subject.findFirst({
    where: { id: subjectId, published: true },
    select: { id: true }
  });

  if (!subject) {
    redirect("/student/subjects?notice=unavailable");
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

  revalidatePath("/student");
  redirect("/student/subjects");
}
