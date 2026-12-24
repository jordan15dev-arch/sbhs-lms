import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { ArrowLeft, ArrowRight, Check, ChevronRight } from "lucide-react";

import { AssessmentList } from "@/components/lms/student/assessment-list";
import { MarkReadButton } from "@/components/lms/student/mark-read-button";
import { GradeBand } from "@/components/lms/student/grade-band";
import {
  canonChipSolidClass,
  canonLinkClass,
  canonPanelClass,
  canonSectionDescClass,
  canonSectionTitleClass,
} from "@/components/sign/sign-classes";
import { gradeLevelLabel } from "@/lib/lms/grade-level";
import { requireSession } from "@/lib/lms/access";
import { componentLabels } from "@/lib/lms/curriculum";
import {
  NoticeBanner,
  unavailableNotice
} from "@/components/lms/student/notice-banner";
import { getStudentModulePage } from "@/lib/lms/student-queries";
import { termLabel } from "@/lib/lms/terms";

export const metadata = { title: "Module" };

export const instant = false;

const panelClass = canonPanelClass;
const sectionTitleClass = canonSectionTitleClass;
const sectionDescClass = canonSectionDescClass;
const signLinkClass = canonLinkClass;
const finalizedChipClass = canonChipSolidClass;

/** One module for a student: lessons, read state, and assessments. */
export default async function StudentModulePage({
  params,
  searchParams
}: {
  params: Promise<{ subjectId: string; moduleId: string }>;
  searchParams: Promise<{ notice?: string }>;
}) {
  await connection();

  const { subjectId, moduleId } = await params;
  const { notice } = await searchParams;

  const session = await requireSession(["student"]);

  if (!session.ok) {
    redirect(
      `/auth/sign-in?redirectTo=/student/subjects/${subjectId}/modules/${moduleId}`
    );
  }

  const data = await getStudentModulePage(
    session.data.user.id,
    subjectId,
    moduleId
  );

  if (!data) {
    redirect(`/student/subjects/${subjectId}?notice=unavailable`);
  }

  const now = new Date();

  return (
    <main id="main-content" className="flex flex-col gap-5">
      <header className="flex flex-col gap-4">
        <section className="overflow-hidden rounded-xl border border-[var(--ov-line)] bg-[var(--ov-card)]">
          <GradeBand
            gradeLevel={data.subject.gradeLevel}
            label={`${gradeLevelLabel(data.subject.gradeLevel)} · ${termLabel(data.term)}`}
          />
          <div className="flex flex-col gap-2 p-4 sm:p-5">
            <h1 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
              {data.module.title}
            </h1>
            {data.finalized ? (
              <div className="flex flex-wrap gap-1.5">
                <span className={finalizedChipClass}>Finalized</span>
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
              <span aria-current="page" className="text-[var(--ov-fg)]">
                {data.module.title}
              </span>
            </li>
          </ol>
        </nav>
      </header>

      {notice === "unavailable" ? (
        <NoticeBanner message={unavailableNotice} />
      ) : null}

      <section aria-label="Lessons" className={panelClass}>
        <div className="flex flex-col gap-1.5">
          <h2 className={sectionTitleClass}>Lessons</h2>
          <p className={sectionDescClass}>
            {data.module.lessons.length} lesson
            {data.module.lessons.length === 1 ? "" : "s"}
          </p>
        </div>
        <div className="flex flex-col">
          {data.module.lessons.length === 0 ? (
            <p className="text-sm text-[var(--ov-muted)]">No lessons yet.</p>
          ) : (
            data.module.lessons.map((lesson) => (
              <div
                key={lesson.id}
                className="flex flex-col gap-2 border-b border-[var(--ov-line)] py-3 first:pt-0 last:border-b-0 last:pb-0"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex min-w-0 flex-wrap items-center gap-2">
                    <Link
                      className={`${signLinkClass} gap-1.5`}
                      href={`/student/subjects/${subjectId}/modules/${moduleId}/lessons/${lesson.id}`}
                    >
                      {lesson.position}. {lesson.title}
                      {lesson.isRead ? (
                        <>
                          <Check size={16} aria-hidden className="shrink-0 text-[var(--ov-accent-text)]" />{" "}
                          <span className="sr-only">(completed)</span>
                        </>
                      ) : null}
                    </Link>
                    {lesson.slotKind ? (
                      <span className="text-xs text-[var(--ov-muted)]">
                        {componentLabels[lesson.slotKind]}
                        {lesson.requiredForExam
                          ? " · Required for exam"
                          : ""}
                      </span>
                    ) : null}
                  </span>
                  <MarkReadButton lessonId={lesson.id} read={lesson.isRead} allowUndo={!data.finalized} />
                </div>

                {lesson.assessments.length > 0 ? (
                  <AssessmentList
                    assessments={lesson.assessments}
                    now={now}
                    emptyLabel="No lesson assessments."
                  />
                ) : null}
              </div>
            ))
          )}
        </div>
      </section>

      <section aria-label="Module assessments" className={panelClass}>
        <div className="flex flex-col gap-1.5">
          <h2 className={sectionTitleClass}>Module assessments</h2>
          <p className={sectionDescClass}>
            {data.module.assessments.length} assessment
            {data.module.assessments.length === 1 ? "" : "s"}
          </p>
        </div>
        <AssessmentList
          assessments={data.module.assessments}
          now={now}
          emptyLabel="No module assessments yet."
        />
      </section>

      <nav
        aria-label="Module navigation"
        className="flex flex-wrap items-center justify-between gap-2"
      >
        {data.moduleNav.prev ? (
          <Link
            href={`/student/subjects/${subjectId}/modules/${data.moduleNav.prev.id}`}
            className={`${signLinkClass} gap-1.5`}
          >
            <ArrowLeft size={16} aria-hidden /> Previous module
          </Link>
        ) : (
          <span aria-hidden="true" />
        )}
        <span className="text-xs tabular-nums text-[var(--ov-muted)]">
          Module {data.module.position} of {data.moduleNav.total} ·{" "}
          {termLabel(data.term)}
        </span>
        {data.moduleNav.next ? (
          <Link
            href={`/student/subjects/${subjectId}/modules/${data.moduleNav.next.id}`}
            className={`${signLinkClass} gap-1.5`}
          >
            Next module <ArrowRight size={16} aria-hidden />
          </Link>
        ) : (
          <span aria-hidden="true" />
        )}
      </nav>
    </main>
  );
}
