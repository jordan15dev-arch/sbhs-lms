import type {
  AssessmentScope,
  AssessmentType
} from "@/src/generated/prisma/client";

import type { Category } from "./grades";

const dateTimeFormatter = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila",
  dateStyle: "medium",
  timeStyle: "short"
});

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium"
});

export function formatDateTime(date: Date | null): string {
  return date ? `${dateTimeFormatter.format(date)} Philippine Standard Time` : "—";
}

export function formatDate(date: Date | null): string {
  return date ? dateFormatter.format(date) : "—";
}

/** "Due in 3 days", "2 days overdue", "Always open". */
export function dueHint(dueAt: Date | null, now: Date): string {
  if (!dueAt) {
    return "Always open";
  }

  const diffMs = dueAt.getTime() - now.getTime();
  const dayMs = 24 * 60 * 60 * 1000;

  if (diffMs >= 0) {
    if (diffMs < 60 * 60 * 1000) {
      return "Due soon";
    }

    if (diffMs < dayMs) {
      const hours = Math.ceil(diffMs / (60 * 60 * 1000));
      return `Due in ${hours} hour${hours === 1 ? "" : "s"}`;
    }

    const days = Math.ceil(diffMs / dayMs);
    return `Due in ${days} day${days === 1 ? "" : "s"}`;
  }

  const overdueMs = Math.abs(diffMs);

  if (overdueMs < dayMs) {
    return "Overdue";
  }

  const days = Math.ceil(overdueMs / dayMs);
  return `${days} day${days === 1 ? "" : "s"} overdue`;
}

const TYPE_LABELS: Record<AssessmentType, string> = {
  ACTIVITY: "Activity",
  QUIZ: "Quiz",
  ASSIGNMENT: "Assignment",
  EXAM: "Exam"
};

const SCOPE_LABELS: Record<AssessmentScope, string> = {
  LESSON: "Lesson",
  MODULE: "Module",
  TERM: "Term"
};

export function assessmentTypeLabel(type: AssessmentType): string {
  return TYPE_LABELS[type];
}

export function assessmentScopeLabel(scope: AssessmentScope): string {
  return SCOPE_LABELS[scope];
}

const CATEGORY_LABELS: Record<Category, string> = {
  activities: "Activities",
  quizzes: "Quizzes",
  assignments: "Assignments",
  exam: "Exam"
};

export function categoryLabel(category: Category): string {
  return CATEGORY_LABELS[category];
}

/** Philippine Standard Time (UTC+8) for datetime-local, including milliseconds. */
export function toDateTimeLocalValue(date: Date | null): string {
  if (!date) {
    return "";
  }

  const manilaWallTime = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  return manilaWallTime.toISOString().slice(0, -1);
}

export function deadlineInputToUtc(local: string): string {
  return local ? new Date(`${local}+08:00`).toISOString() : "";
}

/** "8 / 10", "8 / 10 (80%)". */
export function formatScore(score: number | null, maxScore: number): string {
  if (score === null) {
    return "—";
  }

  const percent = maxScore > 0 ? (score / maxScore) * 100 : 0;
  return `${trimNumber(score)} / ${trimNumber(maxScore)} (${percent.toFixed(0)}%)`;
}

export function trimNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}
