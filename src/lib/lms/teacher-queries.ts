// Server-only: queries Prisma directly. Import from server components only.

import { prisma } from "@/server/db/prisma";
import type {
  AssessmentScope,
  AssessmentType,
  StoredSubmissionStatus
} from "@/generated/prisma/client";

import { deriveDisplayStatus, type DisplayStatus } from "./assessment-status";
import { currentTerm, TERM_ORDER, type TermValue } from "./terms";
import { buildTermViews, weightsFromTerm } from "./student-queries";
import type { Weights } from "./grades";
import { lockSubjectAccess } from "./term-write";
import { requireSubjectManager } from "./access";
import { hasAnyRole } from "../roles";

export type TeacherSubjectCard = {
  id: string;
  title: string;
  gradeLevel: string;
  published: boolean;
  currentTerm: TermValue;
  moduleCount: number;
  finalizedCount: number;
  pendingGrading: number;
  /** Approved enrollments in this subject (rows, not unique students). */
  studentCount: number;
};

export async function getTeacherDashboard(
  teacherId: string,
  isAdmin: boolean
): Promise<{ subjects: TeacherSubjectCard[] }> {
  const subjects = await prisma.subject.findMany({
    where: isAdmin ? {} : { teacherId },
    orderBy: { title: "asc" },
    select: {
      id: true,
      title: true,
      subjectDefinition: { select: { gradeLevel: { select: { code: true } } } },
      published: true,
      subjectTerms: { select: { term: true, finalizedAt: true } },
      modules: { select: { term: true } }
    }
  });

  const cards = await Promise.all(
    subjects.map(async (subject) => {
      const current = currentTerm(subject.subjectTerms);
      const [pendingGrading, studentCount] = await Promise.all([
        prisma.submission.count({
          where: {
            status: "SUBMITTED",
            assessment: { subjectTerm: { subjectId: subject.id } }
          }
        }),
        prisma.enrollment.count({
          where: { subjectId: subject.id, reviewStatus: "APPROVED" }
        })
      ]);

      return {
        id: subject.id,
        title: subject.title,
        gradeLevel: subject.subjectDefinition.gradeLevel.code,
        published: subject.published,
        currentTerm: current,
        moduleCount: subject.modules.filter(
          (module) => module.term === current
        ).length,
        finalizedCount: subject.subjectTerms.filter(
          (term) => term.finalizedAt !== null
        ).length,
        pendingGrading,
        studentCount
      } satisfies TeacherSubjectCard;
    })
  );

  return { subjects: cards };
}

export type TeacherPendingGrading = {
  submissionId: string;
  studentName: string;
  studentEmail: string;
  assessmentId: string;
  assessmentTitle: string;
  subjectId: string;
  subjectTitle: string;
  term: TermValue;
  submittedAt: Date | null;
};

/**
 * Oldest submitted-but-ungraded work in the subjects this account manages
 * (all subjects for admins, mirroring getTeacherDashboard). Read-only;
 * grading itself stays on the existing per-assessment pages/actions.
 */
export async function pendingGradingQueue(
  teacherId: string,
  isAdmin: boolean,
  take = 5
): Promise<TeacherPendingGrading[]> {
  const rows = await prisma.submission.findMany({
    where: {
      status: "SUBMITTED",
      assessment: {
        subjectTerm: { subject: isAdmin ? undefined : { teacherId } }
      }
    },
    orderBy: { submittedAt: "asc" },
    take,
    select: {
      id: true,
      submittedAt: true,
      student: { select: { name: true, email: true } },
      assessment: {
        select: {
          id: true,
          title: true,
          subjectTerm: {
            select: {
              term: true,
              subject: { select: { id: true, title: true } }
            }
          }
        }
      }
    }
  });

  return rows.map((row) => ({
    submissionId: row.id,
    studentName: row.student.name,
    studentEmail: row.student.email,
    assessmentId: row.assessment.id,
    assessmentTitle: row.assessment.title,
    subjectId: row.assessment.subjectTerm.subject.id,
    subjectTitle: row.assessment.subjectTerm.subject.title,
    term: row.assessment.subjectTerm.term,
    submittedAt: row.submittedAt
  }));
}

export type TeacherActivity = {
  kind: "SUBMITTED" | "GRADED";
  at: Date;
  studentName: string;
  assessmentTitle: string;
  subjectTitle: string;
  assessmentId: string;
};

/** Most recent submitted/graded work across managed subjects (newest first). */
export async function recentTeachingActivity(
  teacherId: string,
  isAdmin: boolean,
  take = 5
): Promise<TeacherActivity[]> {
  const subject = isAdmin ? undefined : { teacherId };
  const select = {
    submittedAt: true,
    gradedAt: true,
    student: { select: { name: true } },
    assessment: {
      select: {
        id: true,
        title: true,
        subjectTerm: { select: { subject: { select: { title: true } } } }
      }
    }
  } as const;
  const [submitted, graded] = await Promise.all([
    prisma.submission.findMany({
      where: { status: "SUBMITTED", assessment: { subjectTerm: { subject } } },
      orderBy: { submittedAt: "desc" },
      take,
      select
    }),
    prisma.submission.findMany({
      where: { status: "GRADED", assessment: { subjectTerm: { subject } } },
      orderBy: { gradedAt: "desc" },
      take,
      select
    })
  ]);

  return [
    ...submitted.flatMap((row) =>
      row.submittedAt
        ? [
            {
              kind: "SUBMITTED" as const,
              at: row.submittedAt,
              studentName: row.student.name,
              assessmentTitle: row.assessment.title,
              subjectTitle: row.assessment.subjectTerm.subject.title,
              assessmentId: row.assessment.id
            }
          ]
        : []
    ),
    ...graded.flatMap((row) =>
      row.gradedAt
        ? [
            {
              kind: "GRADED" as const,
              at: row.gradedAt,
              studentName: row.student.name,
              assessmentTitle: row.assessment.title,
              subjectTitle: row.assessment.subjectTerm.subject.title,
              assessmentId: row.assessment.id
            }
          ]
        : []
    )
  ]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, take);
}

export type TeacherNavContext = {
  moduleSubject: Record<string, { subjectId: string; term: TermValue }>;
  lessonModule: Record<string, string>;
  assessmentSubject: Record<string, { subjectId: string; term: TermValue }>;
};

/**
 * Id maps letting the Teacher shell derive subject/term context on nested
 * module, lesson, and assessment routes, whose URLs carry no subject
 * segment. Scoped exactly like the dashboard (owned subjects, or all for
 * admins). Read-only; fetched once per Teacher layout render (layouts
 * persist across soft navigations within the segment).
 */
export async function getTeacherNavContext(
  teacherId: string,
  isAdmin: boolean
): Promise<TeacherNavContext> {
  const subject = isAdmin ? undefined : { teacherId };
  const [modules, lessons, assessments] = await Promise.all([
    prisma.module.findMany({
      where: { subject },
      select: { id: true, subjectId: true, term: true }
    }),
    prisma.lesson.findMany({
      where: { module: { subject } },
      select: { id: true, moduleId: true }
    }),
    prisma.assessment.findMany({
      where: { subjectTerm: { subject } },
      select: {
        id: true,
        subjectTerm: { select: { subjectId: true, term: true } }
      }
    })
  ]);

  return {
    moduleSubject: Object.fromEntries(
      modules.map((row) => [row.id, { subjectId: row.subjectId, term: row.term }])
    ),
    lessonModule: Object.fromEntries(lessons.map((row) => [row.id, row.moduleId])),
    assessmentSubject: Object.fromEntries(
      assessments.map((row) => [
        row.id,
        { subjectId: row.subjectTerm.subjectId, term: row.subjectTerm.term }
      ])
    )
  };
}

export type SubjectTermRow = {
  id: string;
  subjectId: string;
  term: TermValue;
  activitiesWeight: number;
  quizzesWeight: number;
  assignmentsWeight: number;
  examWeight: number;
  finalizedAt: Date | null;
  finalizedById: string | null;
};

const subjectTermSelect = {
  id: true,
  subjectId: true,
  term: true,
  activitiesWeight: true,
  quizzesWeight: true,
  assignmentsWeight: true,
  examWeight: true,
  finalizedAt: true,
  finalizedById: true
} as const;

/**
 * Lazy backfill for teacher write paths; never call from student reads.
 * Administrator oversight reads are non-persisting (Option C, owner
 * decision): a missing legacy term row is synthesized with schema defaults
 * instead of being created by a read.
 */
export async function ensureSubjectTerm(
  subjectId: string,
  term: TermValue
): Promise<SubjectTermRow> {
  const query = { where: { subjectId_term: { subjectId, term } }, select: subjectTermSelect };
  const existing = await prisma.subjectTerm.findUnique(query);
  if (existing) return existing;
  const access = await requireSubjectManager(subjectId);
  if (!access.ok) throw new Error("Subject manager access required.");
  if (hasAnyRole(access.data.session.user.role, ["admin"])) {
    return {
      id: "", subjectId, term,
      activitiesWeight: 20, quizzesWeight: 20, assignmentsWeight: 30, examWeight: 30,
      finalizedAt: null, finalizedById: null
    };
  }
  return prisma.$transaction(async tx => {
    await lockSubjectAccess(tx, subjectId, { id: access.data.session.user.id, kind: "manager" });
    await tx.subjectTerm.createMany({ data: { subjectId, term }, skipDuplicates: true });
    return tx.subjectTerm.findUniqueOrThrow(query);
  });
}

export type TeacherAssessment = {
  id: string;
  title: string;
  type: AssessmentType;
  scope: AssessmentScope;
  instructions: string | null;
  dueAt: Date | null;
  acceptUntil: Date | null;
  maxScore: number;
  position: number;
  moduleId: string | null;
  lessonId: string | null;
  updatedAt: Date;
  submissionCount: number;
  pendingCount: number;
  gradedCount: number;
};

type AssessmentWithCounts = {
  id: string;
  title: string;
  type: AssessmentType;
  scope: AssessmentScope;
  instructions: string | null;
  dueAt: Date | null;
  acceptUntil: Date | null;
  maxScore: unknown;
  position: number;
  moduleId: string | null;
  lessonId: string | null;
  updatedAt: Date;
  submissions: { status: StoredSubmissionStatus }[];
};

function toTeacherAssessment(row: AssessmentWithCounts): TeacherAssessment {
  return {
    id: row.id,
    title: row.title,
    type: row.type,
    scope: row.scope,
    instructions: row.instructions,
    dueAt: row.dueAt,
    acceptUntil: row.acceptUntil,
    maxScore: Number(row.maxScore),
    position: row.position,
    moduleId: row.moduleId,
    lessonId: row.lessonId,
    updatedAt: row.updatedAt,
    submissionCount: row.submissions.length,
    pendingCount: row.submissions.filter((sub) => sub.status === "SUBMITTED")
      .length,
    gradedCount: row.submissions.filter((sub) => sub.status === "GRADED").length
  };
}

const assessmentSelect = {
  id: true,
  title: true,
  type: true,
  scope: true,
  instructions: true,
  dueAt: true,
  acceptUntil: true,
  maxScore: true,
  position: true,
  moduleId: true,
  lessonId: true,
  updatedAt: true,
  submissions: { select: { status: true } }
} as const;

export type TeacherTermPage = {
  subject: { id: string; title: string; teacherName: string; gradeLevel: string };
  term: TermValue;
  subjectTerm: SubjectTermRow;
  weights: Weights;
  finalized: boolean;
  terms: { term: TermValue; finalizedAt: Date | null }[];
  modules: {
    id: string;
    title: string;
    position: number;
    lessons: { id: string; title: string; position: number }[];
    assessments: TeacherAssessment[];
  }[];
  termExam: TeacherAssessment | null;
  pendingGrading: number;
  categoryCounts: Record<AssessmentType, number>;
  futureDueCount: number;
  assessmentCount: number;
};

export async function getTeacherTermPage(
  subjectId: string,
  term: TermValue
): Promise<TeacherTermPage | null> {
  const subject = await prisma.subject.findUnique({
    where: { id: subjectId },
    select: {
      id: true,
      title: true,
      subjectDefinition: { select: { gradeLevel: { select: { code: true } } } },
      teacher: { select: { name: true } },
      subjectTerms: { select: { term: true, finalizedAt: true } }
    }
  });

  if (!subject) {
    return null;
  }

  const subjectTerm = await ensureSubjectTerm(subjectId, term);

  const [modules, assessments] = await Promise.all([
    prisma.module.findMany({
      where: { subjectId, term },
      orderBy: { position: "asc" },
      select: {
        id: true,
        title: true,
        position: true,
        lessons: {
          orderBy: { position: "asc" },
          select: { id: true, title: true, position: true }
        }
      }
    }),
    prisma.assessment.findMany({
      where: { subjectTermId: subjectTerm.id },
      orderBy: [{ scope: "asc" }, { position: "asc" }],
      select: assessmentSelect
    })
  ]);

  const byModule = new Map<string, TeacherAssessment[]>();
  const byLesson = new Map<string, TeacherAssessment[]>();
  let termExam: TeacherAssessment | null = null;

  for (const row of assessments) {
    const view = toTeacherAssessment(row);

    if (row.scope === "TERM") {
      termExam = view;
    } else if (row.lessonId) {
      const list = byLesson.get(row.lessonId) ?? [];
      list.push(view);
      byLesson.set(row.lessonId, list);
    } else if (row.moduleId) {
      const list = byModule.get(row.moduleId) ?? [];
      list.push(view);
      byModule.set(row.moduleId, list);
    }
  }

  const categoryCounts: Record<AssessmentType, number> = {
    ACTIVITY: 0,
    QUIZ: 0,
    ASSIGNMENT: 0,
    EXAM: 0
  };

  let pendingGrading = 0;
  let futureDueCount = 0;
  const now = new Date();

  for (const row of assessments) {
    categoryCounts[row.type] += 1;
    pendingGrading += row.submissions.filter(
      (sub) => sub.status === "SUBMITTED"
    ).length;

    if (row.dueAt && row.dueAt > now) {
      futureDueCount += 1;
    }
  }

  return {
    subject: {
      id: subject.id,
      title: subject.title,
      teacherName: subject.teacher?.name ?? "Unassigned",
      gradeLevel: subject.subjectDefinition.gradeLevel.code
    },
    term,
    subjectTerm,
    weights: weightsFromTerm(subjectTerm),
    finalized: subjectTerm.finalizedAt !== null,
    terms: buildTermViews(
      subject.subjectTerms.map((row, index) => ({
        id: `${subject.id}-${row.term}-${index}`,
        term: row.term,
        activitiesWeight: 0,
        quizzesWeight: 0,
        assignmentsWeight: 0,
        examWeight: 0,
        finalizedAt: row.finalizedAt
      }))
    ).map((row) => ({ term: row.term, finalizedAt: row.finalizedAt })),
    modules: modules.map((module) => ({
      id: module.id,
      title: module.title,
      position: module.position,
      lessons: module.lessons.map((lesson) => ({
        ...lesson,
        assessments: byLesson.get(lesson.id) ?? []
      })),
      assessments: byModule.get(module.id) ?? []
    })),
    termExam,
    pendingGrading,
    categoryCounts,
    futureDueCount,
    assessmentCount: assessments.length
  };
}

export type TeacherModulePage = {
  subject: { id: string; title: string; gradeLevel: string };
  module: {
    id: string;
    title: string;
    position: number;
    term: TermValue;
    lessons: { id: string; title: string; position: number }[];
    assessments: TeacherAssessment[];
  };
  subjectTerm: SubjectTermRow;
  finalized: boolean;
};

export async function getTeacherModulePage(
  moduleId: string
): Promise<TeacherModulePage | null> {
  const moduleRow = await prisma.module.findUnique({
    where: { id: moduleId },
    select: {
      id: true,
      title: true,
      position: true,
      term: true,
      subject: { select: { id: true, title: true, subjectDefinition: { select: { gradeLevel: { select: { code: true } } } } } },
      lessons: {
        orderBy: { position: "asc" },
        select: { id: true, title: true, position: true }
      },
      assessments: {
        orderBy: { position: "asc" },
        select: assessmentSelect
      }
    }
  });

  if (!moduleRow) {
    return null;
  }

  const subjectTerm = await ensureSubjectTerm(
    moduleRow.subject.id,
    moduleRow.term
  );

  return {
    subject: { id: moduleRow.subject.id, title: moduleRow.subject.title, gradeLevel: moduleRow.subject.subjectDefinition.gradeLevel.code },
    module: {
      id: moduleRow.id,
      title: moduleRow.title,
      position: moduleRow.position,
      term: moduleRow.term,
      lessons: moduleRow.lessons,
      assessments: moduleRow.assessments.map(toTeacherAssessment)
    },
    subjectTerm,
    finalized: subjectTerm.finalizedAt !== null
  };
}

export type TeacherLessonPage = {
  subject: { id: string; title: string; gradeLevel: string };
  module: { id: string; title: string; term: TermValue };
  lesson: {
    id: string;
    title: string;
    position: number;
    content: string | null;
  };
  subjectTerm: SubjectTermRow;
  finalized: boolean;
  assessments: TeacherAssessment[];
};

export async function getTeacherLessonPage(
  lessonId: string
): Promise<TeacherLessonPage | null> {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    select: {
      id: true,
      title: true,
      position: true,
      content: true,
      module: {
        select: {
          id: true,
          title: true,
          term: true,
          subject: { select: { id: true, title: true, subjectDefinition: { select: { gradeLevel: { select: { code: true } } } } } }
        }
      },
      assessments: {
        orderBy: { position: "asc" },
        select: assessmentSelect
      }
    }
  });

  if (!lesson) {
    return null;
  }

  const subjectTerm = await ensureSubjectTerm(
    lesson.module.subject.id,
    lesson.module.term
  );

  return {
    subject: { id: lesson.module.subject.id, title: lesson.module.subject.title, gradeLevel: lesson.module.subject.subjectDefinition.gradeLevel.code },
    module: {
      id: lesson.module.id,
      title: lesson.module.title,
      term: lesson.module.term
    },
    lesson: {
      id: lesson.id,
      title: lesson.title,
      position: lesson.position,
      content: lesson.content
    },
    subjectTerm,
    finalized: subjectTerm.finalizedAt !== null,
    assessments: lesson.assessments.map(toTeacherAssessment)
  };
}

export type TeacherSubmissionRow = {
  id: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  status: StoredSubmissionStatus;
  displayStatus: DisplayStatus;
  content: string | null;
  linkUrl: string | null;
  submittedAt: Date | null;
  score: number | null;
  feedback: string | null;
  gradedAt: Date | null;
};

export type TeacherAssessmentPage = {
  subject: { id: string; title: string; gradeLevel: string };
  term: TermValue;
  subjectTerm: SubjectTermRow;
  finalized: boolean;
  assessment: {
    id: string;
    title: string;
    type: AssessmentType;
    scope: AssessmentScope;
    instructions: string | null;
    dueAt: Date | null;
    acceptUntil: Date | null;
    maxScore: number;
    updatedAt: Date;
    module: { id: string; title: string } | null;
    lesson: { id: string; title: string } | null;
  };
  submissions: TeacherSubmissionRow[];
  counts: {
    enrolled: number;
    submitted: number;
    graded: number;
    pending: number;
    notStarted: number;
  };
};

export async function getTeacherAssessmentPage(
  assessmentId: string
): Promise<TeacherAssessmentPage | null> {
  const assessment = await prisma.assessment.findUnique({
    where: { id: assessmentId },
    select: {
      id: true,
      title: true,
      type: true,
      scope: true,
      instructions: true,
      dueAt: true,
      acceptUntil: true,
      maxScore: true,
      updatedAt: true,
      subjectTerm: {
        select: {
          id: true,
          subjectId: true,
          term: true,
          activitiesWeight: true,
          quizzesWeight: true,
          assignmentsWeight: true,
          examWeight: true,
          finalizedAt: true,
          finalizedById: true,
          subject: { select: { id: true, title: true, subjectDefinition: { select: { gradeLevel: { select: { code: true } } } } } }
        }
      },
      module: { select: { id: true, title: true } },
      lesson: { select: { id: true, title: true } },
      submissions: {
        orderBy: { student: { name: "asc" } },
        select: {
          id: true,
          studentId: true,
          status: true,
          content: true,
          linkUrl: true,
          submittedAt: true,
          score: true,
          feedback: true,
          gradedAt: true,
          student: { select: { name: true, email: true } }
        }
      }
    }
  });

  if (!assessment) {
    return null;
  }

  const now = new Date();
  const enrolled = await prisma.enrollment.count({
    where: { subjectId: assessment.subjectTerm.subjectId, reviewStatus: "APPROVED" }
  });

  const submissions: TeacherSubmissionRow[] = assessment.submissions.map(
    (submission) => ({
      id: submission.id,
      studentId: submission.studentId,
      studentName: submission.student.name,
      studentEmail: submission.student.email,
      status: submission.status,
      displayStatus: deriveDisplayStatus({
        status: submission.status,
        dueAt: assessment.dueAt,
        submittedAt: submission.submittedAt,
        now
      }),
      content: submission.content,
      linkUrl: submission.linkUrl,
      submittedAt: submission.submittedAt,
      score:
        submission.score === null ? null : Number(submission.score),
      feedback: submission.feedback,
      gradedAt: submission.gradedAt
    })
  );

  return {
    subject: { id: assessment.subjectTerm.subject.id, title: assessment.subjectTerm.subject.title, gradeLevel: assessment.subjectTerm.subject.subjectDefinition.gradeLevel.code },
    term: assessment.subjectTerm.term,
    subjectTerm: {
      id: assessment.subjectTerm.id,
      subjectId: assessment.subjectTerm.subjectId,
      term: assessment.subjectTerm.term,
      activitiesWeight: assessment.subjectTerm.activitiesWeight,
      quizzesWeight: assessment.subjectTerm.quizzesWeight,
      assignmentsWeight: assessment.subjectTerm.assignmentsWeight,
      examWeight: assessment.subjectTerm.examWeight,
      finalizedAt: assessment.subjectTerm.finalizedAt,
      finalizedById: assessment.subjectTerm.finalizedById
    },
    finalized: assessment.subjectTerm.finalizedAt !== null,
    assessment: {
      id: assessment.id,
      title: assessment.title,
      type: assessment.type,
      scope: assessment.scope,
      instructions: assessment.instructions,
      dueAt: assessment.dueAt,
      acceptUntil: assessment.acceptUntil,
      maxScore: Number(assessment.maxScore),
      updatedAt: assessment.updatedAt,
      module: assessment.module,
      lesson: assessment.lesson
    },
    submissions,
    counts: {
      enrolled,
      submitted: submissions.filter((row) => row.status === "SUBMITTED")
        .length,
      graded: submissions.filter((row) => row.status === "GRADED").length,
      pending: submissions.filter((row) => row.status === "SUBMITTED").length,
      notStarted: Math.max(
        0,
        enrolled - submissions.filter((row) => row.status !== "IN_PROGRESS").length
      )
    }
  };
}

export { TERM_ORDER };
