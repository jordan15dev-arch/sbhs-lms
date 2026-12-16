import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { AssessmentForm } from "@/components/lms/teacher/assessment-form";
import { LessonForm } from "@/components/lms/teacher/lesson-form";
import { ModuleForm } from "@/components/lms/teacher/module-form";
import { SignGradeTile } from "@/components/sign/grade-tile";
import {
  signChipOutlineClass,
  signChipSolidClass,
  signLinkClass,
  signPanelClass,
  signSectionDescClass,
  signSectionTitleClass,
} from "@/components/sign/sign-classes";
import { hasAnyRole } from "@/lib/roles";
import { requireSubjectManager } from "@/lib/lms/access";
import { assessmentTypeLabel, formatDateTime } from "@/lib/lms/format";
import { gradeLevelLabel } from "@/lib/lms/grade-level";
import { getTeacherModulePage } from "@/lib/lms/teacher-queries";
import { termLabel } from "@/lib/lms/terms";

import {
  createAssessment,
  createLesson,
  updateModule
} from "./actions";

export const metadata = { title: "Module" };

export const instant = false;

/** Manage one module: title, lessons, and module-level assessments. */
export default async function TeacherModulePage({
  params
}: {
  params: Promise<{ moduleId: string }>;
}) {
  await connection();

  const { moduleId } = await params;
  const data = await getTeacherModulePage(moduleId);

  if (!data) {
    notFound();
  }

  const access = await requireSubjectManager(data.subject.id);

  if (!access.ok) {
    if (access.reason === "UNAUTHENTICATED") {
      redirect(`/auth/sign-in?redirectTo=/teacher/modules/${moduleId}`);
    }
    notFound();
  }

  const { module, subjectTerm, finalized } = data;
  const isAdminViewer = hasAnyRole(access.data.session.user.role, ["admin"]);
  const readOnly = finalized || isAdminViewer;

  return (
    <main id="main-content" className="flex flex-col gap-5">
      <header className="flex flex-col gap-4">
        <div className="flex items-start gap-4">
          <SignGradeTile gradeLevel={data.subject.gradeLevel} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-3xl font-extrabold leading-tight [font-family:var(--font-display)] sm:text-4xl">
                {module.title}
              </h1>
              <span className={signChipOutlineClass}>{termLabel(module.term)}</span>
              {finalized ? <span className={signChipSolidClass}>finalized</span> : null}
            </div>
            <p className="mt-1.5 text-sm text-[var(--sign-muted)]">
              <Link
                className={signLinkClass}
                href={`/teacher/subjects/${data.subject.id}/terms/${module.term}`}
              >
                {data.subject.title} · {gradeLevelLabel(data.subject.gradeLevel)} ·{" "}
                {termLabel(module.term)}
              </Link>
            </p>
          </div>
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className={signPanelClass} aria-label="Module details">
          <h2 className={signSectionTitleClass}>Module details</h2>
          {isAdminViewer ? (
            <p className="text-sm font-medium">{module.title}</p>
          ) : (
            <ModuleForm
              action={updateModule}
              moduleId={module.id}
              defaultTitle={module.title}
              submitLabel="Save module"
            />
          )}
        </section>

        <section className={signPanelClass} aria-label="Add a lesson">
          <div className="flex flex-col gap-1.5">
            <h2 className={signSectionTitleClass}>Add a lesson</h2>
            <p className={signSectionDescClass}>
              Lessons hold the Markdown material students read.
            </p>
          </div>
          {isAdminViewer ? (
            <p className="text-sm text-[var(--sign-muted)]">
              Lessons are created by the assigned teacher.
            </p>
          ) : (
            <LessonForm
              action={createLesson}
              moduleId={module.id}
              submitLabel="Create lesson"
            />
          )}
        </section>
      </div>

      <section className={signPanelClass} aria-label="Lessons">
        <div className="flex flex-col gap-1.5">
          <h2 className={signSectionTitleClass}>Lessons</h2>
          <p className={signSectionDescClass}>
            {module.lessons.length} lesson{module.lessons.length === 1 ? "" : "s"}
          </p>
        </div>
        {module.lessons.length === 0 ? (
          <p className="text-sm text-[var(--sign-muted)]">No lessons yet.</p>
        ) : (
          <ul className="flex flex-col">
            {module.lessons.map((lesson) => (
              <li
                key={lesson.id}
                className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--sign-line)] py-2.5 text-sm first:pt-0 last:border-b-0 last:pb-0"
              >
                <Link
                  className={signLinkClass}
                  href={`/teacher/lessons/${lesson.id}`}
                >
                  {lesson.position}. {lesson.title}
                </Link>
                <span className="text-xs text-[var(--sign-muted)]">
                  {readOnly ? "read-only" : "open to edit"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={signPanelClass} aria-label="Module assessments">
        <div className="flex flex-col gap-1.5">
          <h2 className={signSectionTitleClass}>Module assessments</h2>
          <p className={signSectionDescClass}>
            Activities, quizzes and assignments attached to this module.
          </p>
        </div>
        <div className="flex flex-col gap-4">
          {module.assessments.length === 0 ? (
            <p className="text-sm text-[var(--sign-muted)]">
              No module-level assessments yet.
            </p>
          ) : (
            <ul className="flex flex-col">
              {module.assessments.map((assessment) => (
                <li
                  key={assessment.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--sign-line)] py-2.5 text-sm first:pt-0 last:border-b-0 last:pb-0"
                >
                  <div className="flex flex-col">
                    <Link
                      className={signLinkClass}
                      href={`/teacher/assessments/${assessment.id}`}
                    >
                      {assessment.title}
                    </Link>
                    <span className="text-xs text-[var(--sign-muted)]">
                      {assessmentTypeLabel(assessment.type)} ·{" "}
                      {assessment.maxScore} points · due{" "}
                      {formatDateTime(assessment.dueAt)}
                    </span>
                  </div>
                  <span className={signChipOutlineClass}>
                    {assessment.pendingCount} pending
                  </span>
                </li>
              ))}
            </ul>
          )}

          {!readOnly ? (
            <div className="border-t border-[var(--sign-line)] pt-4">
              <h3 className="mb-2 text-base font-extrabold [font-family:var(--font-display)]">
                Add a module assessment
              </h3>
              <AssessmentForm
                action={createAssessment}
                subjectTermId={subjectTerm.id}
                term={module.term}
                scope="MODULE"
                moduleId={module.id}
                defaults={{ maxScore: 20 }}
                submitLabel="Create assessment"
              />
            </div>
          ) : null}
        </div>
      </section>
    </main>
  );
}
