import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { ArrowLeft, ArrowRight, ChevronRight } from "lucide-react";

import { AssessmentList } from "@/components/lms/student/assessment-list";
import { AttachmentList } from "@/components/lms/student/attachment-list";
import { listStudentAttachments } from "@/lib/lms/attachment-queries";
import { MarkReadButton } from "@/components/lms/student/mark-read-button";
import { Markdown } from "@/components/lms/markdown";
import { GradeBand } from "@/components/lms/student/grade-band";
import {
  canonChipOutlineClass,
  canonChipSolidClass,
  canonLinkClass,
  canonPanelClass,
  canonSectionDescClass,
  canonSectionTitleClass,
} from "@/components/sign/sign-classes";
import { gradeLevelLabel } from "@/lib/lms/grade-level";
import { allowsDemoDownloads, requireSession } from "@/lib/lms/access";
import { componentLabels } from "@/lib/lms/curriculum";
import { getStudentLessonPage } from "@/lib/lms/student-queries";
import { termLabel } from "@/lib/lms/terms";

export const metadata = { title: "Lesson" };

export const instant = false;

const panelClass = canonPanelClass;
const sectionTitleClass = canonSectionTitleClass;
const sectionDescClass = canonSectionDescClass;
const signLinkClass = canonLinkClass;
const chipClass = canonChipOutlineClass;
const finalizedChipClass = canonChipSolidClass;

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
        <section className="overflow-hidden rounded-xl border border-[var(--ov-line)] bg-[var(--ov-card)]">
          <GradeBand
            gradeLevel={data.subject.gradeLevel}
            label={`${gradeLevelLabel(data.subject.gradeLevel)} · ${termLabel(data.module.term)}`}
          />
          <div className="flex flex-col gap-2 p-4 sm:p-5">
            <h1 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
              {data.lesson.title}
            </h1>
            {data.lesson.slotKind || data.finalized ? (
              <div className="flex flex-wrap gap-1.5">
                {data.lesson.slotKind ? (
                  <span className={chipClass}>
                    {componentLabels[data.lesson.slotKind]}
                    {data.lesson.requiredForExam ? " · Required for exam" : ""}
                  </span>
                ) : null}
                {data.finalized ? (
                  <span className={finalizedChipClass}>Finalized</span>
                ) : null}
              </div>
            ) : null}
          </div>
        </section>
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm text-[var(--ov-muted)]">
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
              <span aria-current="page" className="text-[var(--ov-fg)]">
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
        <p className="text-sm text-[var(--ov-muted)]">
          Marking this lesson as read records your progress only — it does
          not submit any assessment. Turn in work from the assessments
          list.
        </p>
        {data.lesson.content ? (
          <div className="max-w-[65ch]">
            <Markdown>{data.lesson.content}</Markdown>
          </div>
        ) : (
          <p className={sectionDescClass}>This lesson has no content yet.</p>
        )}
        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--ov-line)] pt-4">
          {data.finalized && !data.isRead ? (
            <span className="text-xs text-[var(--ov-muted)]">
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
        <span className="text-xs tabular-nums text-[var(--ov-muted)]">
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
