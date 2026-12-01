// Server-only: queries Prisma directly. Import from server components only.

import { prisma } from "@/lib/prisma";

export type SubjectCardData = {
  id: string;
  title: string;
  teacherName: string;
  completed: number;
  total: number;
  percent: number;
};

export type ContinueItem = {
  subjectId: string;
  subjectTitle: string;
  lessonTitle: string;
  /** 1-based position of the lesson across the whole subject. */
  lessonNumber: number;
  total: number;
};

export type StudentDashboardData = {
  stats: {
    enrolled: number;
    lessonsCompleted: number;
    streakDays: number;
    averageCompletion: number;
  };
  subjects: SubjectCardData[];
  continueItem: ContinueItem | null;
};

/** Whole days on which the student completed at least one lesson. */
function completedDays(completedAt: Date[]): Set<string> {
  const days = new Set<string>();

  for (const date of completedAt) {
    // Local date key (YYYY-MM-DD) so the streak follows the student's day.
    days.add(
      `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
    );
  }

  return days;
}

/**
 * Consecutive days (ending today, or yesterday if nothing happened today)
 * on which at least one lesson was completed. 0 when the most recent
 * completion is older than that.
 */
function streakDays(days: Set<string>): number {
  const now = new Date();
  const key = (date: Date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

  const today = new Date(now);
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);

  let cursor: Date;
  if (days.has(key(today))) {
    cursor = today;
  } else if (days.has(key(yesterday))) {
    cursor = yesterday;
  } else {
    return 0;
  }

  let streak = 0;
  while (days.has(key(cursor))) {
    streak += 1;
    cursor = new Date(cursor);
    cursor.setDate(cursor.getDate() - 1);
  }

  return streak;
}

/**
 * Everything the student dashboard renders, from a single enrollment query.
 *
 * Progress is computed, never stored: completed lessons ÷ total lessons in
 * the subject.
 */
export async function getStudentDashboard(
  studentId: string
): Promise<StudentDashboardData> {
  const enrollments = await prisma.enrollment.findMany({
    where: { studentId },
    include: {
      subject: {
        include: {
          teacher: { select: { name: true } },
          modules: {
            orderBy: { position: "asc" },
            include: {
              lessons: {
                orderBy: { position: "asc" },
                select: { id: true, title: true }
              }
            }
          }
        }
      },
      lessonProgress: { select: { lessonId: true, completedAt: true } }
    },
    orderBy: { enrolledAt: "desc" }
  });

  const allCompletedAt: Date[] = [];
  const subjects: SubjectCardData[] = [];

  for (const enrollment of enrollments) {
    const lessons = enrollment.subject.modules.flatMap((m) => m.lessons);
    const completedIds = new Set(enrollment.lessonProgress.map((p) => p.lessonId));

    for (const progress of enrollment.lessonProgress) {
      allCompletedAt.push(progress.completedAt);
    }

    const completed = lessons.filter((l) => completedIds.has(l.id)).length;

    subjects.push({
      id: enrollment.subject.id,
      title: enrollment.subject.title,
      teacherName: enrollment.subject.teacher.name,
      completed,
      total: lessons.length,
      percent:
        lessons.length === 0
          ? 0
          : Math.round((completed / lessons.length) * 100)
    });
  }

  // "Continue where you left off": the first incomplete lesson of the most
  // recently active subject (falls back to the newest enrollment).
  let continueItem: ContinueItem | null = null;
  const withActivity = [...enrollments].sort((a, b) => {
    const lastA = a.lessonProgress.reduce(
      (max, p) => (p.completedAt > max ? p.completedAt : max),
      new Date(0)
    );
    const lastB = b.lessonProgress.reduce(
      (max, p) => (p.completedAt > max ? p.completedAt : max),
      new Date(0)
    );
    return lastB.getTime() - lastA.getTime();
  });

  for (const enrollment of withActivity) {
    const lessons = enrollment.subject.modules.flatMap((m) => m.lessons);
    const completedIds = new Set(
      enrollment.lessonProgress.map((p) => p.lessonId)
    );
    const index = lessons.findIndex((lesson) => !completedIds.has(lesson.id));

    if (index !== -1) {
      continueItem = {
        subjectId: enrollment.subject.id,
        subjectTitle: enrollment.subject.title,
        lessonTitle: lessons[index].title,
        lessonNumber: index + 1,
        total: lessons.length
      };
      break;
    }
  }

  const daySet = completedDays(allCompletedAt);
  const percents = subjects.map((subject) => subject.percent);

  return {
    stats: {
      enrolled: enrollments.length,
      lessonsCompleted: allCompletedAt.length,
      streakDays: streakDays(daySet),
      averageCompletion:
        percents.length === 0
          ? 0
          : Math.round(percents.reduce((sum, p) => sum + p, 0) / percents.length)
    },
    subjects,
    continueItem
  };
}
