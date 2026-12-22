import type { AuditAction, Prisma, ReviewStatus } from "@/generated/prisma/client";
import { prisma } from "@/server/db/prisma";
import { academicRoles } from "@/lib/roles";

export const PAGE_SIZE = 20;

export type QueueStatus = ReviewStatus | "ALL";

export const AUDIT_ACTION_VALUES: AuditAction[] = [
  "TEACHER_APPROVED", "TEACHER_REJECTED", "ENROLLMENT_APPROVED", "ENROLLMENT_REJECTED",
  "ROLE_CHANGED", "USER_CREATED", "USER_UPDATED", "USER_BANNED", "USER_UNBANNED",
  "USER_DELETED", "SESSION_REVOKED", "SESSIONS_REVOKED", "PASSWORD_SET",
  "IMPERSONATED", "IMPERSONATION_STOPPED", "SUBJECT_CREATED",
  "SUBJECT_TEACHER_REASSIGNED", "SUBJECT_PUBLISHED",
  "SECTION_CREATED", "SECTION_UPDATED", "SECTION_ARCHIVED",
  "SECTION_SUBJECT_ASSIGNED", "SECTION_SUBJECT_REMOVED",
  "SECTION_ENROLLMENT_APPROVED", "SECTION_ENROLLMENT_REJECTED",
  "SECTION_ENROLLMENT_REVERSED", "STUDENT_SECTION_UNASSIGNED",
  "ENROLLMENT_REVOKED", "GRADE_LEVEL_CREATED", "GRADE_LEVEL_UPDATED",
  "GRADE_LEVEL_ARCHIVED", "SUBJECT_DEFINITION_CREATED",
  "SUBJECT_DEFINITION_UPDATED", "GRADE_TEMPLATE_UPDATED",
];

export function isQueueStatus(value: string | undefined): value is QueueStatus {
  return value === "PENDING" || value === "APPROVED" || value === "REJECTED" || value === "REVOKED" || value === "ALL";
}

export function parsePage(value: string | undefined): number {
  const page = Number(value);
  return Number.isInteger(page) && page >= 1 ? page : 1;
}

function contains(value: string) {
  return { contains: value, mode: "insensitive" as const };
}

export type Paged<T> = { rows: T[]; total: number; page: number; pageCount: number };

function paginate<T>(rows: T[], total: number, page: number): Paged<T> {
  return { rows, total, page, pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

/**
 * Teacher-request queue. Candidates hold a teacherReview or the teacher role
 * (post-migration single role); status filters on teacherReview, with the
 * default PENDING view oldest-first for triage.
 */
export async function teacherQueue(input: { page: number; status: QueueStatus; q: string }) {
  const candidates = {
    OR: [{ teacherReview: { not: null } }, { role: "teacher" }],
  };
  const search = input.q
    ? { OR: [{ name: contains(input.q) }, { email: contains(input.q) }] }
    : {};
  const base = { AND: [candidates, search] };
  const countWhere = (s: "PENDING" | "APPROVED" | "REJECTED") => ({ AND: [base, { teacherReview: s }] });
  const [pendingCount, approvedCount, rejectedCount, allCount] = await Promise.all([
    prisma.user.count({ where: countWhere("PENDING") }),
    prisma.user.count({ where: countWhere("APPROVED") }),
    prisma.user.count({ where: countWhere("REJECTED") }),
    prisma.user.count({ where: base }),
  ]);
  const counts: Record<QueueStatus, number> = {
    PENDING: pendingCount, APPROVED: approvedCount, REJECTED: rejectedCount, REVOKED: 0, ALL: allCount,
  };
  const total = input.status === "ALL" ? allCount : counts[input.status];
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(input.page, pageCount);
  const rows = await prisma.user.findMany({
    where: { AND: [base, ...(input.status === "ALL" ? [] : [{ teacherReview: input.status }])] },
    select: { id: true, name: true, email: true, role: true, teacherReview: true, createdAt: true },
    orderBy: input.status === "PENDING" ? { createdAt: "asc" } : { updatedAt: "desc" },
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
  });
  return { ...paginate(rows, total, page), counts };
}

/** Enrollment-request queue, pending oldest-first by default. */
export async function enrollmentQueue(input: { page: number; status: QueueStatus; q: string }) {
  const search = input.q
    ? {
        OR: [
          { student: { OR: [{ name: contains(input.q) }, { email: contains(input.q) }] } },
          { subject: { title: contains(input.q) } },
        ],
      }
    : {};
  const base = search;
  const countWhere = (s: ReviewStatus) => ({ AND: [base, { reviewStatus: s }] });
  const [pendingCount, approvedCount, rejectedCount, revokedCount, allCount] = await Promise.all([
    prisma.enrollment.count({ where: countWhere("PENDING") }),
    prisma.enrollment.count({ where: countWhere("APPROVED") }),
    prisma.enrollment.count({ where: countWhere("REJECTED") }),
    prisma.enrollment.count({ where: countWhere("REVOKED") }),
    prisma.enrollment.count({ where: base }),
  ]);
  const counts: Record<QueueStatus, number> = {
    PENDING: pendingCount, APPROVED: approvedCount, REJECTED: rejectedCount, REVOKED: revokedCount, ALL: allCount,
  };
  const total = input.status === "ALL" ? allCount : counts[input.status];
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(input.page, pageCount);
  const rows = await prisma.enrollment.findMany({
    where: { AND: [base, ...(input.status === "ALL" ? [] : [{ reviewStatus: input.status }])] },
    include: {
      student: { select: { id: true, name: true, email: true } },
      subject: { select: { id: true, title: true } },
    },
    orderBy: input.status === "PENDING" ? { enrolledAt: "asc" } : { enrolledAt: "desc" },
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
  });
  return { ...paginate(rows, total, page), counts };
}

export async function pendingCounts() {
  const [teachers, enrollments, sections] = await Promise.all([
    prisma.user.count({ where: { teacherReview: "PENDING" } }),
    prisma.enrollment.count({ where: { reviewStatus: "PENDING" } }),
    prisma.sectionEnrollmentRequest.count({ where: { reviewStatus: "PENDING" } }),
  ]);
  return { teachers, enrollments, sections };
}

/** Unified audit history, newest first, filterable by action and text. */
export async function auditHistory(input: { page: number; q: string; action: AuditAction | null }) {
  const where = {
    ...(input.action ? { action: input.action } : {}),
    ...(input.q
      ? {
          OR: [
            { actor: contains(input.q) },
            { target: contains(input.q) },
            { subject: contains(input.q) },
          ],
        }
      : {}),
  };
  const total = await prisma.auditEvent.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(input.page, pageCount);
  const rows = await prisma.auditEvent.findMany({
    where,
    orderBy: { createdAt: "desc" },
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
  });
  return paginate(rows, total, page);
}

export type AdminSubjectRow = {
  definitionId: string;
  gradeName: string;
  section: { id: string; name: string; academicYear: string } | null;
  year: string | null;
  id: string;
  title: string;
  description: string | null;
  gradeLevel: string;
  published: boolean;
  teacherId: string | null;
  teacherName: string;
  teacherEmail: string;
  enrollmentCount: number;
};

export const SUBJECTS_PAGE_SIZE = 50;

/**
 * Server-side paginated subjects for /admin/subjects (Gate 0-A). Filters
 * match the page's previous in-memory semantics exactly: grade = grade
 * CODE; year = active section's year, else the offering's own year;
 * section = active assignment. Deterministic total order ends in the
 * unique id so paging is stable across requests.
 */
export async function adminSubjectsPage(input: {
  grade?: string; year?: string; sectionId?: string; q?: string; page: number;
}): Promise<Paged<AdminSubjectRow>> {
  const conditions: Prisma.SubjectWhereInput[] = [];
  if (input.grade) conditions.push({ subjectDefinition: { gradeLevel: { code: input.grade } } });
  if (input.sectionId) {
    conditions.push({ sectionAssignments: { some: { endedAt: null, sectionId: input.sectionId } } });
  }
  if (input.year) {
    conditions.push({
      OR: [
        { sectionAssignments: { some: { endedAt: null, section: { academicYear: input.year } } } },
        { sectionAssignments: { none: { endedAt: null } }, academicYear: input.year }
      ]
    });
  }
  if (input.q) conditions.push({ title: contains(input.q) });
  const where: Prisma.SubjectWhereInput = conditions.length ? { AND: conditions } : {};
  const total = await prisma.subject.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / SUBJECTS_PAGE_SIZE));
  const page = Math.min(Math.max(1, input.page), pageCount);
  const subjects = await prisma.subject.findMany({
    where,
    orderBy: [
      { subjectDefinition: { gradeLevel: { sortOrder: "asc" } } },
      { title: "asc" },
      { academicYear: { sort: "desc", nulls: "last" } },
      { createdAt: "asc" },
      { id: "asc" }
    ],
    skip: (page - 1) * SUBJECTS_PAGE_SIZE,
    take: SUBJECTS_PAGE_SIZE,
    include: {
      teacher: { select: { name: true, email: true } },
      subjectDefinition: { include: { gradeLevel: { select: { code: true, name: true } } } },
      sectionAssignments: { where: { endedAt: null }, select: { section: { select: { id: true, name: true, academicYear: true } } } },
      _count: { select: { enrollments: true } },
    },
  });
  const rows = subjects.map(subject => ({
    definitionId: subject.subjectDefinitionId,
    gradeName: subject.subjectDefinition.gradeLevel.name,
    section: subject.sectionAssignments[0]?.section ?? null,
    year: subject.academicYear,
    id: subject.id,
    title: subject.title,
    description: subject.description,
    gradeLevel: subject.subjectDefinition.gradeLevel.code,
    published: subject.published,
    teacherId: subject.teacherId,
    teacherName: subject.teacher?.name ?? "Unassigned",
    teacherEmail: subject.teacher?.email ?? "",
    enrollmentCount: subject._count.enrollments,
  }));
  return { rows, total, page, pageCount };
}

export async function adminSubjects(): Promise<AdminSubjectRow[]> {
  const subjects = await prisma.subject.findMany({
    orderBy: [{ subjectDefinition: { gradeLevel: { sortOrder: "asc" } } }, { title: "asc" }],
    include: {
      teacher: { select: { name: true, email: true } },
      subjectDefinition: { include: { gradeLevel: { select: { code: true, name: true } } } },
      sectionAssignments: { where: { endedAt: null }, select: { section: { select: { id: true, name: true, academicYear: true } } } },
      _count: { select: { enrollments: true } },
    },
  });
  return subjects.map(subject => ({
    definitionId: subject.subjectDefinitionId,
    gradeName: subject.subjectDefinition.gradeLevel.name,
    section: subject.sectionAssignments[0]?.section ?? null,
    year: subject.academicYear,
    id: subject.id,
    title: subject.title,
    description: subject.description,
    gradeLevel: subject.subjectDefinition.gradeLevel.code,
    published: subject.published,
    teacherId: subject.teacherId,
    teacherName: subject.teacher?.name ?? "Unassigned",
    teacherEmail: subject.teacher?.email ?? "",
    enrollmentCount: subject._count.enrollments,
  }));
}

/** Teachers eligible for subject assignment: effective teacher authority only. */
export async function approvedTeachers() {
  const teachers = await prisma.user.findMany({
    where: { role: "teacher" },
    select: { id: true, name: true, email: true, role: true, emailVerified: true, teacherReview: true, banned: true, banExpires: true },
    orderBy: { name: "asc" },
  });
  return teachers
    .filter(teacher => academicRoles(teacher).includes("teacher"))
    .map(({ id, name, email }) => ({ id, name, email }));
}
