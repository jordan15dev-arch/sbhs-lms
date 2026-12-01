"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { parseRoles } from "@/lib/roles";

/**
 * Enroll the signed-in student in a published course.
 *
 * Idempotent thanks to @@unique([studentId, courseId]) — the upsert just
 * returns the existing enrollment when they click twice.
 */
export async function enrollInCourse(formData: FormData): Promise<void> {
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session) {
    redirect("/auth/sign-in?redirectTo=/dashboard/student/courses");
  }

  // Only students enroll (admins/teachers browse read-only).
  if (!parseRoles(session.user.role).includes("student")) {
    redirect("/dashboard/student/courses");
  }

  const courseId = formData.get("courseId");

  if (typeof courseId !== "string" || courseId.length === 0) {
    redirect("/dashboard/student/courses");
  }

  // Restrict to published courses: an unpublished id simply won't match.
  const course = await prisma.course.findFirst({
    where: { id: courseId, published: true },
    select: { id: true }
  });

  if (!course) {
    redirect("/dashboard/student/courses");
  }

  await prisma.enrollment.upsert({
    where: {
      studentId_courseId: {
        studentId: session.user.id,
        courseId: course.id
      }
    },
    create: { studentId: session.user.id, courseId: course.id },
    update: {}
  });

  revalidatePath("/dashboard/student");
  redirect("/dashboard/student/courses");
}
