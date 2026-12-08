import Link from "next/link";

import { AssessmentStatusBadge } from "@/components/lms/assessment-status-badge";
import {
  assessmentTypeLabel,
  dueHint,
  formatDateTime,
  formatScore
} from "@/lib/lms/format";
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
    <li className="flex flex-wrap items-center justify-between gap-2 border-b py-2">
      <div className="flex min-w-0 flex-col">
        <Link
          className="truncate font-medium underline-offset-4 hover:underline"
          href={href}
        >
          {assessment.title}
        </Link>
        <span className="text-muted-foreground text-xs">
          {assessmentTypeLabel(assessment.type)} · {assessment.maxScore} points
          · {dueHint(assessment.dueAt, now)}
          {assessment.acceptUntil
            ? ` · cutoff ${formatDateTime(assessment.acceptUntil)}`
            : ""}
        </span>
      </div>

      <div className="flex items-center gap-3">
        {assessment.displayStatus === "GRADED" && submission?.score !== null ? (
          <span className="tabular-nums text-xs">
            {formatScore(submission?.score ?? null, assessment.maxScore)}
          </span>
        ) : null}
        <AssessmentStatusBadge status={assessment.displayStatus} />
      </div>
    </li>
  );
}
