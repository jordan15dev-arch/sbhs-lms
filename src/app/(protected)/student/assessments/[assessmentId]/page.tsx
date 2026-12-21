import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { AttachmentList } from "@/components/lms/student/attachment-list";
import { listStudentAttachments } from "@/lib/lms/attachment-queries";
import { ExamEligibilityPanel } from "@/components/lms/student/exam-eligibility-panel";
import { StartExamForm } from "@/components/lms/student/start-exam-form";
import { SubmissionForm } from "@/components/lms/student/submission-form";
import { beginExam } from "@/lib/lms/student-actions";
import { AssessmentStatusBadge } from "@/components/lms/assessment-status-badge";
import { Markdown } from "@/components/lms/markdown";
import { gradeColor } from "@/components/dashboard/grade-color";
import { gradeLevelLabel } from "@/lib/lms/grade-level";
import { allowsDemoDownloads, requireSession } from "@/lib/lms/access";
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

const panelClass =
  "flex flex-col gap-4 border-2 border-[var(--sign-line)] bg-[var(--sign-card)] p-4 sm:p-5";
const sectionTitleClass =
  "text-xl font-extrabold [font-family:var(--font-display)]";
const sectionDescClass = "text-sm text-[var(--sign-muted)]";
const signLinkClass =
  "inline-flex min-h-11 items-center font-bold text-[var(--sign-fg)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sign-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sign-card)]";
const chipClass =
  "inline-flex min-h-7 items-center border-2 border-[var(--sign-line)] px-2.5 text-xs font-extrabold uppercase tracking-wide text-[var(--sign-fg)]";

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
  // Exam attachments follow the same disclosure rule as the instructions
  // body (EXM-02): designated exams reveal them only once eligible/started.
  const showAttachments =
    !data.eligibility || (!data.eligibility.reason && Boolean(submission));
  const attachments = showAttachments
    ? await listStudentAttachments({ kind: "assessment", id: assessmentId }, allowsDemoDownloads(session.data))
    : [];

  return (
    <main id="main-content" className="flex flex-col gap-5">
      <header className="flex flex-col gap-4">
        <div className="flex items-start gap-4">
          <div
            aria-hidden
            className={`flex size-16 shrink-0 flex-col items-center justify-center gap-0.5 sm:size-20 ${gradeColor(subject.gradeLevel).tileClass}`}
          >
            <span className="text-xs font-extrabold uppercase tracking-wide opacity-80">
              Grade
            </span>
            <span className="text-2xl font-black leading-none [font-family:var(--font-display)] sm:text-3xl">
              {subject.gradeLevel.replace(/^GRADE_/, "")}
            </span>
          </div>
          <div className="min-w-0">
            <h1 className="text-3xl font-extrabold leading-tight [font-family:var(--font-display)] sm:text-4xl">
              {assessment.title}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className={chipClass}>
                {assessmentTypeLabel(assessment.type)}
              </span>
              <span className={chipClass}>
                {assessmentScopeLabel(assessment.scope)}
              </span>
              {assessment.slotKind ? (
                <span className={chipClass}>
                  {componentLabels[assessment.slotKind]}
                  {assessment.requiredForExam ? " · Required for exam" : ""}
                </span>
              ) : null}
              <AssessmentStatusBadge status={status} />
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <p className="text-sm text-[var(--sign-muted)]">
            <Link
              className={signLinkClass}
              href={`/student/subjects/${subject.id}?term=${term}`}
            >
              {subject.title} · {termLabel(term)}
            </Link>{" "}
            · {gradeLevelLabel(subject.gradeLevel)}
          </p>
          <p className="text-sm text-[var(--sign-muted)]">{dueLine}</p>
          <p className="text-sm text-[var(--sign-muted)]">{lastAcceptedLine}</p>
        </div>
      </header>

      {data.eligibility && !submission ? (
        <section aria-label="Exam readiness" className={panelClass}>
          <h2 className={sectionTitleClass}>Exam readiness</h2>
          <ExamEligibilityPanel
            eligibility={data.eligibility}
            subjectId={subject.id}
          />
        </section>
      ) : null}
      {assessment.instructions ? (
        <section aria-label="Instructions" className={panelClass}>
          <h2 className={sectionTitleClass}>Instructions</h2>
          <Markdown>{assessment.instructions}</Markdown>
        </section>
      ) : null}

      {attachments.length > 0 ? (
        <section aria-label="Attachments" className={panelClass}>
          <div className="flex flex-col gap-1.5">
            <h2 className={sectionTitleClass}>Attachments</h2>
            <p className={sectionDescClass}>Files your teacher attached to this assessment.</p>
          </div>
          <AttachmentList attachments={attachments} />
        </section>
      ) : null}

      <section aria-label="Your work" className={panelClass}>
        <div className="flex flex-col gap-1.5">
          <h2 className={sectionTitleClass}>Your work</h2>
          <p className={sectionDescClass}>
            {submission?.submittedAt
              ? `Submitted ${formatDateTime(submission.submittedAt)}`
              : "Nothing submitted yet."}
          </p>
        </div>
        <div className="flex flex-col gap-4">
          {graded && submission ? (
            <div className="flex flex-col gap-2">
              <p className="text-4xl font-extrabold tabular-nums [font-family:var(--font-display)]">
                {formatScore(submission.score, assessment.maxScore)}
              </p>
              {submission.feedback ? (
                <div className="flex flex-col gap-1">
                  <span className="text-xs text-[var(--sign-muted)]">
                    Feedback
                  </span>
                  <p className="whitespace-pre-wrap text-sm">
                    {submission.feedback}
                  </p>
                </div>
              ) : (
                <p className="text-sm text-[var(--sign-muted)]">
                  No feedback yet.
                </p>
              )}
              <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <Link
                  href={`/student/subjects/${subject.id}?term=${term}`}
                  className={signLinkClass}
                >
                  Back to {subject.title}
                </Link>
                <Link href="/student/calendar" className={signLinkClass}>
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
                  className="inline-block max-w-full font-bold break-all underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sign-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sign-card)]"
                  href={submission.linkUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  {submission.linkUrl}
                </a>
              ) : null}
              <p className="text-sm text-[var(--sign-muted)]">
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
                  className={signLinkClass}
                >
                  Back to {subject.title}
                </Link>
                {submitted ? (
                  <Link href="/student/calendar" className={signLinkClass}>
                    View deadlines
                  </Link>
                ) : null}
                <Link href="/student/help" className={signLinkClass}>
                  Help
                </Link>
              </p>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
