import Link from "next/link";

import { AssessmentStatusBadge } from "@/components/lms/assessment-status-badge";
import {
  assessmentTypeLabel,
  dueHint,
  formatDateTime,
  formatScore
} from "@/lib/lms/format";
import { componentLabels } from "@/lib/lms/curriculum";
import type { StudentAssessment } from "@/lib/lms/student-queries";

/** One assessment line: title, meta, score and derived status. */
export function AssessmentRow({
  assessment,
  href,
  now
}: {
  assessment: StudentAssessment;
  href: string;
  now: Date;
}) {
  const submission = assessment.submission;

  return (
    <li className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ov-line)] py-2.5 last:border-b-0">
      <div className="flex min-w-0 flex-col">
        <Link
          className="inline-flex min-h-11 items-center truncate font-bold text-[var(--ov-accent-text)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ov-card)]"
          href={href}
        >
          {assessment.title}
        </Link>
        <span className="text-xs text-[var(--ov-muted)]">
          {assessmentTypeLabel(assessment.type)} · {assessment.maxScore} points
          · {dueHint(assessment.dueAt, now)}
          {assessment.acceptUntil
            ? ` · last accepted ${formatDateTime(assessment.acceptUntil)}`
            : ""}
          {assessment.slotKind
            ? ` · ${componentLabels[assessment.slotKind]}${assessment.requiredForExam ? " · Required for exam" : ""}`
            : ""}
        </span>
      </div>

      <div className="flex items-center gap-3">
        {assessment.displayStatus === "GRADED" && submission?.score !== null ? (
          <span className="text-xs font-bold tabular-nums text-[var(--ov-fg)]">
            {formatScore(submission?.score ?? null, assessment.maxScore)}
          </span>
        ) : null}
        <AssessmentStatusBadge status={assessment.displayStatus} />
      </div>
    </li>
  );
}
