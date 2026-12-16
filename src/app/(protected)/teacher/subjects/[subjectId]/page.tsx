import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { requireSubjectManager } from "@/lib/lms/access";
import { prisma } from "@/server/db/prisma";
import { currentTerm } from "@/lib/lms/terms";

export const metadata = { title: "Subject" };

export const instant = false;

/** Send a teacher to the subject's current (first non-finalized) term. */
export default async function TeacherSubjectPage({
  params
}: {
  params: Promise<{ subjectId: string }>;
}) {
  await connection();

  const { subjectId } = await params;

  const access = await requireSubjectManager(subjectId);

  if (!access.ok) {
    if (access.reason === "UNAUTHENTICATED") {
      redirect(`/auth/sign-in?redirectTo=/teacher/subjects/${subjectId}`);
    }
    if (access.reason === "NOT_FOUND") {
      notFound();
    }
    redirect("/teacher");
  }

  const terms = await prisma.subjectTerm.findMany({
    where: { subjectId },
    select: { term: true, finalizedAt: true }
  });

  redirect(`/teacher/subjects/${subjectId}/terms/${currentTerm(terms)}`);
}
