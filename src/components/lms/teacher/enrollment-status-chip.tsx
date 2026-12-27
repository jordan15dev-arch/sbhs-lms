import {
  BanIcon,
  CircleCheck,
  CircleXIcon,
  Clock,
  type LucideIcon
} from "lucide-react";
import type { ReactNode } from "react";

import type { ReviewStatus } from "@/generated/prisma/client";

/**
 * Enrollment status chip (Teacher Students list + detail): status is carried
 * by icon + text + colour together, never colour alone. Approved (check,
 * emerald), Pending (clock, amber wash), Rejected (x, red), Revoked (ban,
 * dashed neutral — lifecycle withdrawal, distinct from rejection).
 */
const STATUS_META: Record<ReviewStatus, { icon: LucideIcon; className: string }> = {
  APPROVED: {
    icon: CircleCheck,
    className: "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
  },
  PENDING: {
    icon: Clock,
    className: "bg-[var(--ov-amber-bg)] text-[var(--ov-amber-fg)]"
  },
  REJECTED: {
    icon: CircleXIcon,
    className: "bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200"
  },
  REVOKED: {
    icon: BanIcon,
    className:
      "border border-dashed border-zinc-400 text-zinc-600 dark:border-zinc-500 dark:text-zinc-300"
  }
};

export function EnrollmentStatusChip({
  status,
  children
}: {
  status: ReviewStatus;
  children: ReactNode;
}) {
  const Icon = STATUS_META[status].icon;
  return (
    <span
      className={`inline-flex min-h-7 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${STATUS_META[status].className}`}
    >
      <Icon size={13} aria-hidden className="shrink-0" />
      {children}
    </span>
  );
}

/** Display context for an offering chip: title · section · Draft · year. */
export function subjectChipLabel(subject: {
  title: string;
  sectionName: string | null;
  published: boolean;
  academicYear: string | null;
}) {
  return [
    subject.title,
    subject.sectionName,
    subject.published ? null : "Draft",
    subject.academicYear
  ]
    .filter(Boolean)
    .join(" · ");
}
