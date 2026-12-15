"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { academicPageSession, isImpersonatedSession } from "@/lib/lms/access";
import { prisma } from "@/server/db/prisma";

/**
 * Request review for a published subject.
 *
 * Idempotent thanks to @@unique([studentId, subjectId]): a PENDING or
 * APPROVED enrollment is returned unchanged on retry. A REJECTED request
 * re-requests (ADR 0001 §3): it returns to PENDING for a fresh decision,
 * guarded so a racing decision is never overwritten.
 */
export async function enrollInSubject(formData: FormData): Promise<void> {
  const session = await academicPageSession(["student"]);

  if (isImpersonatedSession(session)) {
    redirect("/student/subjects?notice=unavailable");
  }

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

  const existing = await prisma.enrollment.findUnique({
    where: {
      studentId_subjectId: {
        studentId: session.user.id,
        subjectId: subject.id
      }
    },
    select: { id: true, reviewStatus: true }
  });

  if (!existing) {
    await prisma.enrollment.create({
      data: { studentId: session.user.id, subjectId: subject.id }
    });
  } else if (existing.reviewStatus === "REJECTED") {
    await prisma.enrollment.updateMany({
      where: { id: existing.id, reviewStatus: "REJECTED" },
      data: { reviewStatus: "PENDING", enrolledAt: new Date() }
    });
  }

  revalidatePath("/student");
  redirect("/student/subjects");
}
