export type StoredStatus = "IN_PROGRESS" | "SUBMITTED" | "GRADED" | null;

export type DisplayStatus =
  | "NOT_STARTED"
  | "IN_PROGRESS"
  | "MISSED"
  | "OVERDUE"
  | "PENDING_GRADING"
  | "SUBMITTED_LATE"
  | "GRADED";

/**
 * Derive the student-facing status from the stored status, the due date, the
 * submission time and the current time. A null due date is always open: it can
 * never be missed, overdue or late.
 */
export function deriveDisplayStatus(input: {
  status: StoredStatus;
  dueAt: Date | null;
  submittedAt: Date | null;
  now: Date;
}): DisplayStatus {
  const { status, dueAt, submittedAt, now } = input;
  const pastDue = dueAt !== null && now > dueAt;

  if (status === "GRADED") {
    return "GRADED";
  }

  if (status === "SUBMITTED") {
    if (dueAt === null || submittedAt === null || submittedAt <= dueAt) {
      return "PENDING_GRADING";
    }
    return "SUBMITTED_LATE";
  }

  if (status === "IN_PROGRESS") {
    return pastDue ? "OVERDUE" : "IN_PROGRESS";
  }

  return pastDue ? "MISSED" : "NOT_STARTED";
}

export const DISPLAY_STATUS_LABELS: Record<DisplayStatus, string> = {
  NOT_STARTED: "Not started",
  IN_PROGRESS: "In progress",
  MISSED: "Missed",
  OVERDUE: "Overdue",
  PENDING_GRADING: "Pending grading",
  SUBMITTED_LATE: "Submitted late",
  GRADED: "Graded"
};

export function displayStatusLabel(status: DisplayStatus): string {
  return DISPLAY_STATUS_LABELS[status];
}

export type StatusBadgeVariant =
  | "default"
  | "secondary"
  | "destructive"
  | "outline"
  | "ghost";

export const DISPLAY_STATUS_BADGE: Record<DisplayStatus, StatusBadgeVariant> = {
  NOT_STARTED: "outline",
  IN_PROGRESS: "secondary",
  MISSED: "destructive",
  OVERDUE: "destructive",
  PENDING_GRADING: "default",
  SUBMITTED_LATE: "secondary",
  GRADED: "default"
};
