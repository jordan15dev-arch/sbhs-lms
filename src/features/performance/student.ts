import { countDueSoon } from "@/features/assessments/student-deadlines";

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
};

export type ContinueItem = {
  title: string;
  href: string;
  subject: string;
  module: number;
  completed: number;
  total: number;
};

export async function getStudentDashboard(studentId: string, now = new Date()) {
  const [enrollments, dueSoon] = await Promise.all([
    prisma.enrollment.findMany({
      where: { studentId, reviewStatus: "APPROVED" },
      orderBy: [{ enrolledAt: "desc" }, { id: "asc" }],
      select: {
        lessonProgress: { select: { lessonId: true, completedAt: true } },
        subject: { select: {
          id: true, title: true, subjectDefinition: { select: { gradeLevel: { select: { code: true } } } }, juniorHighWorkflow: true, teacher: { select: { name: true } },
          subjectTerms: { select: { term: true, finalizedAt: true } },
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
    countDueSoon(studentId, now)
  ]);
  let lessonsCompleted = 0;
  let continueItem: ContinueItem | null = null;
  let latestActivity = -1;
  const subjects: SubjectCardData[] = [];
  for (const { subject, lessonProgress } of enrollments) {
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
        title: lesson.title, subject: subject.title, module: moduleItem.position,
        completed: moduleCompleted, total: lessons.length,
        href: `/student/subjects/${subject.id}/modules/${moduleItem.id}/lessons/${lesson.id}`
      };
    }
    if (next && lastRead > latestActivity) {
      continueItem = next;
      latestActivity = lastRead;
    }
    subjects.push({
      id: subject.id, title: subject.title, gradeLevel: subject.subjectDefinition.gradeLevel.code, teacher: subject.teacher?.name ?? "Unassigned", term, next: next?.title,
      percent: total ? Math.round(100 * completed / total) : 0
    });
  }
  const averageCompletion = subjects.length
    ? Math.round(subjects.reduce((sum, item) => sum + item.percent, 0) / subjects.length) : 0;
  return { subjects, continueItem, stats: { enrolled: subjects.length, lessonsCompleted, averageCompletion, dueSoon } };
}
