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
      <p className="text-muted-foreground text-sm">
        No submissions yet. Students appear here once they save or submit work.
      </p>
    );
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Student</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Submitted</TableHead>
          <TableHead>Answer</TableHead>
          <TableHead>Score</TableHead>
          <TableHead>Grade</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {submissions.map((submission) => (
          <TableRow key={submission.id}>
            <TableCell>
              <div>{submission.studentName}</div>
              <div className="text-muted-foreground">
                {submission.studentEmail}
              </div>
            </TableCell>
            <TableCell>
              <AssessmentStatusBadge status={submission.displayStatus} />
            </TableCell>
            <TableCell>{formatDateTime(submission.submittedAt)}</TableCell>
            <TableCell className="max-w-56">
              {submission.content ? (
                <p className="line-clamp-4 whitespace-pre-wrap">
                  {submission.content}
                </p>
              ) : null}
              {submission.linkUrl ? (
                <a
                  className="block truncate underline underline-offset-4"
                  href={submission.linkUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  {submission.linkUrl}
                </a>
              ) : null}
              {!submission.content && !submission.linkUrl ? "—" : null}
            </TableCell>
            <TableCell>
              {submission.status === "GRADED"
                ? formatScore(submission.score, maxScore)
                : "—"}
            </TableCell>
            <TableCell>
              {finalized || readOnly ? (
                submission.feedback ? (
                  <p className="max-w-56 whitespace-pre-wrap">
                    {submission.feedback}
                  </p>
                ) : (
                  "—"
                )
              ) : submission.status === "IN_PROGRESS" ? (
                <span className="text-muted-foreground text-xs">Draft</span>
              ) : (
                <div className="min-w-44">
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
