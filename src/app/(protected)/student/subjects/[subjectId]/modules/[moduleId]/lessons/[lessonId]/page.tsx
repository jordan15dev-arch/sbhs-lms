import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { ArrowLeft, ArrowRight, ChevronRight } from "lucide-react";

import { AssessmentList } from "@/components/lms/student/assessment-list";
import { AttachmentList } from "@/components/lms/student/attachment-list";
import { listStudentAttachments } from "@/lib/lms/attachment-queries";
import { MarkReadButton } from "@/components/lms/student/mark-read-button";
import { Markdown } from "@/components/lms/markdown";
import { gradeColor } from "@/components/dashboard/grade-color";
import { gradeLevelLabel } from "@/lib/lms/grade-level";
import { allowsDemoDownloads, requireSession } from "@/lib/lms/access";
import { componentLabels } from "@/lib/lms/curriculum";
import { getStudentLessonPage } from "@/lib/lms/student-queries";
import { termLabel } from "@/lib/lms/terms";

export const metadata = { title: "Lesson" };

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
const finalizedChipClass =
  "inline-flex min-h-7 items-center bg-[var(--sign-panel)] px-2.5 text-xs font-extrabold uppercase tracking-wide text-[var(--sign-paper)]";

/** One lesson for a student: the Markdown material plus its assessments. */
export default async function StudentLessonPage({
  params
}: {
  params: Promise<{
    subjectId: string;
    moduleId: string;
    lessonId: string;
  }>;
}) {
  await connection();

  const { subjectId, moduleId, lessonId } = await params;

  const session = await requireSession(["student"]);

  if (!session.ok) {
    redirect(
      `/auth/sign-in?redirectTo=/student/subjects/${subjectId}/modules/${moduleId}/lessons/${lessonId}`
    );
  }

  const data = await getStudentLessonPage(
    session.data.user.id,
    subjectId,
    moduleId,
    lessonId
  );

  if (!data) {
    redirect(
      `/student/subjects/${subjectId}/modules/${moduleId}?notice=unavailable`
    );
  }

  const now = new Date();
  const attachments = await listStudentAttachments({ kind: "lesson", id: lessonId }, allowsDemoDownloads(session.data));

  return (
    <main id="main-content" className="flex flex-col gap-5">
      <header className="flex flex-col gap-4">
        <div className="flex items-start gap-4">
          <div
            aria-hidden
            className={`flex size-16 shrink-0 flex-col items-center justify-center gap-0.5 sm:size-20 ${gradeColor(data.subject.gradeLevel).tileClass}`}
          >
            <span className="text-xs font-extrabold uppercase tracking-wide opacity-80">
              Grade
            </span>
            <span className="text-2xl font-black leading-none [font-family:var(--font-display)] sm:text-3xl">
              {data.subject.gradeLevel.replace(/^GRADE_/, "")}
            </span>
          </div>
          <div className="min-w-0">
            <h1 className="text-3xl font-extrabold leading-tight [font-family:var(--font-display)] sm:text-4xl">
              {data.lesson.title}
            </h1>
            <p className="mt-1.5 text-sm text-[var(--sign-muted)]">
              {gradeLevelLabel(data.subject.gradeLevel)} ·{" "}
              {termLabel(data.module.term)}
            </p>
            {data.lesson.slotKind || data.finalized ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {data.lesson.slotKind ? (
                  <span className={chipClass}>
                    {componentLabels[data.lesson.slotKind]}
                    {data.lesson.requiredForExam ? " · Required for exam" : ""}
                  </span>
                ) : null}
                {data.finalized ? (
                  <span className={finalizedChipClass}>finalized</span>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm text-[var(--sign-muted)]">
            <li>
              <Link
                href={`/student/subjects/${subjectId}`}
                className={signLinkClass}
              >
                {data.subject.title}
              </Link>
            </li>
            <li aria-hidden="true">
              <ChevronRight size={14} aria-hidden />
            </li>
            <li>
              <Link
                href={`/student/subjects/${subjectId}/modules/${moduleId}`}
                className={signLinkClass}
              >
                {data.module.title}
              </Link>
            </li>
            <li aria-hidden="true">
              <ChevronRight size={14} aria-hidden />
            </li>
            <li>
              <span aria-current="page" className="text-[var(--sign-fg)]">
                {data.lesson.title}
              </span>
            </li>
          </ol>
        </nav>
      </header>

      <section aria-label="Material" className={panelClass}>
        <div className="flex flex-col gap-1.5">
          <h2 className={sectionTitleClass}>Material</h2>
          <p className={sectionDescClass}>
            {data.isRead
              ? "You have marked this lesson as read."
              : data.finalized
                ? "Not marked as read"
                : "Mark this lesson as read when you finish it."}
          </p>
        </div>
        <p className="text-sm text-[var(--sign-muted)]">
          Marking this lesson as read records your progress only — it does
          not submit any assessment. Turn in work from the assessments
          list.
        </p>
        {data.lesson.content ? (
          <Markdown>{data.lesson.content}</Markdown>
        ) : (
          <p className={sectionDescClass}>This lesson has no content yet.</p>
        )}
        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--sign-line)] pt-4">
          {data.finalized && !data.isRead ? (
            <span className="text-xs text-[var(--sign-muted)]">
              Not marked as read
            </span>
          ) : (
            <MarkReadButton
              lessonId={data.lesson.id}
              read={data.isRead}
              allowUndo={!data.finalized}
            />
          )}
        </div>
      </section>

      {attachments.length > 0 ? (
        <section aria-label="Attachments" className={panelClass}>
          <div className="flex flex-col gap-1.5">
            <h2 className={sectionTitleClass}>Attachments</h2>
            <p className={sectionDescClass}>Files your teacher attached to this lesson.</p>
          </div>
          <AttachmentList attachments={attachments} />
        </section>
      ) : null}

      <section aria-label="Lesson assessments" className={panelClass}>
        <div className="flex flex-col gap-1.5">
          <h2 className={sectionTitleClass}>Lesson assessments</h2>
          <p className={sectionDescClass}>
            {data.assessments.length} assessment
            {data.assessments.length === 1 ? "" : "s"}
          </p>
        </div>
        <AssessmentList
          assessments={data.assessments}
          now={now}
          emptyLabel="No lesson assessments yet."
        />
      </section>

      <nav
        aria-label="Lesson navigation"
        className="flex flex-wrap items-center justify-between gap-2"
      >
        {data.lessonNav.prev ? (
          <Link
            href={`/student/subjects/${subjectId}/modules/${moduleId}/lessons/${data.lessonNav.prev.id}`}
            className={`${signLinkClass} gap-1.5`}
          >
            <ArrowLeft size={16} aria-hidden /> Previous lesson
          </Link>
        ) : (
          <span aria-hidden="true" />
        )}
        <span className="text-xs tabular-nums text-[var(--sign-muted)]">
          Lesson {data.lessonNav.index + 1} of {data.lessonNav.total} · Module{" "}
          {data.module.position}
        </span>
        {data.lessonNav.next ? (
          <Link
            href={`/student/subjects/${subjectId}/modules/${moduleId}/lessons/${data.lessonNav.next.id}`}
            className={`${signLinkClass} gap-1.5`}
          >
            Next lesson <ArrowRight size={16} aria-hidden />
          </Link>
        ) : (
          <span aria-hidden="true" />
        )}
      </nav>
    </main>
  );
}
