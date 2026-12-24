import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

import { AssessmentStatusBadge } from "@/components/lms/assessment-status-badge";
import { formatDateTime, formatScore } from "@/lib/lms/format";
import type { FormAction } from "@/lib/lms/action-result";
import type { TeacherSubmissionRow } from "@/lib/lms/teacher-queries";

import { GradeForm } from "./grade-form";

export function SubmissionsTable({
  submissions,
  maxScore,
  action,
  finalized,
  readOnly = false
}: {
  submissions: TeacherSubmissionRow[];
  maxScore: number;
  action: FormAction;
  finalized: boolean;
  /** Academic Oversight: show grades as text, never grading controls. */
  readOnly?: boolean;
}) {
  if (submissions.length === 0) {
    return (
      <p className="text-sm text-[var(--ov-muted)]">
        No submissions yet. Students appear here once they save or submit work.
      </p>
    );
  }

  return (
    <Table className="text-sm">
      <TableHeader>
        <TableRow className="bg-[var(--ov-tint)] text-[var(--ov-tint-fg)] hover:bg-[var(--ov-tint)]">
          <TableHead className="h-11 px-3 font-bold">Student</TableHead>
          <TableHead className="h-11 px-3 font-bold">Status</TableHead>
          <TableHead className="h-11 px-3 font-bold">Submitted</TableHead>
          <TableHead className="h-11 px-3 font-bold">Answer</TableHead>
          <TableHead className="h-11 px-3 font-bold">Score</TableHead>
          <TableHead className="h-11 px-3 font-bold">Grade</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {submissions.map((submission) => (
          <TableRow key={submission.id}>
            <TableCell className="px-3 py-2.5">
              <div className="font-bold">{submission.studentName}</div>
              <div className="text-xs text-[var(--ov-muted)]">
                {submission.studentEmail}
              </div>
            </TableCell>
            <TableCell className="px-3 py-2.5">
              <AssessmentStatusBadge status={submission.displayStatus} />
            </TableCell>
            <TableCell className="px-3 py-2.5 tabular-nums">
              {formatDateTime(submission.submittedAt)}
            </TableCell>
            <TableCell className="max-w-56 px-3 py-2.5 whitespace-normal">
              {submission.content ? (
                <p className="line-clamp-4 whitespace-pre-wrap">
                  {submission.content}
                </p>
              ) : null}
              {submission.linkUrl ? (
                <a
                  className="inline-block max-w-full font-bold break-all underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ov-card)]"
                  href={submission.linkUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  {submission.linkUrl}
                </a>
              ) : null}
              {!submission.content && !submission.linkUrl ? "—" : null}
            </TableCell>
            <TableCell className="px-3 py-2.5">
              {submission.status === "GRADED" ? (
                <span className="text-base font-extrabold tabular-nums">
                  {formatScore(submission.score, maxScore)}
                </span>
              ) : (
                "—"
              )}
            </TableCell>
            <TableCell className="px-3 py-2.5">
              {finalized || readOnly ? (
                submission.feedback ? (
                  <p className="max-w-56 whitespace-pre-wrap">
                    {submission.feedback}
                  </p>
                ) : (
                  "—"
                )
              ) : submission.status === "IN_PROGRESS" ? (
                <span className="text-xs text-[var(--ov-muted)]">Draft</span>
              ) : (
                <div className="min-w-48">
                  <GradeForm
                    action={action}
                    submissionId={submission.id}
                    score={submission.score}
                    feedback={submission.feedback}
                    maxScore={maxScore}
                  />
                </div>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
