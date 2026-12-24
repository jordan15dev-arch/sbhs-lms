import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { AttachmentManager } from "@/components/lms/teacher/attachment-manager";
import { attachmentsEnabled } from "@/lib/lms/attachment-provider";
import { AssessmentForm } from "@/components/lms/teacher/assessment-form";
import { LessonForm } from "@/components/lms/teacher/lesson-form";
import { gradeThemeTokensClass } from "@/components/dashboard/grade-color";
import { GradeBand } from "@/components/lms/student/grade-band";
import {
  canonChipOutlineClass,
  canonChipSolidClass,
  canonLinkClass,
  canonPanelClass,
  canonSectionDescClass,
  canonSectionTitleClass,
} from "@/components/sign/sign-classes";
import { hasAnyRole } from "@/lib/roles";
import { allowsDemoDownloads, requireSubjectManager } from "@/lib/lms/access";
import { listManagerAttachments } from "@/lib/lms/attachment-queries";
import { assessmentTypeLabel, formatDateTime } from "@/lib/lms/format";
import { gradeLevelLabel } from "@/lib/lms/grade-level";
import { getTeacherLessonPage } from "@/lib/lms/teacher-queries";
import { termLabel } from "@/lib/lms/terms";

import { createAssessment, updateLesson } from "./actions";

export const metadata = { title: "Lesson" };

export const instant = false;

/** Manage one lesson: title, Markdown content, and lesson assessments. */
export default async function TeacherLessonPage({
  params
}: {
  params: Promise<{ lessonId: string }>;
}) {
  await connection();

  const { lessonId } = await params;
  const data = await getTeacherLessonPage(lessonId);

  if (!data) {
    notFound();
  }

  const access = await requireSubjectManager(data.subject.id);

  if (!access.ok) {
    if (access.reason === "UNAUTHENTICATED") {
      redirect(`/auth/sign-in?redirectTo=/teacher/lessons/${lessonId}`);
    }
    notFound();
  }

  const { module, lesson, subjectTerm, finalized } = data;
  const isAdminViewer = hasAnyRole(access.data.session.user.role, ["admin"]);
  const readOnly = finalized || isAdminViewer;

  return (
    <main
      id="main-content"
      className={`flex flex-col gap-5 ${gradeThemeTokensClass(data.subject.gradeLevel)}`}
    >
      <header className="flex flex-col gap-4">
        <section className="overflow-hidden rounded-xl border border-[var(--ov-line)] bg-[var(--ov-card)]">
          <GradeBand
            gradeLevel={data.subject.gradeLevel}
            label={`${gradeLevelLabel(data.subject.gradeLevel)} · ${termLabel(module.term)}`}
          />
          <div className="flex flex-col gap-2 p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
                {lesson.title}
              </h1>
              <span className={canonChipOutlineClass}>{termLabel(module.term)}</span>
              {finalized ? <span className={canonChipSolidClass}>finalized</span> : null}
            </div>
            <p className="text-sm text-[var(--ov-muted)]">
              <Link className={canonLinkClass} href={`/teacher/modules/${module.id}`}>
                {data.subject.title} · {gradeLevelLabel(data.subject.gradeLevel)} ·{" "}
                {module.title}
              </Link>
            </p>
          </div>
        </section>
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className={canonPanelClass} aria-label="Lesson details">
          <div className="flex flex-col gap-1.5">
            <h2 className={canonSectionTitleClass}>Lesson details</h2>
            <p className={canonSectionDescClass}>
              Content is Markdown and renders for students.
            </p>
          </div>
          {isAdminViewer ? (
            <p className="whitespace-pre-wrap text-sm">
              {lesson.content ?? "No content yet."}
            </p>
          ) : (
            <LessonForm
              action={updateLesson}
              lessonId={lesson.id}
              defaultTitle={lesson.title}
              defaultContent={lesson.content ?? ""}
              submitLabel="Save lesson"
            />
          )}
        </section>

        <section className={canonPanelClass} aria-label="Add a lesson assessment">
          <div className="flex flex-col gap-1.5">
            <h2 className={canonSectionTitleClass}>Add a lesson assessment</h2>
            <p className={canonSectionDescClass}>
              Activities, quizzes and assignments attached to this lesson.
            </p>
          </div>
          {!readOnly ? (
            <AssessmentForm
              action={createAssessment}
              subjectTermId={subjectTerm.id}
              term={module.term}
              scope="LESSON"
              moduleId={module.id}
              lessonId={lesson.id}
              defaults={{ maxScore: 20 }}
              submitLabel="Create assessment"
            />
          ) : (
            <p className="text-sm text-[var(--ov-muted)]">
              {finalized
                ? "This term is finalized; no new assessments can be added."
                : "Assessments are created by the assigned teacher."}
            </p>
          )}
        </section>
      </div>

      <section className={canonPanelClass} aria-label="Attachments">
        <div className="flex flex-col gap-1.5">
          <h2 className={canonSectionTitleClass}>Attachments</h2>
          <p className={canonSectionDescClass}>
            Files students can download with this lesson, after a malware scan.
          </p>
        </div>
        <AttachmentManager
          ownerKind="lesson"
          ownerId={lesson.id}
          attachments={await listManagerAttachments({ kind: "lesson", id: lessonId }, allowsDemoDownloads(access.data.session))}
          canMutate={attachmentsEnabled() && !readOnly}
        />
      </section>

      <section className={canonPanelClass} aria-label="Lesson assessments">
        <div className="flex flex-col gap-1.5">
          <h2 className={canonSectionTitleClass}>Lesson assessments</h2>
          <p className={canonSectionDescClass}>
            {data.assessments.length} assessment
            {data.assessments.length === 1 ? "" : "s"}
          </p>
        </div>
        {data.assessments.length === 0 ? (
          <p className="text-sm text-[var(--ov-muted)]">No lesson assessments yet.</p>
        ) : (
          <ul className="flex flex-col">
            {data.assessments.map((assessment) => (
              <li
                key={assessment.id}
                className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ov-line)] py-2.5 text-sm first:pt-0 last:border-b-0 last:pb-0"
              >
                <div className="flex flex-col">
                  <Link
                    className={canonLinkClass}
                    href={`/teacher/assessments/${assessment.id}`}
                  >
                    {assessment.title}
                  </Link>
                  <span className="text-xs text-[var(--ov-muted)]">
                    {assessmentTypeLabel(assessment.type)} ·{" "}
                    {assessment.maxScore} points · due{" "}
                    {formatDateTime(assessment.dueAt)}
                  </span>
                </div>
                <span className={canonChipOutlineClass}>
                  {assessment.pendingCount} pending
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
