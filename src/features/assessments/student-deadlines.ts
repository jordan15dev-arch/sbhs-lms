import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/server/db/prisma";

const week = 7 * 24 * 60 * 60 * 1000;

function openWorkWhere(
  studentId: string,
  now: Date,
  dueAt: Prisma.DateTimeFilter,
): Prisma.AssessmentWhereInput {
  return {
    dueAt,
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

export function upcomingWork(studentId: string, now: Date, until?: Date): Prisma.AssessmentWhereInput {
  return openWorkWhere(studentId, now, { gte: now, lt: until });
}

export function overdueWork(studentId: string, now: Date): Prisma.AssessmentWhereInput {
  return openWorkWhere(studentId, now, { lt: now });
}

const dueItemSelect = {
  id: true,
  title: true,
  dueAt: true,
  acceptUntil: true,
  subjectTerm: { select: { subject: { select: { title: true, subjectDefinition: { select: { gradeLevel: { select: { code: true } } } } } } } }
} as const;

export function countDueSoon(studentId: string, now: Date) {
  return prisma.assessment.count({ where: upcomingWork(studentId, now, new Date(+now + week)) });
}

export function getUpcomingDeadlines(studentId: string, now: Date) {
  return prisma.assessment.findMany({
    where: upcomingWork(studentId, now),
    orderBy: [{ dueAt: "asc" }, { id: "asc" }],
    select: dueItemSelect
  });
}

export function getOverdueDeadlines(studentId: string, now: Date) {
  return prisma.assessment.findMany({
    where: overdueWork(studentId, now),
    orderBy: [{ dueAt: "asc" }, { id: "asc" }],
    select: dueItemSelect
  });
}

/**
 * Open work the dashboard names: overdue items plus everything due
 * within the next 7 days, soonest first, already filtered to the
 * acceptance window (rows past `acceptUntil` are closed, not overdue).
 */
export async function getDashboardDueItems(studentId: string, now: Date) {
  const rows = await prisma.assessment.findMany({
    where: openWorkWhere(studentId, now, { lt: new Date(+now + week) }),
    orderBy: [{ dueAt: "asc" }, { id: "asc" }],
    select: dueItemSelect
  });
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    dueAt: row.dueAt,
    acceptUntil: row.acceptUntil,
    subject: row.subjectTerm.subject.title
  }));
}
