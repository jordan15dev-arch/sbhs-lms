import type {
  AssessmentScope,
  AssessmentType
} from "@/generated/prisma/client";

import type { Category } from "./grades";

const dateTimeFormatter = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila",
  dateStyle: "medium",
  timeStyle: "short"
});

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium"
});

const manilaDateFormatter = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila",
  dateStyle: "medium"
});

export function formatDateTime(date: Date | null): string {
  if (!date || Number.isNaN(date.getTime())) return "—";
  return `${dateTimeFormatter.format(date)} Philippine Standard Time`;
}

export function formatDate(date: Date | null): string {
  return date ? dateFormatter.format(date) : "—";
}

function toValidDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Date-only display in Asia/Manila for Admin surfaces (F12). Accepts the
 * string dates returned by client data calls as well as Date objects;
 * null/missing/invalid values render as "—" instead of throwing.
 */
export function formatAdminDate(value: Date | string | null | undefined): string {
  const date = toValidDate(value);
  return date ? manilaDateFormatter.format(date) : "—";
}

/**
 * Exact date+time display in Asia/Manila, labelled Philippine Standard
 * Time, for values where precision matters (ban/session expiry, audit).
 */
export function formatAdminDateTime(value: Date | string | null | undefined): string {
  const date = toValidDate(value);
  return date ? `${dateTimeFormatter.format(date)} Philippine Standard Time` : "—";
}

const REVIEW_STATUS_LABELS: Record<string, string> = {
  PENDING: "Pending",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  REVOKED: "Revoked",
};

/**
 * Human label for a known review status. Unknown values pass through
 * unchanged rather than being dressed up as a plausible-sounding status.
 */
export function reviewStatusLabel(status: string): string {
  return REVIEW_STATUS_LABELS[status] ?? status;
}

const ROLE_LABELS: Record<string, string> = {
  student: "Student",
  teacher: "Teacher",
  admin: "Administrator",
};

/** Human label for a known role; unknown values pass through unchanged. */
export function roleLabel(role: string): string {
  return ROLE_LABELS[role] ?? role;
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
