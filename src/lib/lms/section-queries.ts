import type { PrismaClient, ReviewStatus } from "@/generated/prisma/client";
import { PAGE_SIZE } from "@/lib/lms/admin-queries";

type Db = PrismaClient;

export async function listGradeLevels(db: Db, includeArchived = false) {
  return db.gradeLevel.findMany({
    where: includeArchived ? {} : { archivedAt: null },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }]
  });
}

export async function listSubjectDefinitions(db: Db, gradeLevelId?: string) {
  return db.subjectDefinition.findMany({
    where: gradeLevelId ? { gradeLevelId } : {},
    include: {
      gradeLevel: { select: { id: true, code: true, name: true } },
      _count: { select: { offerings: true } }
    },
    orderBy: [{ gradeLevel: { sortOrder: "asc" } }, { title: "asc" }]
  });
}

export async function getGradeTemplate(db: Db, gradeLevelId: string) {
  return db.gradeSubjectTemplate.findMany({
    where: { gradeLevelId, endedAt: null },
    include: { subjectDefinition: { select: { id: true, title: true } } },
    orderBy: { subjectDefinitionId: "asc" }
  });
}

export async function listSections(
  db: Db,
  input: { gradeLevelId?: string; academicYear?: string; includeArchived?: boolean } = {}
) {
  const rows = await db.section.findMany({
    where: {
      ...(input.gradeLevelId ? { gradeLevelId: input.gradeLevelId } : {}),
      ...(input.academicYear ? { academicYear: input.academicYear } : {}),
      ...(input.includeArchived ? {} : { archivedAt: null })
    },
    include: {
      gradeLevel: { select: { id: true, code: true, name: true, sortOrder: true } },
      adviser: { select: { id: true, name: true } },
      assignments: {
        where: { endedAt: null },
        include: {
          subject: {
            select: {
              id: true, title: true, published: true, teacherId: true,
              teacher: { select: { name: true } }
            }
          }
        },
        orderBy: { subjectId: "asc" }
      },
      _count: { select: { memberships: { where: { endedAt: null } } } }
    },
    orderBy: [{ academicYear: "desc" }, { gradeLevel: { sortOrder: "asc" } },
      { number: { sort: "asc", nulls: "last" } }, { name: "asc" }]
  });
  return rows;
}

export async function getSectionDetail(db: Db, sectionId: string) {
  const [section, roster, requests] = await Promise.all([
    db.section.findUnique({
      where: { id: sectionId },
      include: {
        gradeLevel: { select: { id: true, code: true, name: true } },
        adviser: { select: { id: true, name: true } },
        assignments: {
          where: { endedAt: null },
          include: {
            subject: {
              select: {
                id: true, title: true, published: true, academicYear: true,
                teacher: { select: { id: true, name: true } }
              }
            }
          },
          orderBy: { subjectId: "asc" }
        }
      }
    }),
    db.studentSectionMembership.findMany({
      where: { sectionId },
      include: { student: { select: { id: true, name: true, email: true } } },
      orderBy: [{ endedAt: "asc" }, { assignedAt: "desc" }]
    }),
    db.sectionEnrollmentRequest.findMany({
      where: { sectionId },
      include: { student: { select: { id: true, name: true, email: true } } },
      orderBy: { requestedAt: "desc" },
      take: 50
    })
  ]);
  return section ? { section, roster, requests } : null;
}

/** Sections a student may request, with published offerings only (SEC-08). */
export async function listAvailableSectionsForStudent(db: Db) {
  return db.section.findMany({
    where: { archivedAt: null },
    include: {
      gradeLevel: { select: { id: true, code: true, name: true, sortOrder: true } },
      assignments: {
        where: { endedAt: null, subject: { published: true } },
        include: {
          subject: {
            select: { id: true, title: true, teacher: { select: { name: true } } }
          }
        },
        orderBy: { subjectId: "asc" }
      }
    },
    orderBy: [{ academicYear: "desc" }, { gradeLevel: { sortOrder: "asc" } }, { name: "asc" }]
  });
}

export {
  compareStudentSections,
  paginateStudentSections,
  sectionNumberKey,
  STUDENT_SECTIONS_PAGE_SIZE
} from "@/lib/lms/student-sections";
import { compareStudentSections, paginateStudentSections } from "@/lib/lms/student-sections";

/**
 * Paged, filterable sections for the student Sections page: active
 * (non-archived) sections with published offerings only (SEC-08), an
 * optional academic year / grade-level / free-text filter (name, number,
 * or adviser — mirroring the admin Sections search), numeric ordering,
 * and PAGE_SIZE pagination. The section set is bounded by the school's
 * sections per year, so filtering, numeric sorting, and slicing run over
 * the matched rows; `academicYear` resolves to null (all years) when the
 * requested year has no sections. `years` lists every available year,
 * newest first, for the year selector.
 */
export async function listStudentSectionsPage(
  db: Db,
  input: { academicYear?: string; gradeLevelId?: string; q?: string; page: number }
) {
  const years = (await db.section.findMany({
    where: { archivedAt: null },
    select: { academicYear: true },
    distinct: ["academicYear"]
  }))
    .map(row => row.academicYear)
    .sort()
    .reverse();
  const academicYear = input.academicYear && years.includes(input.academicYear)
    ? input.academicYear : null;
  const rows = await db.section.findMany({
    where: {
      archivedAt: null,
      ...(academicYear ? { academicYear } : {}),
      ...(input.gradeLevelId ? { gradeLevelId: input.gradeLevelId } : {})
    },
    include: {
      gradeLevel: { select: { id: true, code: true, name: true, sortOrder: true } },
      adviser: { select: { id: true, name: true } },
      assignments: {
        where: { endedAt: null, subject: { published: true } },
        include: {
          subject: {
            select: { id: true, title: true, teacher: { select: { name: true } } }
          }
        },
        orderBy: { subjectId: "asc" }
      }
    }
  });
  const query = input.q?.trim().toLowerCase() ?? "";
  const matching = query
    ? rows.filter(section =>
        section.name.toLowerCase().includes(query)
        || (section.number !== null && String(section.number).includes(query))
        || (section.adviser?.name.toLowerCase().includes(query) ?? false))
    : rows;
  matching.sort(compareStudentSections);
  return { ...paginateStudentSections(matching, input.page), years, academicYear };
}

export async function getStudentSectionState(db: Db, studentId: string) {
  const [membership, requests] = await Promise.all([
    db.studentSectionMembership.findFirst({
      where: { studentId, endedAt: null },
      include: { section: { include: { gradeLevel: { select: { id: true, code: true, name: true } } } } }
    }),
    db.sectionEnrollmentRequest.findMany({
      where: { studentId },
      include: { section: { select: { id: true, name: true, academicYear: true } } },
      orderBy: { requestedAt: "desc" },
      take: 10
    })
  ]);
  return { membership, requests };
}

export type SectionQueueStatus = ReviewStatus | "ALL";

/** Section-request queue for /admin/reviews (pending oldest-first by default). */
export async function sectionRequestQueue(
  db: Db,
  input: { page: number; status: SectionQueueStatus; q: string }
) {
  const search = input.q
    ? {
        OR: [
          { student: { OR: [{ name: { contains: input.q, mode: "insensitive" as const } }, { email: { contains: input.q, mode: "insensitive" as const } }] } },
          { section: { name: { contains: input.q, mode: "insensitive" as const } } }
        ]
      }
    : {};
  const countWhere = (s: ReviewStatus) => ({ AND: [search, { reviewStatus: s }] });
  const [pendingCount, approvedCount, rejectedCount, revokedCount, allCount] = await Promise.all([
    db.sectionEnrollmentRequest.count({ where: countWhere("PENDING") }),
    db.sectionEnrollmentRequest.count({ where: countWhere("APPROVED") }),
    db.sectionEnrollmentRequest.count({ where: countWhere("REJECTED") }),
    db.sectionEnrollmentRequest.count({ where: countWhere("REVOKED") }),
    db.sectionEnrollmentRequest.count({ where: search })
  ]);
  const counts: Record<SectionQueueStatus, number> = {
    PENDING: pendingCount, APPROVED: approvedCount, REJECTED: rejectedCount, REVOKED: revokedCount, ALL: allCount
  };
  const total = input.status === "ALL" ? allCount : counts[input.status];
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(input.page, pageCount);
  const rows = await db.sectionEnrollmentRequest.findMany({
    where: { AND: [search, ...(input.status === "ALL" ? [] : [{ reviewStatus: input.status }])] },
    include: {
      student: { select: { id: true, name: true, email: true,
        sectionMemberships: { where: { endedAt: null }, select: { sourceRequestId: true, section: { select: { name: true } } } }
      } },
      section: { select: { id: true, name: true, academicYear: true, gradeLevel: { select: { name: true } },
        assignments: { where: { endedAt: null }, select: { subject: { select: {
          id: true, title: true, published: true, teacher: { select: { name: true } }
        } } } }
      } }
    },
    orderBy: input.status === "PENDING" ? { requestedAt: "asc" } : { requestedAt: "desc" },
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE
  });
  const enrollments = await db.enrollment.findMany({
    where: { studentId: { in: rows.map(r => r.studentId) } },
    select: { studentId: true, subjectId: true, reviewStatus: true, source: true, sectionRequestId: true,
      subject: { select: { title: true, teacher: { select: { name: true } } } } }
  });
  const previews = rows.map(row => {
    const current = row.student.sectionMemberships[0];
    const own = enrollments.filter(e => e.studentId === row.studentId);
    const title = (s: {title: string; teacher: {name: string} | null}) => s.title + (s.teacher ? ` (${s.teacher.name})` : "");
    const changes = row.section.assignments.map(({ subject }) => {
      const status = own.find(e => e.subjectId === subject.id)?.reviewStatus;
      const action = status === "APPROVED" ? "Keep access" : status === "REJECTED" ? "Skip: rejected"
        : !subject.published ? "Skip: unpublished" : status === "REVOKED" ? "Restore"
        : status === "PENDING" ? "Approve pending" : "Enroll";
      return `${title(subject)} — ${action}`;
    });
    const active = current?.sourceRequestId === row.id;
    const losses = own.filter(e => e.reviewStatus === "APPROVED" && e.source === "SECTION_APPROVAL"
      && e.sectionRequestId === current?.sourceRequestId
      && (active || !row.section.assignments.some(a => a.subject.id === e.subjectId)));
    return { ...row, active, current: current?.section.name, preview: [
      ...(active ? [] : changes), ...losses.map(e => `${title(e.subject)} — Revoke`)
    ] };
  });
  return { rows: previews, total, page, pageCount };
}
