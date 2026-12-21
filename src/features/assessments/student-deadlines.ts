import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/server/db/prisma";

const week = 7 * 24 * 60 * 60 * 1000;

export function upcomingWork(studentId: string, now: Date, until?: Date): Prisma.AssessmentWhereInput {
  return {
    dueAt: { gte: now, lt: until },
    subjectTerm: { finalizedAt: null, subject: { enrollments: { some: { studentId, reviewStatus: "APPROVED" } } } },
    submissions: { none: { studentId, status: { in: ["SUBMITTED", "GRADED"] } } },
    AND: [
      { OR: [{ acceptUntil: null }, { acceptUntil: { gte: now } }] },
      { OR: [
        { subjectTerm: { subject: { juniorHighWorkflow: false } } },
        { slots: { some: { published: true } } },
        { scope: "TERM" }
      ] }
    ]
  };
}

export function countDueSoon(studentId: string, now: Date) {
  return prisma.assessment.count({ where: upcomingWork(studentId, now, new Date(+now + week)) });
}

export function getUpcomingDeadlines(studentId: string, now: Date) {
  return prisma.assessment.findMany({
    where: upcomingWork(studentId, now),
    orderBy: [{ dueAt: "asc" }, { id: "asc" }],
    select: { id: true, title: true, dueAt: true, subjectTerm: { select: { subject: { select: { title: true, subjectDefinition: { select: { gradeLevel: { select: { code: true } } } } } } } } }
  });
}
