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
    <li className="flex flex-wrap items-center justify-between gap-2 border-b py-2">
      <div className="flex min-w-0 flex-col">
        <Link
          className="truncate font-medium underline-offset-4 hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          href={href}
        >
          {assessment.title}
        </Link>
        <span className="text-muted-foreground text-xs">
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
          <span className="tabular-nums text-xs">
            {formatScore(submission?.score ?? null, assessment.maxScore)}
          </span>
        ) : null}
        <AssessmentStatusBadge status={assessment.displayStatus} />
      </div>
    </li>
  );
}
