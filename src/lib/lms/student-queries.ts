// Server-only: queries Prisma directly. Import from server components only.

import { prisma } from "@/server/db/prisma";
import { curriculumProgress, examEligibility } from "./curriculum";
import { lockApprovedEnrollment, NotFoundError, SubjectAccessError, withTermTransaction } from "./term-write";
import type {
  Prisma,
  AssessmentScope,
  AssessmentType,
  ComponentKind,
  StoredSubmissionStatus
} from "@/generated/prisma/client";

import {
  deriveDisplayStatus,
  type DisplayStatus
} from "./assessment-status";
import {
  computeProvisional,
  type CategoryResult,
  type GradeResult,
  type Weights
} from "./grades";
import {
  currentTerm,
  isTermValue,
  TERM_ORDER,
  type TermValue
} from "./terms";

export const DEFAULT_WEIGHTS: Weights = {
  activities: 20,
  quizzes: 20,
  assignments: 30,
  exam: 30
};

export type TermView = {
  term: TermValue;
  id: string | null;
  weights: Weights;
  finalizedAt: Date | null;
};

export type StudentSubmission = {
  id: string;
  status: StoredSubmissionStatus;
  content: string | null;
  linkUrl: string | null;
  submittedAt: Date | null;
  score: number | null;
  feedback: string | null;
  gradedAt: Date | null;
};

export type StudentAssessment = {
  id: string;
  title: string;
  type: AssessmentType;
  scope: AssessmentScope;
  instructions: string | null;
  dueAt: Date | null;
  acceptUntil: Date | null;
  maxScore: number;
  displayStatus: DisplayStatus;
  submission: StudentSubmission | null;
  slotKind?: ComponentKind;
  requiredForExam?: boolean;
};

export type LessonSummary = {
  id: string;
  title: string;
  position: number;
  isRead: boolean;
  assessments: StudentAssessment[];
  slotKind?: ComponentKind;
  requiredForExam?: boolean;
};

export type ModuleView = {
  id: string;
  title: string;
  position: number;
  lessons: LessonSummary[];
  assessments: StudentAssessment[];
  requiredCompleted?: number;
  requiredTotal?: number;
};

type SlotView = { slotKind: ComponentKind; requiredForExam: boolean };

/** A published curriculum slot, surfaced to students as its kind label. */
function slotView(
  slot: { kind: ComponentKind; required: boolean } | undefined
): SlotView | Record<string, never> {
  return slot ? { slotKind: slot.kind, requiredForExam: slot.required } : {};
}

export type TermGradeView = {
  activitiesPct: number | null;
  quizzesPct: number | null;
  assignmentsPct: number | null;
  examPct: number | null;
  finalGrade: number;
  weights: Weights;
  finalizedAt: Date;
};

export type ScoreHistoryItem = {
  assessmentId: string;
  title: string;
  type: AssessmentType;
  score: number;
  maxScore: number;
  percent: number;
  feedback: string | null;
  submittedAt: Date | null;
  gradedAt: Date | null;
};

type SubjectTermRow = {
  id: string;
  term: TermValue;
  activitiesWeight: number;
  quizzesWeight: number;
  assignmentsWeight: number;
  examWeight: number;
  finalizedAt: Date | null;
};

export function weightsFromTerm(term: SubjectTermRow | null): Weights {
  if (!term) {
    return { ...DEFAULT_WEIGHTS };
  }

  return {
    activities: term.activitiesWeight,
    quizzes: term.quizzesWeight,
    assignments: term.assignmentsWeight,
    exam: term.examWeight
  };
}

export function buildTermViews(terms: SubjectTermRow[]): TermView[] {
  const byTerm = new Map(terms.map((row) => [row.term, row]));

  return TERM_ORDER.map((term) => {
    const row = byTerm.get(term);

    return {
      term,
      id: row?.id ?? null,
      weights: weightsFromTerm(row ?? null),
      finalizedAt: row?.finalizedAt ?? null
    };
  });
}

function parseWeights(value: unknown): Weights {
  if (typeof value !== "object" || value === null) {
    return { ...DEFAULT_WEIGHTS };
  }

  const record = value as Record<string, unknown>;
  const read = (key: keyof Weights) =>
    typeof record[key] === "number"
      ? (record[key] as number)
      : DEFAULT_WEIGHTS[key];

  return {
    activities: read("activities"),
    quizzes: read("quizzes"),
    assignments: read("assignments"),
    exam: read("exam")
  };
}

export function toTermGradeView(row: {
  activitiesPct: unknown;
  quizzesPct: unknown;
  assignmentsPct: unknown;
  examPct: unknown;
  finalGrade: unknown;
  weights: unknown;
  finalizedAt: Date;
}): TermGradeView {
  const decimalOrNull = (value: unknown) =>
    value === null || value === undefined ? null : Number(value);

  return {
    activitiesPct: decimalOrNull(row.activitiesPct),
    quizzesPct: decimalOrNull(row.quizzesPct),
    assignmentsPct: decimalOrNull(row.assignmentsPct),
    examPct: decimalOrNull(row.examPct),
    finalGrade: Number(row.finalGrade),
    weights: parseWeights(row.weights),
    finalizedAt: row.finalizedAt
  };
}

type AssessmentRow = {
  id: string;
  title: string;
  type: AssessmentType;
  scope: AssessmentScope;
  instructions?: string | null;
  dueAt: Date | null;
  acceptUntil: Date | null;
  maxScore: unknown;
  moduleId: string | null;
  lessonId: string | null;
  slots?: { kind: ComponentKind; published: boolean; required: boolean }[];
  submissions: {
    id: string;
    status: StoredSubmissionStatus;
    content: string | null;
    linkUrl: string | null;
    submittedAt: Date | null;
    score: unknown;
    feedback: string | null;
    gradedAt: Date | null;
  }[];
};

function toSubmissionView(row: AssessmentRow["submissions"][number]): StudentSubmission {
  return {
    id: row.id,
    status: row.status,
    content: row.content,
    linkUrl: row.linkUrl,
    submittedAt: row.submittedAt,
    score: row.score === null ? null : Number(row.score),
    feedback: row.feedback,
    gradedAt: row.gradedAt
  };
}

export function toAssessmentView(
  row: AssessmentRow,
  now: Date
): StudentAssessment {
  const submission = row.submissions[0]
    ? toSubmissionView(row.submissions[0])
    : null;

  return {
    id: row.id,
    title: row.title,
    type: row.type,
    scope: row.scope,
    instructions: row.instructions ?? null,
    dueAt: row.dueAt,
    acceptUntil: row.acceptUntil,
    maxScore: Number(row.maxScore),
    displayStatus: deriveDisplayStatus({
      status: submission?.status ?? null,
      dueAt: row.dueAt,
      submittedAt: submission?.submittedAt ?? null,
      now
    }),
    submission,
    ...slotView(row.slots?.find((slot) => slot.published))
  };
}

function toGradeInputs(
  assessments: { type: AssessmentType; maxScore: unknown; submissions: { status: StoredSubmissionStatus; score: unknown }[] }[]
) {
  return assessments.map((assessment) => {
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
  });
}

export type StudentSubjectPage = {
  curriculum: Awaited<ReturnType<typeof curriculumProgress>> | null;
  examEligibility: Awaited<ReturnType<typeof examEligibility>>;
  subject: {
    id: string;
    title: string;
    description: string | null;
    gradeLevel: string;
    teacherName: string;
    enrolledAt: Date;
  };
  terms: TermView[];
  selectedTerm: TermValue;
  selected: {
    id: string | null;
    finalizedAt: Date | null;
    finalized: boolean;
    weights: Weights;
  };
  grade: {
    provisional: GradeResult;
    final: TermGradeView | null;
  };
  modules: ModuleView[];
  termExam: StudentAssessment | null;
  scoreHistory: ScoreHistoryItem[];
};

/**
 * Everything the student subject page renders for one term. Missing
 * `SubjectTerm` rows are synthesized with the default weights; student reads
 * never create rows.
 */
export async function getStudentSubjectPage(
  studentId: string,
  subjectId: string,
  requestedTerm?: string
): Promise<StudentSubjectPage | null> {
  const enrollment = await prisma.enrollment.findUnique({
    where: { studentId_subjectId: { studentId, subjectId }, reviewStatus: "APPROVED" },
    include: {
      subject: { include: { teacher: { select: { name: true } }, subjectDefinition: { include: { gradeLevel: { select: { code: true } } } } } }
    }
  });

  if (!enrollment) {
    return null;
  }

  const subjectTerms = await prisma.subjectTerm.findMany({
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
  });

  const terms = buildTermViews(subjectTerms);
  const selectedTerm =
    requestedTerm && isTermValue(requestedTerm)
      ? requestedTerm
      : currentTerm(subjectTerms);

  const selectedRow = terms.find((row) => row.term === selectedTerm) ?? terms[0];
  const now = new Date();

  const [modules, assessments] = await Promise.all([
    prisma.module.findMany({
      where: { subjectId, term: selectedTerm },
      orderBy: { position: "asc" },
      select: {
        id: true,
        title: true,
        position: true,
        lessons: {
          orderBy: { position: "asc" },
          select: { id: true, title: true, position: true }
        },
        components: {
          select: {
            kind: true,
            published: true,
            required: true,
            lessonId: true,
            assessmentId: true
          }
        }
      }
    }),
    prisma.assessment.findMany({
      where: { subjectTerm: { subjectId, term: selectedTerm } },
      orderBy: [{ scope: "asc" }, { position: "asc" }],
      select: {
        id: true,
        title: true,
        type: true,
        scope: true,
        dueAt: true,
        acceptUntil: true,
        maxScore: true,
        moduleId: true,
        lessonId: true,
        slots: {
          select: { kind: true, published: true, required: true }
        },
        submissions: {
          where: { studentId },
          select: {
            id: true,
            status: true,
            content: true,
            linkUrl: true,
            submittedAt: true,
            score: true,
            feedback: true,
            gradedAt: true
          }
        }
      }
    })
  ]);

  const progress = await prisma.lessonProgress.findMany({
    where: { enrollmentId: enrollment.id },
    select: { lessonId: true }
  });
  const readIds = new Set(progress.map((row) => row.lessonId));

  const assessmentsByModule = new Map<string, StudentAssessment[]>();
  const assessmentsByLesson = new Map<string, StudentAssessment[]>();
  let termExam: StudentAssessment | null = null;

  for (const row of assessments) {
    const view = toAssessmentView(row, now);

    if (row.scope === "TERM") {
      termExam = view;
    } else if (row.lessonId) {
      const list = assessmentsByLesson.get(row.lessonId) ?? [];
      list.push(view);
      assessmentsByLesson.set(row.lessonId, list);
    } else if (row.moduleId) {
      const list = assessmentsByModule.get(row.moduleId) ?? [];
      list.push(view);
      assessmentsByModule.set(row.moduleId, list);
    }
  }

  const curriculum =
    enrollment.subject.juniorHighWorkflow && selectedRow.id
      ? await curriculumProgress(prisma, selectedRow.id, {
          id: enrollment.id,
          studentId
        })
      : null;

  const termExamRow =
    assessments.find((row) => row.scope === "TERM") ?? null;
  const examConfirmed =
    !!termExamRow?.submissions[0] &&
    termExamRow.submissions[0].status !== "IN_PROGRESS";
  const subjectExamEligibility =
    curriculum && selectedRow.id
      ? await examEligibility(
          prisma,
          termExamRow
            ? {
                subjectTermId: selectedRow.id,
                scope: termExamRow.scope,
                dueAt: termExamRow.dueAt,
                acceptUntil: termExamRow.acceptUntil
              }
            : {
                subjectTermId: selectedRow.id,
                scope: "TERM",
                dueAt: null,
                acceptUntil: null
              },
          { id: enrollment.id, studentId },
          examConfirmed,
          now
        )
      : null;

  const publishedSlotsByLesson = new Map<
    string,
    { kind: ComponentKind; required: boolean }
  >();
  for (const subjectModule of modules) {
    for (const component of subjectModule.components) {
      if (!component.published || !component.lessonId) continue;
      publishedSlotsByLesson.set(component.lessonId, {
        kind: component.kind,
        required: component.required
      });
    }
  }
  const requiredByPosition = new Map(
    (curriculum?.modules ?? []).map((m) => [m.position, m] as const)
  );

  const moduleViews: ModuleView[] = modules.map((module) => {
    const requiredModule = requiredByPosition.get(module.position);
    return {
      id: module.id,
      title: module.title,
      position: module.position,
      ...(requiredModule
        ? {
            requiredCompleted: requiredModule.components.filter(
              (c) => c.complete
            ).length,
            requiredTotal: requiredModule.components.length
          }
        : {}),
      assessments: assessmentsByModule.get(module.id) ?? [],
      lessons: module.lessons.map((lesson) => ({
        id: lesson.id,
        title: lesson.title,
        position: lesson.position,
        isRead: readIds.has(lesson.id),
        assessments: assessmentsByLesson.get(lesson.id) ?? [],
        ...slotView(publishedSlotsByLesson.get(lesson.id))
      }))
    };
  });

  const gradeInputs = toGradeInputs(assessments);
  const provisional = computeProvisional(gradeInputs, selectedRow.weights);

  let final: TermGradeView | null = null;

  if (selectedRow.finalizedAt && selectedRow.id) {
    const snapshot = await prisma.termGrade.findUnique({
      where: {
        subjectTermId_studentId: {
          subjectTermId: selectedRow.id,
          studentId
        }
      }
    });

    if (snapshot) {
      final = toTermGradeView(snapshot);
    }
  }

  const scoreHistory: ScoreHistoryItem[] = [];

  for (const assessment of assessments) {
    const submission = assessment.submissions[0];

    if (
      submission?.status === "GRADED" &&
      submission.score !== null &&
      submission.score !== undefined
    ) {
      const score = Number(submission.score);
      const maxScore = Number(assessment.maxScore);

      scoreHistory.push({
        assessmentId: assessment.id,
        title: assessment.title,
        type: assessment.type,
        score,
        maxScore,
        percent: maxScore > 0 ? (score / maxScore) * 100 : 0,
        feedback: submission.feedback,
        submittedAt: submission.submittedAt,
        gradedAt: submission.gradedAt
      });
    }
  }

  scoreHistory.sort(
    (a, b) => (b.gradedAt?.getTime() ?? 0) - (a.gradedAt?.getTime() ?? 0)
  );

  return {
    curriculum,
    examEligibility: subjectExamEligibility,
    subject: {
      id: enrollment.subject.id,
      title: enrollment.subject.title,
      description: enrollment.subject.description,
      gradeLevel: enrollment.subject.subjectDefinition.gradeLevel.code,
      teacherName: enrollment.subject.teacher?.name ?? "Unassigned",
      enrolledAt: enrollment.enrolledAt
    },
    terms,
    selectedTerm,
    selected: {
      id: selectedRow.id,
      finalizedAt: selectedRow.finalizedAt,
      finalized: selectedRow.finalizedAt !== null,
      weights: selectedRow.weights
    },
    grade: { provisional, final },
    modules: moduleViews,
    termExam,
    scoreHistory
  };
}

export type StudentModulePage = {
  subject: { id: string; title: string; gradeLevel: string };
  term: TermValue;
  finalized: boolean;
  module: ModuleView;
  moduleNav: {
    prev: { id: string; title: string; position: number } | null;
    next: { id: string; title: string; position: number } | null;
    index: number;
    total: number;
  };
};

export async function getStudentModulePage(
  studentId: string,
  subjectId: string,
  moduleId: string
): Promise<StudentModulePage | null> {
  const enrollment = await prisma.enrollment.findUnique({
    where: { studentId_subjectId: { studentId, subjectId }, reviewStatus: "APPROVED" },
    select: { id: true }
  });

  if (!enrollment) {
    return null;
  }

  const moduleRow = await prisma.module.findUnique({
    where: { id: moduleId },
    select: {
      id: true,
      title: true,
      position: true,
      term: true,
      subjectId: true,
      subject: { select: { id: true, title: true, subjectDefinition: { select: { gradeLevel: { select: { code: true } } } } } },
      lessons: {
        orderBy: { position: "asc" },
        select: { id: true, title: true, position: true }
      },
      components: {
        select: {
          kind: true,
          published: true,
          required: true,
          lessonId: true
        }
      }
    }
  });

  if (!moduleRow || moduleRow.subjectId !== subjectId) {
    return null;
  }

  const subjectTerm = await prisma.subjectTerm.findUnique({
    where: { subjectId_term: { subjectId, term: moduleRow.term } },
    select: { finalizedAt: true }
  });

  const now = new Date();
  const [assessments, progress] = await Promise.all([
    prisma.assessment.findMany({
      where: {
        subjectTerm: { subjectId, term: moduleRow.term },
        OR: [
          { moduleId: moduleRow.id },
          { lesson: { moduleId: moduleRow.id } }
        ]
      },
      orderBy: [{ scope: "asc" }, { position: "asc" }],
      select: {
        id: true,
        title: true,
        type: true,
        scope: true,
        dueAt: true,
        acceptUntil: true,
        maxScore: true,
        moduleId: true,
        lessonId: true,
        slots: {
          select: { kind: true, published: true, required: true }
        },
        submissions: {
          where: { studentId },
          select: {
            id: true,
            status: true,
            content: true,
            linkUrl: true,
            submittedAt: true,
            score: true,
            feedback: true,
            gradedAt: true
          }
        }
      }
    }),
    prisma.lessonProgress.findMany({
      where: { enrollmentId: enrollment.id },
      select: { lessonId: true }
    })
  ]);

  const readIds = new Set(progress.map((row) => row.lessonId));
  const moduleAssessments: StudentAssessment[] = [];
  const byLesson = new Map<string, StudentAssessment[]>();

  for (const row of assessments) {
    const view = toAssessmentView(row, now);

    if (row.lessonId) {
      const list = byLesson.get(row.lessonId) ?? [];
      list.push(view);
      byLesson.set(row.lessonId, list);
    } else if (row.moduleId === moduleRow.id) {
      moduleAssessments.push(view);
    }
  }

  const siblingModules = await prisma.module.findMany({
    where: { subjectId, term: moduleRow.term },
    orderBy: { position: "asc" },
    select: { id: true, title: true, position: true }
  });
  const moduleIndex = siblingModules.findIndex((m) => m.id === moduleRow.id);

  return {
    subject: { id: moduleRow.subject.id, title: moduleRow.subject.title, gradeLevel: moduleRow.subject.subjectDefinition.gradeLevel.code },
    term: moduleRow.term,
    finalized:
      subjectTerm?.finalizedAt !== null && subjectTerm?.finalizedAt !== undefined,
    module: {
      id: moduleRow.id,
      title: moduleRow.title,
      position: moduleRow.position,
      assessments: moduleAssessments,
      lessons: moduleRow.lessons.map((lesson) => ({
        id: lesson.id,
        title: lesson.title,
        position: lesson.position,
        isRead: readIds.has(lesson.id),
        assessments: byLesson.get(lesson.id) ?? [],
        ...slotView(
          moduleRow.components.find(
            (c) => c.published && c.lessonId === lesson.id
          )
        )
      }))
    },
    moduleNav: {
      prev: moduleIndex > 0 ? siblingModules[moduleIndex - 1] : null,
      next:
        moduleIndex >= 0 && moduleIndex < siblingModules.length - 1
          ? siblingModules[moduleIndex + 1]
          : null,
      index: moduleIndex,
      total: siblingModules.length
    }
  };
}

export type StudentLessonPage = {
  subject: { id: string; title: string; gradeLevel: string };
  module: { id: string; title: string; term: TermValue; position: number };
  lessonNav: {
    prev: { id: string; title: string; position: number } | null;
    next: { id: string; title: string; position: number } | null;
    index: number;
    total: number;
  };
  lesson: {
    id: string;
    title: string;
    position: number;
    content: string | null;
    slotKind?: ComponentKind;
    requiredForExam?: boolean;
  };
  finalized: boolean;
  isRead: boolean;
  assessments: StudentAssessment[];
};

export async function getStudentLessonPage(
  studentId: string,
  subjectId: string,
  moduleId: string,
  lessonId: string
): Promise<StudentLessonPage | null> {
  const enrollment = await prisma.enrollment.findUnique({
    where: { studentId_subjectId: { studentId, subjectId }, reviewStatus: "APPROVED" },
    select: { id: true }
  });

  if (!enrollment) {
    return null;
  }

  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    select: {
      id: true,
      title: true,
      position: true,
      content: true,
      moduleId: true,
      slots: {
        select: { kind: true, published: true, required: true }
      },
      module: {
        select: {
          id: true,
          title: true,
          position: true,
          term: true,
          subjectId: true,
          subject: { select: { id: true, title: true, subjectDefinition: { select: { gradeLevel: { select: { code: true } } } } } }
        }
      }
    }
  });

  if (
    !lesson ||
    lesson.moduleId !== moduleId ||
    lesson.module.subjectId !== subjectId
  ) {
    return null;
  }

  const [subjectTerm, assessments, progress, moduleLessons] = await Promise.all([
    prisma.subjectTerm.findUnique({
      where: {
        subjectId_term: {
          subjectId,
          term: lesson.module.term
        }
      },
      select: { finalizedAt: true }
    }),
    prisma.assessment.findMany({
      where: { lessonId },
      orderBy: { position: "asc" },
      select: {
        id: true,
        title: true,
        type: true,
        scope: true,
        dueAt: true,
        acceptUntil: true,
        maxScore: true,
        moduleId: true,
        lessonId: true,
        slots: {
          select: { kind: true, published: true, required: true }
        },
        submissions: {
          where: { studentId },
          select: {
            id: true,
            status: true,
            content: true,
            linkUrl: true,
            submittedAt: true,
            score: true,
            feedback: true,
            gradedAt: true
          }
        }
      }
    }),
    prisma.lessonProgress.findUnique({
      where: {
        enrollmentId_lessonId: {
          enrollmentId: enrollment.id,
          lessonId
        }
      },
      select: { id: true }
    }),
    prisma.lesson.findMany({
      where: { moduleId: lesson.moduleId },
      orderBy: { position: "asc" },
      select: { id: true, title: true, position: true }
    })
  ]);

  const now = new Date();
  const lessonIndex = moduleLessons.findIndex((l) => l.id === lessonId);

  return {
    subject: { id: lesson.module.subject.id, title: lesson.module.subject.title, gradeLevel: lesson.module.subject.subjectDefinition.gradeLevel.code },
    module: {
      id: lesson.module.id,
      title: lesson.module.title,
      term: lesson.module.term,
      position: lesson.module.position
    },
    lessonNav: {
      prev: lessonIndex > 0 ? moduleLessons[lessonIndex - 1] : null,
      next:
        lessonIndex >= 0 && lessonIndex < moduleLessons.length - 1
          ? moduleLessons[lessonIndex + 1]
          : null,
      index: lessonIndex,
      total: moduleLessons.length
    },
    lesson: {
      id: lesson.id,
      title: lesson.title,
      position: lesson.position,
      content: lesson.content,
      ...slotView(lesson.slots.find((slot) => slot.published))
    },
    finalized: Boolean(subjectTerm?.finalizedAt),
    isRead: Boolean(progress),
    assessments: assessments.map((row) => toAssessmentView(row, now))
  };
}

export type StudentAssessmentPage = {
  eligibility: Awaited<ReturnType<typeof examEligibility>>;
  assessment: StudentAssessment & {
    moduleId: string | null;
    lessonId: string | null;
    position: number;
  };
  subject: { id: string; title: string; gradeLevel: string };
  term: TermValue;
  finalized: boolean;
  finalizedAt: Date | null;
};

export async function getStudentAssessmentPage(
  studentId: string,
  assessmentId: string
): Promise<StudentAssessmentPage | null> {
  const target = await prisma.assessment.findUnique({ where: { id: assessmentId }, select: { subjectTermId: true } });
  if (!target) return null;
  try {
    return await withTermTransaction(target.subjectTermId, { id: studentId, kind: "student" }, async (tx, finalized, subjectId) => {
      const enrollment = await lockApprovedEnrollment(tx, studentId, subjectId);
      if (!enrollment) return null;
      return readAssessmentPage(tx, target.subjectTermId, assessmentId, studentId, enrollment.id, finalized);
    });
  } catch (error) {
    if (error instanceof SubjectAccessError || error instanceof NotFoundError) return null;
    throw error;
  }
}

async function readAssessmentPage(tx: Prisma.TransactionClient, subjectTermId: string, assessmentId: string,
  studentId: string, enrollmentId: string, finalized: boolean): Promise<StudentAssessmentPage | null> {
  const assessment = await tx.assessment.findUnique({
    where: { id: assessmentId },
    select: {
      id: true,
      title: true,
      type: true,
      scope: true,
      dueAt: true,
      acceptUntil: true,
      maxScore: true,
      position: true,
      moduleId: true,
      lessonId: true,
      slots: {
        select: { kind: true, published: true, required: true }
      },
      subjectTerm: {
        select: {
          term: true,
          finalizedAt: true,
          subject: { select: { id: true, title: true, subjectDefinition: { select: { gradeLevel: { select: { code: true } } } } } }
        }
      },
      submissions: {
        where: { studentId },
        select: {
          id: true,
          status: true,
          content: true,
          linkUrl: true,
          submittedAt: true,
          score: true,
          feedback: true,
          gradedAt: true
        }
      }
    }
  });

  if (!assessment) {
    return null;
  }

  const submission = assessment.submissions[0];
  const now = new Date();
  const eligibility = await examEligibility(tx, { ...assessment, subjectTermId }, { id: enrollmentId, studentId },
    !!submission && submission.status !== "IN_PROGRESS", now);
  // Listing queries never select instructions. Only an explicitly started,
  // still eligible exam can disclose its body, under the same locks.
  const body = !eligibility || (!eligibility.reason && submission)
    ? await tx.assessment.findUniqueOrThrow({ where: { id: assessmentId }, select: { instructions: true } })
    : null;

  return {
    eligibility,
    assessment: {
      ...toAssessmentView({ ...assessment, instructions: body?.instructions }, now),
      moduleId: assessment.moduleId,
      lessonId: assessment.lessonId,
      position: assessment.position
    },
    subject: { id: assessment.subjectTerm.subject.id, title: assessment.subjectTerm.subject.title, gradeLevel: assessment.subjectTerm.subject.subjectDefinition.gradeLevel.code },
    term: assessment.subjectTerm.term,
    finalized,
    finalizedAt: assessment.subjectTerm.finalizedAt
  };
}

export type CategoryBreakdown = Record<string, CategoryResult>;
