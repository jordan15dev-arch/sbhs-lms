import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ExamEligibilityPanel } from "@/components/lms/student/exam-eligibility-panel";
import { StartExamForm } from "@/components/lms/student/start-exam-form";
import { SubmissionForm } from "@/components/lms/student/submission-form";
import { beginExam } from "@/lib/lms/student-actions";
import { AssessmentStatusBadge } from "@/components/lms/assessment-status-badge";
import { Markdown } from "@/components/lms/markdown";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader
} from "@/components/ui/card";
import { requireSession } from "@/lib/lms/access";
import { componentLabels } from "@/lib/lms/curriculum";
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

export const metadata = { title: "Assessment" };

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
    redirect(`/auth/sign-in?redirectTo=/student/assessments/${assessmentId}`);
  }

  const data = await getStudentAssessmentPage(
    session.data.user.id,
    assessmentId
  );

  if (!data) {
    redirect("/student/subjects?notice=unavailable");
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
  const dueLine = assessment.dueAt
    ? `Due ${formatDateTime(assessment.dueAt)} · max ${assessment.maxScore} points`
    : `No due date · Always open · max ${assessment.maxScore} points`;
  const lastAcceptedLine = assessment.acceptUntil
    ? assessment.dueAt
      ? `After the due date, work is marked late. Last accepted ${formatDateTime(assessment.acceptUntil)}.`
      : `Last accepted ${formatDateTime(assessment.acceptUntil)}.`
    : assessment.dueAt
      ? "After the due date, work is marked late. Accepted until the term is finalized."
      : "Accepted until the term is finalized.";

  return (
    <main id="main-content" className="flex flex-col gap-5">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-lg font-medium">{assessment.title}</h1>
          <Badge variant="outline">{assessmentTypeLabel(assessment.type)}</Badge>
          <Badge variant="outline">
            {assessmentScopeLabel(assessment.scope)}
          </Badge>
          {assessment.slotKind ? (
            <Badge variant="outline">
              {componentLabels[assessment.slotKind]}
              {assessment.requiredForExam ? " · Required for exam" : ""}
            </Badge>
          ) : null}
          <AssessmentStatusBadge status={status} />
        </div>
        <p className="text-sm text-muted-foreground">
          <Link
            className="underline underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            href={`/student/subjects/${subject.id}?term=${term}`}
          >
            {subject.title} · {termLabel(term)}
          </Link>
        </p>
        <p className="text-sm text-muted-foreground">{dueLine}</p>
        <p className="text-sm text-muted-foreground">{lastAcceptedLine}</p>
      </header>

      {data.eligibility && !submission ? (
        <Card>
          <CardHeader>
            <h2 className="font-heading text-sm font-medium">Exam readiness</h2>
          </CardHeader>
          <CardContent>
            <ExamEligibilityPanel
              eligibility={data.eligibility}
              subjectId={subject.id}
            />
          </CardContent>
        </Card>
      ) : null}
      {assessment.instructions ? (
        <Card>
          <CardHeader>
            <h2 className="font-heading text-sm font-medium">Instructions</h2>
          </CardHeader>
          <CardContent>
            <Markdown>{assessment.instructions}</Markdown>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <h2 className="font-heading text-sm font-medium">Your work</h2>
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
              <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <Link
                  href={`/student/subjects/${subject.id}?term=${term}`}
                  className="font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  Back to {subject.title}
                </Link>
                <Link
                  href="/student/calendar"
                  className="font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  View deadlines
                </Link>
              </p>
            </div>
          ) : canStart ? (
            <StartExamForm action={beginExam} assessmentId={assessment.id} />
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
                  className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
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
              <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <Link
                  href={`/student/subjects/${subject.id}?term=${term}`}
                  className="font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  Back to {subject.title}
                </Link>
                {submitted ? (
                  <Link
                    href="/student/calendar"
                    className="font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    View deadlines
                  </Link>
                ) : null}
                <Link
                  href="/student/help"
                  className="font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  Help
                </Link>
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
