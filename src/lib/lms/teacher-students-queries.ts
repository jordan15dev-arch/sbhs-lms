// Server-only: queries Prisma directly. Import from server components only.
//
// Teacher Students (TST-01…05), Phase 1: scoped read queries behind
// /teacher/students and /teacher/students/[studentId]. Read-only — these
// functions never write (in particular they never call ensureSubjectTerm,
// which persists rows on teacher paths; missing term rows are synthesized
// via buildTermViews exactly like student reads).
//
// Scope rule (owner-approved 2026-12-26, OD-TST-1a/2a/3a/4a): a student is
// in scope iff they hold >= 1 enrollment (any ReviewStatus) in a subject the
// viewer teaches (Subject.teacherId = viewer); admins see all subjects as
// read-only Academic Oversight. Section is an attribute of the student's
// active membership (endedAt = null), never an inclusion condition, and a
// section adviser gains no access from advisership alone (SEC-24). Detail
// rows are sliced to viewer-scoped subjects only; an out-of-scope student
// returns null (the page renders NOT_FOUND, OD-TST-2a).

import { prisma } from "@/server/db/prisma";
import type {
  AssessmentType,
  Prisma,
  ReviewStatus
} from "@/generated/prisma/client";

import { deriveDisplayStatus, type DisplayStatus } from "./assessment-status";
import { curriculumProgress, examEligibility } from "./curriculum";
import { computeProvisional, type GradeResult } from "./grades";
import {
  buildTermViews,
  toTermGradeView,
  type TermGradeView,
  type TermView
} from "./student-queries";
import type { TermValue } from "./terms";

export const TEACHER_STUDENTS_PAGE_SIZE = 25;
export const UNASSIGNED_SECTION_FILTER = "unassigned";

export type TeacherStudentSort = "name" | "email" | "section" | "recent";

export type TeacherStudentsFilters = {
  /** Case-insensitive substring on student name/email. */
  q?: string;
  /** Section id, or "unassigned" for students with no active membership. */
  section?: string;
  /** Offering (Subject) id within the viewer's scope. */
  subjectId?: string;
  status?: ReviewStatus;
  /** GradeLevel id of the enrollment subject's definition. */
  gradeLevelId?: string;
  sort?: TeacherStudentSort;
  page?: number;
};

export type TeacherStudentSection = {
  id: string;
  name: string;
  number: number | null;
  academicYear: string;
  gradeLevel: { id: string; code: string; name: string; sortOrder: number };
};

export type TeacherStudentSubjectChip = {
  subjectId: string;
  title: string;
  published: boolean;
  gradeLevel: { id: string; code: string; name: string };
  /** Active section assignment of the offering, for display disambiguation. */
  sectionName: string | null;
  academicYear: string | null;
  status: ReviewStatus;
  enrolledAt: Date;
};

export type TeacherStudentRow = {
  student: { id: string; name: string; email: string };
  section: TeacherStudentSection | null;
  /** All viewer-scoped subjects the student is enrolled in (any status). */
  subjects: TeacherStudentSubjectChip[];
  awaitingGradingCount: number;
  mostRecentEnrolledAt: Date;
};

export type TeacherStudentsPage = {
  rows: TeacherStudentRow[];
  total: number;
  page: number;
  pageCount: number;
  /** Distinct active sections of scoped students (before other filters). */
  sections: TeacherStudentSection[];
  /** Normalized filters actually applied (unknown ids fall back to unset). */
  applied: {
    q: string;
    section?: string;
    subjectId?: string;
    gradeLevelId?: string;
    status?: ReviewStatus;
    sort: TeacherStudentSort;
  };
};

type CurriculumProgress = Awaited<ReturnType<typeof curriculumProgress>>;
type ExamEligibility = Awaited<ReturnType<typeof examEligibility>>;

export type TeacherStudentSubmission = {
  assessmentId: string;
  assessmentTitle: string;
  type: AssessmentType;
  term: TermValue;
  maxScore: number;
  status: "IN_PROGRESS" | "SUBMITTED" | "GRADED";
  displayStatus: DisplayStatus;
  score: number | null;
  feedback: string | null;
  submittedAt: Date | null;
  gradedAt: Date | null;
};

export type TeacherStudentTerm = TermView & {
  curriculum: CurriculumProgress | null;
  examEligibility: ExamEligibility;
  provisional: GradeResult;
  final: TermGradeView | null;
};

export type TeacherStudentDetailSubject = {
  subjectId: string;
  title: string;
  published: boolean;
  juniorHighWorkflow: boolean;
  sectionName: string | null;
  academicYear: string | null;
  gradeLevel: { id: string; code: string; name: string };
  enrollment: {
    id: string;
    status: ReviewStatus;
    enrolledAt: Date;
    source: "SECTION_APPROVAL" | "LEGACY_INDIVIDUAL";
  };
  /** Empty unless APPROVED — non-approved rows display status only (TST-03). */
  terms: TeacherStudentTerm[];
  /** Empty unless APPROVED; each row links to the assessment grading page. */
  submissions: TeacherStudentSubmission[];
};

export type TeacherStudentDetail = {
  student: { id: string; name: string; email: string };
  section: TeacherStudentSection | null;
  subjects: TeacherStudentDetailSubject[];
};

const REVIEW_STATUSES: readonly ReviewStatus[] = [
  "PENDING",
  "APPROVED",
  "REJECTED",
  "REVOKED"
];

const activeSectionSelect = {
  id: true,
  name: true,
  number: true,
  academicYear: true,
  gradeLevel: {
    select: { id: true, code: true, name: true, sortOrder: true }
  }
} as const;

function compareSections(a: TeacherStudentSection, b: TeacherStudentSection) {
  return (
    a.gradeLevel.sortOrder - b.gradeLevel.sortOrder ||
    b.academicYear.localeCompare(a.academicYear) ||
    (a.number ?? Number.MAX_SAFE_INTEGER) -
      (b.number ?? Number.MAX_SAFE_INTEGER) ||
    a.name.toLowerCase().localeCompare(b.name.toLowerCase()) ||
    a.id.localeCompare(b.id)
  );
}

function compareText(a: string, b: string) {
  return a.toLowerCase().localeCompare(b.toLowerCase());
}

/**
 * Unique-student roster for the viewer (TST-01/02). Students are deduped
 * across owned subjects; search/filter/sort/pagination are server-side via
 * validated params (unknown ids fall back to unset, page clamps). Progress
 * is deliberately not computed here (owner-approved §5.5: it lives on the
 * detail page, reused verbatim); awaiting-grading counts are one grouped
 * aggregate over the returned page only.
 */
export async function getTeacherStudents(
  viewerId: string,
  isAdmin: boolean,
  filters: TeacherStudentsFilters = {}
): Promise<TeacherStudentsPage> {
  const scope: Prisma.SubjectWhereInput = isAdmin ? {} : { teacherId: viewerId };
  const q = filters.q?.trim() ?? "";
  // LIKE wildcards in user input are literal (TST §8): escape for Postgres.
  const qLike = q.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
  const status = REVIEW_STATUSES.includes(filters.status as ReviewStatus)
    ? filters.status
    : undefined;
  const sort: TeacherStudentSort =
    filters.sort === "email" ||
    filters.sort === "section" ||
    filters.sort === "recent"
      ? filters.sort
      : "name";

  // Validate id filters against the viewer's scope / existing rows; unknown
  // ids fall back to "unset" rather than stranding the user (TST §8).
  const [subjectId, gradeLevelId, section] = await Promise.all([
    filters.subjectId
      ? prisma.subject
          .findFirst({ where: { id: filters.subjectId, ...scope }, select: { id: true } })
          .then((row) => row?.id)
      : undefined,
    filters.gradeLevelId
      ? prisma.gradeLevel
          .findUnique({ where: { id: filters.gradeLevelId }, select: { id: true } })
          .then((row) => row?.id)
      : undefined,
    filters.section === UNASSIGNED_SECTION_FILTER
      ? UNASSIGNED_SECTION_FILTER
      : filters.section
        ? prisma.section
            .findUnique({ where: { id: filters.section }, select: { id: true } })
            .then((row) => row?.id)
        : undefined
  ]);

  const subjectWhere: Prisma.SubjectWhereInput = {
    ...scope,
    ...(subjectId ? { id: subjectId } : {}),
    ...(gradeLevelId ? { subjectDefinition: { gradeLevelId } } : {})
  };

  const studentWhere: Prisma.UserWhereInput = {
    ...(q
      ? {
          OR: [
            { name: { contains: qLike, mode: "insensitive" as const } },
            { email: { contains: qLike, mode: "insensitive" as const } }
          ]
        }
      : {}),
    ...(section === UNASSIGNED_SECTION_FILTER
      ? { sectionMemberships: { none: { endedAt: null } } }
      : section
        ? { sectionMemberships: { some: { endedAt: null, sectionId: section } } }
        : {})
  };

  const [enrollments, memberships] = await Promise.all([
    prisma.enrollment.findMany({
      where: {
        ...(status ? { reviewStatus: status } : {}),
        subject: subjectWhere,
        student: studentWhere
      },
      orderBy: [{ subject: { title: "asc" } }, { enrolledAt: "asc" }, { id: "asc" }],
      select: {
        studentId: true,
        enrolledAt: true,
        reviewStatus: true,
        student: {
          select: {
            id: true,
            name: true,
            email: true,
            sectionMemberships: {
              where: { endedAt: null },
              take: 1,
              select: { section: { select: activeSectionSelect } }
            }
          }
        },
        subject: {
          select: {
            id: true,
            title: true,
            published: true,
            academicYear: true,
            sectionAssignments: {
              where: { endedAt: null },
              take: 1,
              select: { section: { select: { name: true } } }
            },
            subjectDefinition: {
              select: { gradeLevel: { select: { id: true, code: true, name: true } } }
            }
          }
        }
      }
    }),
    // Section filter options: distinct active sections among students with
    // any enrollment in viewer-scoped subjects, ignoring other filters.
    prisma.studentSectionMembership.findMany({
      where: {
        endedAt: null,
        student: { enrollments: { some: { subject: scope } } }
      },
      select: { section: { select: activeSectionSelect } }
    })
  ]);

  const sectionOptions = new Map<string, TeacherStudentSection>();
  for (const row of memberships) {
    if (!sectionOptions.has(row.section.id)) {
      sectionOptions.set(row.section.id, row.section);
    }
  }
  const sections = [...sectionOptions.values()].sort(compareSections);

  const byStudent = new Map<
    string,
    Omit<TeacherStudentRow, "awaitingGradingCount">
  >();
  for (const enrollment of enrollments) {
    let row = byStudent.get(enrollment.studentId);
    if (!row) {
      row = {
        student: {
          id: enrollment.student.id,
          name: enrollment.student.name,
          email: enrollment.student.email
        },
        section: enrollment.student.sectionMemberships[0]?.section ?? null,
        subjects: [],
        mostRecentEnrolledAt: enrollment.enrolledAt
      };
      byStudent.set(enrollment.studentId, row);
    }
    row.subjects.push({
      subjectId: enrollment.subject.id,
      title: enrollment.subject.title,
      published: enrollment.subject.published,
      gradeLevel: enrollment.subject.subjectDefinition.gradeLevel,
      sectionName: enrollment.subject.sectionAssignments[0]?.section.name ?? null,
      academicYear: enrollment.subject.academicYear,
      status: enrollment.reviewStatus,
      enrolledAt: enrollment.enrolledAt
    });
    if (enrollment.enrolledAt > row.mostRecentEnrolledAt) {
      row.mostRecentEnrolledAt = enrollment.enrolledAt;
    }
  }

  const all = [...byStudent.values()];
  type StudentRowDraft = Omit<TeacherStudentRow, "awaitingGradingCount">;
  const byNameThenId = (a: StudentRowDraft, b: StudentRowDraft) =>
    compareText(a.student.name, b.student.name) ||
    compareText(a.student.email, b.student.email) ||
    a.student.id.localeCompare(b.student.id);
  const comparators: Record<TeacherStudentSort, typeof byNameThenId> = {
    name: byNameThenId,
    email: (a, b) =>
      compareText(a.student.email, b.student.email) ||
      compareText(a.student.name, b.student.name) ||
      a.student.id.localeCompare(b.student.id),
    section: (a, b) => {
      if (!a.section && !b.section) return byNameThenId(a, b);
      if (!a.section) return 1;
      if (!b.section) return -1;
      return compareSections(a.section, b.section) || byNameThenId(a, b);
    },
    recent: (a, b) =>
      b.mostRecentEnrolledAt.getTime() - a.mostRecentEnrolledAt.getTime() ||
      byNameThenId(a, b)
  };
  all.sort(comparators[sort]);

  const total = all.length;
  const pageCount = Math.max(1, Math.ceil(total / TEACHER_STUDENTS_PAGE_SIZE));
  const requested =
    filters.page !== undefined &&
    Number.isInteger(filters.page) &&
    filters.page >= 1
      ? filters.page
      : 1;
  const page = Math.min(requested, pageCount);
  const pageRows = all.slice(
    (page - 1) * TEACHER_STUDENTS_PAGE_SIZE,
    page * TEACHER_STUDENTS_PAGE_SIZE
  );

  const pageIds = pageRows.map((row) => row.student.id);
  // Chips show the student's full viewer-scoped subject slice (every status
  // distinguished); enrollment-level filters above control inclusion/sort,
  // not which chips render. One batched query for the returned page only.
  const [awaiting, chipEnrollments] = await Promise.all([
    pageIds.length === 0
      ? []
      : prisma.submission.groupBy({
          by: ["studentId"],
          where: {
            studentId: { in: pageIds },
            status: "SUBMITTED",
            assessment: { subjectTerm: { subject: scope } }
          },
          _count: { _all: true }
        }),
    pageIds.length === 0
      ? []
      : prisma.enrollment.findMany({
          where: { studentId: { in: pageIds }, subject: scope },
          orderBy: [{ subject: { title: "asc" } }, { enrolledAt: "asc" }, { id: "asc" }],
          select: {
            studentId: true,
            enrolledAt: true,
            reviewStatus: true,
            subject: {
              select: {
                id: true,
                title: true,
                published: true,
                academicYear: true,
                sectionAssignments: {
                  where: { endedAt: null },
                  take: 1,
                  select: { section: { select: { name: true } } }
                },
                subjectDefinition: {
                  select: { gradeLevel: { select: { id: true, code: true, name: true } } }
                }
              }
            }
          }
        })
  ]);
  const chipsByStudent = new Map<string, TeacherStudentSubjectChip[]>();
  for (const enrollment of chipEnrollments) {
    const list = chipsByStudent.get(enrollment.studentId) ?? [];
    list.push({
      subjectId: enrollment.subject.id,
      title: enrollment.subject.title,
      published: enrollment.subject.published,
      gradeLevel: enrollment.subject.subjectDefinition.gradeLevel,
      sectionName: enrollment.subject.sectionAssignments[0]?.section.name ?? null,
      academicYear: enrollment.subject.academicYear,
      status: enrollment.reviewStatus,
      enrolledAt: enrollment.enrolledAt
    });
    chipsByStudent.set(enrollment.studentId, list);
  }
  const awaitingByStudent = new Map(
    awaiting.map((row) => [row.studentId, row._count._all])
  );

  return {
    rows: pageRows.map((row) => ({
      ...row,
      subjects: chipsByStudent.get(row.student.id) ?? row.subjects,
      awaitingGradingCount: awaitingByStudent.get(row.student.id) ?? 0
    })),
    total,
    page,
    pageCount,
    sections,
    applied: {
      q,
      section,
      subjectId,
      gradeLevelId,
      status,
      sort
    }
  };
}

/**
 * Per-student detail sliced to viewer-scoped subjects (TST-03/04). Returns
 * null when the student has no enrollment in scope (page renders
 * NOT_FOUND). Progress/eligibility/grades reuse the exact student-page
 * primitives and guards: curriculum only for juniorHighWorkflow subjects
 * with a real term row, provisional from graded submissions only, frozen
 * TermGrade snapshot when finalized. Non-APPROVED enrollments carry status
 * only — no fabricated progress.
 */
export async function getTeacherStudentDetail(
  viewerId: string,
  isAdmin: boolean,
  studentId: string
): Promise<TeacherStudentDetail | null> {
  const scope: Prisma.SubjectWhereInput = isAdmin ? {} : { teacherId: viewerId };

  const enrollments = await prisma.enrollment.findMany({
    where: { studentId, subject: scope },
    orderBy: [{ subject: { title: "asc" } }, { subjectId: "asc" }],
    select: {
      id: true,
      enrolledAt: true,
      reviewStatus: true,
      source: true,
      subject: {
        select: {
          id: true,
          title: true,
          published: true,
          juniorHighWorkflow: true,
          academicYear: true,
          sectionAssignments: {
            where: { endedAt: null },
            take: 1,
            select: { section: { select: { name: true } } }
          },
          subjectDefinition: {
            select: { gradeLevel: { select: { id: true, code: true, name: true } } }
          }
        }
      }
    }
  });
  if (enrollments.length === 0) return null;

  const student = await prisma.user.findUniqueOrThrow({
    where: { id: studentId },
    select: {
      id: true,
      name: true,
      email: true,
      sectionMemberships: {
        where: { endedAt: null },
        take: 1,
        select: { section: { select: activeSectionSelect } }
      }
    }
  });

  const now = new Date();
  const subjects: TeacherStudentDetailSubject[] = await Promise.all(
    enrollments.map(async (enrollment) => {
      const base: TeacherStudentDetailSubject = {
        subjectId: enrollment.subject.id,
        title: enrollment.subject.title,
        published: enrollment.subject.published,
        juniorHighWorkflow: enrollment.subject.juniorHighWorkflow,
        sectionName: enrollment.subject.sectionAssignments[0]?.section.name ?? null,
        academicYear: enrollment.subject.academicYear,
        gradeLevel: enrollment.subject.subjectDefinition.gradeLevel,
        enrollment: {
          id: enrollment.id,
          status: enrollment.reviewStatus,
          enrolledAt: enrollment.enrolledAt,
          source: enrollment.source
        },
        terms: [],
        submissions: []
      };
      if (enrollment.reviewStatus !== "APPROVED") return base;

      const subjectId = enrollment.subject.id;
      const [termRows, assessments] = await Promise.all([
        prisma.subjectTerm.findMany({
          where: { subjectId },
          select: {
            id: true,
            term: true,
            activitiesWeight: true,
            quizzesWeight: true,
            assignmentsWeight: true,
            examWeight: true,
            finalizedAt: true
          }
        }),
        prisma.assessment.findMany({
          where: { subjectTerm: { subjectId } },
          orderBy: [{ position: "asc" }, { id: "asc" }],
          select: {
            id: true,
            title: true,
            type: true,
            scope: true,
            dueAt: true,
            acceptUntil: true,
            maxScore: true,
            subjectTermId: true,
            subjectTerm: { select: { term: true } },
            submissions: {
              where: { studentId },
              select: {
                id: true,
                status: true,
                score: true,
                feedback: true,
                submittedAt: true,
                gradedAt: true
              }
            }
          }
        })
      ]);

      const byTerm = new Map<string, typeof assessments>();
      for (const assessment of assessments) {
        const list = byTerm.get(assessment.subjectTermId) ?? [];
        list.push(assessment);
        byTerm.set(assessment.subjectTermId, list);
      }

      const terms: TeacherStudentTerm[] = await Promise.all(
        buildTermViews(termRows).map(async (term) => {
          const termAssessments = term.id ? (byTerm.get(term.id) ?? []) : []
          const curriculum =
            term.id && enrollment.subject.juniorHighWorkflow
              ? await curriculumProgress(prisma, term.id, {
                  id: enrollment.id,
                  studentId
                })
              : null;

          const termExam =
            termAssessments.find((row) => row.scope === "TERM") ?? null;
          const examConfirmed =
            !!termExam?.submissions[0] &&
            termExam.submissions[0].status !== "IN_PROGRESS";
          const eligibility =
            curriculum && term.id
              ? await examEligibility(
                  prisma,
                  termExam
                    ? {
                        subjectTermId: term.id,
                        scope: termExam.scope,
                        dueAt: termExam.dueAt,
                        acceptUntil: termExam.acceptUntil
                      }
                    : {
                        subjectTermId: term.id,
                        scope: "TERM",
                        dueAt: null,
                        acceptUntil: null
                      },
                  { id: enrollment.id, studentId },
                  examConfirmed,
                  now
                )
              : null;

          const provisional = computeProvisional(
            termAssessments.map((assessment) => {
              const graded = assessment.submissions.find(
                (submission) => submission.status === "GRADED"
              );
              return {
                type: assessment.type,
                maxScore: Number(assessment.maxScore),
                score:
                  graded && graded.score !== null && graded.score !== undefined
                    ? Number(graded.score)
                    : null
              };
            }),
            term.weights
          );

          let final: TermGradeView | null = null;
          if (term.finalizedAt && term.id) {
            const snapshot = await prisma.termGrade.findUnique({
              where: {
                subjectTermId_studentId: {
                  subjectTermId: term.id,
                  studentId
                }
              }
            });
            if (snapshot) final = toTermGradeView(snapshot);
          }

          return { ...term, curriculum, examEligibility: eligibility, provisional, final };
        })
      );

      const submissions: TeacherStudentSubmission[] = assessments.flatMap(
        (assessment) =>
          assessment.submissions.map((submission) => ({
            assessmentId: assessment.id,
            assessmentTitle: assessment.title,
            type: assessment.type,
            term: assessment.subjectTerm.term,
            maxScore: Number(assessment.maxScore),
            status: submission.status,
            displayStatus: deriveDisplayStatus({
              status: submission.status,
              dueAt: assessment.dueAt,
              submittedAt: submission.submittedAt,
              now
            }),
            score:
              submission.score === null || submission.score === undefined
                ? null
                : Number(submission.score),
            feedback: submission.feedback,
            submittedAt: submission.submittedAt,
            gradedAt: submission.gradedAt
          }))
      );
      submissions.sort((a, b) => {
        const byTime =
          (b.submittedAt?.getTime() ?? -1) - (a.submittedAt?.getTime() ?? -1);
        return byTime || compareText(a.assessmentTitle, b.assessmentTitle);
      });

      return { ...base, terms, submissions };
    })
  );

  return {
    student: { id: student.id, name: student.name, email: student.email },
    section: student.sectionMemberships[0]?.section ?? null,
    subjects
  };
}
