import { redirect } from "next/navigation";
import { connection } from "next/server";

import { SubmissionForm } from "@/components/lms/student/submission-form";
import { WorkflowForm } from "@/components/lms/workflow-form";
import { beginExam } from "@/lib/lms/student-actions";
import { AssessmentStatusBadge } from "@/components/lms/assessment-status-badge";
import { Markdown } from "@/components/lms/markdown";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import { requireSession } from "@/lib/lms/access";
import { isSubmissionWindowClosed } from "@/lib/lms/deadline";
import {
  assessmentScopeLabel,
  assessmentTypeLabel,
  formatDateTime,
  formatScore
} from "@/lib/lms/format";
import { getStudentAssessmentPage } from "@/lib/lms/student-queries";
import { termLabel } from "@/lib/lms/terms";

import { saveDraft, submitAssessment } from "./actions";

export const instant = false;

/** One assessment for a student: instructions, status, and the answer form. */
export default async function StudentAssessmentPage({
  params
}: {
  params: Promise<{ assessmentId: string }>;
}) {
  await connection();

  const { assessmentId } = await params;

  const session = await requireSession(["student"]);

  if (!session.ok) {
    redirect(`/auth/sign-in?redirectTo=/dashboard/student/assessments/${assessmentId}`);
  }

  const data = await getStudentAssessmentPage(
    session.data.user.id,
    assessmentId
  );

  if (!data) {
    redirect("/dashboard/student/subjects");
  }

  const { assessment, subject, term, finalized } = data;
  const submission = assessment.submission;
  const status = assessment.displayStatus;
  const now = new Date();

  const graded = status === "GRADED";
  const submitted =
    submission?.status === "SUBMITTED" || submission?.status === "GRADED";
  const closed = isSubmissionWindowClosed(
    { dueAt: assessment.dueAt, acceptUntil: assessment.acceptUntil },
    now
  );
  // A confirmed submission is final: the form only exists before the first
  // successful turn-in, so retries cannot rewrite stored answers or grades.
  const canStart = data.eligibility && !data.eligibility.reason && !submission;
  const canEdit = !finalized && !graded && !submitted && !closed && !data.eligibility?.reason && !canStart;

  return (
    <section className="flex flex-col gap-5">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-medium">{assessment.title}</h2>
          <Badge variant="outline">{assessmentTypeLabel(assessment.type)}</Badge>
          <Badge variant="outline">
            {assessmentScopeLabel(assessment.scope)}
          </Badge>
          <AssessmentStatusBadge status={status} />
        </div>
        <p className="text-sm text-muted-foreground">
          <a
            className="underline underline-offset-4"
            href={`/dashboard/student/subjects/${subject.id}?term=${term}`}
          >
            {subject.title} · {termLabel(term)}
          </a>
        </p>
        <p className="text-sm text-muted-foreground">
          Due {formatDateTime(assessment.dueAt)} · max{" "}
          {assessment.maxScore} points
        </p>
        <p className="text-sm text-muted-foreground">
          {assessment.acceptUntil
            ? `Late work is accepted until ${formatDateTime(
                assessment.acceptUntil
              )}.`
            : "Late work is accepted until the term is finalized."}
        </p>
      </header>

      {data.eligibility?.opensAt && <p>Exam opens {formatDateTime(data.eligibility.opensAt)}</p>}
      {data.eligibility?.reason && <p>{data.eligibility.reason}</p>}
      {assessment.instructions ? (
        <Card>
          <CardHeader>
            <CardTitle>Instructions</CardTitle>
          </CardHeader>
          <CardContent>
            <Markdown>{assessment.instructions}</Markdown>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Your work</CardTitle>
          <CardDescription>
            {submission?.submittedAt
              ? `Submitted ${formatDateTime(submission.submittedAt)}`
              : "Nothing submitted yet."}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {graded && submission ? (
            <div className="flex flex-col gap-2">
              <p className="text-3xl tabular-nums">
                {formatScore(submission.score, assessment.maxScore)}
              </p>
              {submission.feedback ? (
                <div className="flex flex-col gap-1">
                  <span className="text-muted-foreground text-xs">Feedback</span>
                  <p className="whitespace-pre-wrap text-sm">
                    {submission.feedback}
                  </p>
                </div>
              ) : (
                <p className="text-muted-foreground text-sm">
                  No feedback yet.
                </p>
              )}
            </div>
          ) : canStart ? (
            <WorkflowForm action={beginExam} fields={{ assessmentId }} label="Start exam">
              Opening creates a draft. Only turning in your work uses the attempt.
            </WorkflowForm>
          ) : canEdit ? (
            <SubmissionForm
              assessmentId={assessment.id}
              saveDraftAction={saveDraft}
              submitFormAction={submitAssessment}
              initialContent={submission?.content ?? ""}
              initialLink={submission?.linkUrl ?? ""}
              allowDraft={!submitted}
            />
          ) : (
            <div className="flex flex-col gap-2">
              {submission?.content ? (
                <p className="whitespace-pre-wrap text-sm">
                  {submission.content}
                </p>
              ) : null}
              {submission?.linkUrl ? (
                <a
                  className="underline underline-offset-4"
                  href={submission.linkUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  {submission.linkUrl}
                </a>
              ) : null}
              <p className="text-muted-foreground text-sm">
                {finalized
                  ? "This term is finalized; your work is read-only."
                  : submitted
                    ? "This work has been turned in. The original answers, time and grade are kept."
                    : closed
                      ? "The submission window has closed."
                      : "Waiting to be graded."}
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
