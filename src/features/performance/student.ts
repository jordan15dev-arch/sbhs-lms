import { getDashboardDueItems } from "@/features/assessments/student-deadlines";

import { examEligibility } from "@/lib/lms/curriculum";
import { summarizeDueItems } from "@/lib/lms/due-summary";
import { getStudentSectionState } from "@/lib/lms/section-queries";
import { currentTerm } from "@/lib/lms/terms";
import { prisma } from "@/server/db/prisma";

export type SubjectCardData = {
  id: string;
  title: string;
  gradeLevel: string;
  teacher: string;
  term: ReturnType<typeof currentTerm>;
  next?: string;
  percent: number;
  /** Student-actionable exam readiness (critique F18), from the same
   * server-derived `examEligibility` the subject page uses; present
   * only when required components remain and the exam is otherwise set up. */
  examReadiness?: { completed: number; required: number } | null;
};

export type DashboardDueItem = {
  id: string;
  title: string;
  subject: string;
  dueAt: Date | null;
  acceptUntil: Date | null;
};

export type ContinueItem = {
  title: string;
  href: string;
  subject: string;
  gradeLevel: string;
  module: number;
  completed: number;
  total: number;
};

export async function getStudentDashboard(studentId: string, now = new Date()) {
  const [enrollments, dueItems, sectionState] = await Promise.all([
    prisma.enrollment.findMany({
      where: { studentId, reviewStatus: "APPROVED" },
      orderBy: [{ enrolledAt: "desc" }, { id: "asc" }],
      select: {
        id: true,
        lessonProgress: { select: { lessonId: true, completedAt: true } },
        subject: { select: {
          id: true, title: true, subjectDefinition: { select: { gradeLevel: { select: { code: true } } } }, juniorHighWorkflow: true, teacher: { select: { name: true } },
          subjectTerms: { select: { id: true, term: true, finalizedAt: true } },
          modules: {
            orderBy: [{ term: "asc" }, { position: "asc" }],
            select: {
              id: true, position: true, term: true,
              lessons: { orderBy: { position: "asc" }, select: { id: true, title: true } },
              components: {
                where: { published: true, required: true },
                select: { lessonId: true, assessment: { select: {
                  submissions: { where: { studentId, status: { in: ["SUBMITTED", "GRADED"] } }, select: { id: true } }
                } } }
              }
            }
          }
        } }
      }
    }),
    getDashboardDueItems(studentId, now),
    getStudentSectionState(prisma, studentId)
  ]);
  let lessonsCompleted = 0;
  let continueItem: ContinueItem | null = null;
  let latestActivity = -1;
  const dashboardTerm = enrollments[0]
    ? currentTerm(enrollments[0].subject.subjectTerms)
    : null;
  const annotated: {
    data: SubjectCardData;
    lastRead: number;
    index: number;
    eligibilityMeta: { enrollmentId: string; termId: string; subjectId: string } | null;
  }[] = [];
  for (const { id: enrollmentId, subject, lessonProgress } of enrollments) {
    const reads = new Map(lessonProgress.map(row => [row.lessonId, row.completedAt]));
    const term = currentTerm(subject.subjectTerms);
    const finalized = subject.subjectTerms.some(row => row.term === term && row.finalizedAt !== null);
    let completed = 0;
    let total = 0;
    let lastRead = 0;
    let next: ContinueItem | null = null;
    for (const moduleItem of subject.modules) {
      const requiredLessons = new Set(moduleItem.components.map(slot => slot.lessonId));
      const lessons = moduleItem.lessons.filter(lesson => !subject.juniorHighWorkflow || requiredLessons.has(lesson.id));
      const moduleCompleted = lessons.filter(lesson => reads.has(lesson.id)).length;
      lessonsCompleted += moduleCompleted;
      for (const lesson of lessons) {
        lastRead = Math.max(lastRead, reads.get(lesson.id)?.getTime() ?? 0);
      }
      if (moduleItem.term !== term) continue;
      if (subject.juniorHighWorkflow) {
        total += moduleItem.components.length;
        completed += moduleItem.components.filter(slot => slot.lessonId
          ? reads.has(slot.lessonId) : slot.assessment?.submissions.length).length;
      } else {
        total += lessons.length;
        completed += moduleCompleted;
      }
      const lesson = lessons.find(item => !reads.has(item.id));
      if (!finalized && !next && lesson) next = {
        title: lesson.title, subject: subject.title, gradeLevel: subject.subjectDefinition.gradeLevel.code, module: moduleItem.position,
        completed: moduleCompleted, total: lessons.length,
        href: `/student/subjects/${subject.id}/modules/${moduleItem.id}/lessons/${lesson.id}`
      };
    }
    if (next && lastRead > latestActivity) {
      continueItem = next;
      latestActivity = lastRead;
    }
    const termRow = subject.subjectTerms.find((row) => row.term === term) ?? null;
    annotated.push({
      data: {
        id: subject.id, title: subject.title, gradeLevel: subject.subjectDefinition.gradeLevel.code, teacher: subject.teacher?.name ?? "Unassigned", term, next: next?.title,
        percent: total ? Math.round(100 * completed / total) : 0,
      },
      lastRead,
      index: annotated.length,
      eligibilityMeta:
        subject.juniorHighWorkflow && termRow
          ? { enrollmentId, termId: termRow.id, subjectId: subject.id }
          : null,
    });
  }
  // Critique F16: most-recently-active subjects first (ties keep
  // enrollment order); the hero selection above is unchanged.
  annotated.sort((a, b) => b.lastRead - a.lastRead || a.index - b.index);
  const subjects = annotated.map((entry) => entry.data);
  // Critique F18: only the student-actionable eligibility branch
  // ("Not ready yet" — curriculum confirmed, components incomplete)
  // surfaces on the card; never implied from percent.
  const readinessBySubject = new Map<string, { completed: number; required: number }>();
  const metas = annotated.flatMap((entry) => (entry.eligibilityMeta ? [entry.eligibilityMeta] : []));
  if (metas.length > 0) {
    const examRows = await prisma.assessment.findMany({
      where: { subjectTermId: { in: metas.map((meta) => meta.termId) }, scope: "TERM" },
      select: {
        subjectTermId: true,
        dueAt: true,
        acceptUntil: true,
        submissions: { where: { studentId }, select: { status: true } },
      },
      orderBy: [{ subjectTermId: "asc" }, { id: "asc" }],
    });
    const examByTerm = new Map<string, (typeof examRows)[number]>();
    for (const row of examRows) {
      if (!examByTerm.has(row.subjectTermId)) examByTerm.set(row.subjectTermId, row);
    }
    const results = await Promise.all(
      metas.map(async (meta) => {
        const row = examByTerm.get(meta.termId);
        const confirmed =
          !!row?.submissions[0] && row.submissions[0].status !== "IN_PROGRESS";
        const eligibility = await examEligibility(
          prisma,
          {
            subjectTermId: meta.termId,
            scope: "TERM",
            dueAt: row?.dueAt ?? null,
            acceptUntil: row?.acceptUntil ?? null,
          },
          { id: meta.enrollmentId, studentId },
          confirmed,
          now,
        );
        return { subjectId: meta.subjectId, eligibility };
      }),
    );
    for (const { subjectId, eligibility } of results) {
      if (eligibility?.statusLabel === "Not ready yet") {
        readinessBySubject.set(subjectId, {
          completed: eligibility.completed,
          required: eligibility.required,
        });
      }
    }
    for (const subject of subjects) {
      subject.examReadiness = readinessBySubject.get(subject.id) ?? null;
    }
  }
  const averageCompletion = subjects.length
    ? Math.round(subjects.reduce((sum, item) => sum + item.percent, 0) / subjects.length) : 0;
  const dueSummary = summarizeDueItems(dueItems, now);
  const pending = sectionState.requests.find((request) => request.reviewStatus === "PENDING") ?? null;
  return {
    subjects,
    continueItem,
    currentTerm: dashboardTerm,
    pendingSection: pending
      ? {
          name: pending.section.name,
          academicYear: pending.section.academicYear,
          requestedAt: pending.requestedAt,
        }
      : null,
    stats: {
      enrolled: subjects.length,
      lessonsCompleted,
      averageCompletion,
      dueSoon: dueSummary.upcomingCount,
      overdue: dueSummary.overdueCount,
      dueItems: dueSummary.items
    }
  };
}
