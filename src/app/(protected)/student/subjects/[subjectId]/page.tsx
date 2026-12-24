import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { ArrowRight, Check, ChevronDown } from "lucide-react";

import { AssessmentList } from "@/components/lms/student/assessment-list";
import { ExamEligibilityPanel } from "@/components/lms/student/exam-eligibility-panel";
import { GradeCard } from "@/components/lms/student/grade-card";
import {
  NoticeBanner,
  unavailableNotice
} from "@/components/lms/student/notice-banner";
import { TermTabs } from "@/components/lms/student/term-tabs";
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
import { AssessmentStatusBadge } from "@/components/lms/assessment-status-badge";
import { requireSession } from "@/lib/lms/access";
import { componentLabels } from "@/lib/lms/curriculum";
import {
  assessmentTypeLabel,
  formatDateTime,
  formatScore
} from "@/lib/lms/format";
import { getStudentSubjectPage } from "@/lib/lms/student-queries";
import type { ModuleView } from "@/lib/lms/student-queries";
import { termLabel } from "@/lib/lms/terms";

export const metadata = { title: "Subject" };

export const instant = false;

/**
 * A module counts complete by its required slots when the JH curriculum
 * applies; otherwise by every lesson read and every assessment turned in.
 */
function isModuleComplete(module: ModuleView): boolean {
  if (module.requiredTotal !== undefined) {
    return (
      module.requiredTotal > 0 &&
      module.requiredCompleted === module.requiredTotal
    );
  }
  const turnedIn = (a: ModuleView["assessments"][number]) =>
    a.submission?.status === "SUBMITTED" ||
    a.submission?.status === "GRADED";
  return (
    module.lessons.length > 0 &&
    module.lessons.every(
      (lesson) => lesson.isRead && lesson.assessments.every(turnedIn)
    ) &&
    module.assessments.every(turnedIn)
  );
}

const filterChipClass = (active: boolean) =>
  `inline-flex min-h-11 items-center rounded-full px-4 text-sm font-bold transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset motion-reduce:transition-none ${
    active
      ? "bg-[var(--ov-accent)] text-[var(--ov-accent-fg)] focus-visible:ring-[var(--ov-accent-fg)]"
      : "border border-[var(--ov-line)] bg-[var(--ov-card)] text-[var(--ov-fg)] hover:border-[var(--ov-accent)] hover:text-[var(--ov-accent-text)] focus-visible:ring-[var(--ov-focus)]"
  }`;

/** One subject for a student: term tabs, grade, modules, exam, history. */
export default async function StudentSubjectPage({
  params,
  searchParams
}: {
  params: Promise<{ subjectId: string }>;
  searchParams: Promise<{ term?: string; remaining?: string; notice?: string }>;
}) {
  await connection();
  const { subjectId } = await params;
  const { term, remaining, notice } = await searchParams;
  const remainingOnly = remaining === "1";

  const session = await requireSession(["student"]);

  if (!session.ok) {
    redirect(`/auth/sign-in?redirectTo=/student/subjects/${subjectId}`);
  }

  const data = await getStudentSubjectPage(
    session.data.user.id,
    subjectId,
    term
  );

  if (!data) {
    redirect("/student/subjects?notice=unavailable");
  }

  const now = new Date();

  const visibleModules = remainingOnly
    ? data.modules.filter((module) => !isModuleComplete(module))
    : data.modules;
  const nextUnfinished = data.modules.find(
    (module) => !isModuleComplete(module)
  );
  const termQuery = `term=${data.selectedTerm}`;
  const allModulesHref = `/student/subjects/${subjectId}?${termQuery}`;
  const remainingHref = `/student/subjects/${subjectId}?${termQuery}&remaining=1`;

  const termExamRow = data.termExam ? (
    <AssessmentList
      assessments={[data.termExam]}
      now={now}
      emptyLabel="No term exam."
    />
  ) : (
    <p className="text-sm text-[var(--ov-muted)]">
      No term exam has been created yet.
    </p>
  );

  const examCard = (
    <section aria-label="Term examination" className={canonPanelClass}>
      <div className="flex flex-col gap-1.5">
        <h2 className={canonSectionTitleClass}>Term examination</h2>
        {data.curriculum ? null : (
          <p className={canonSectionDescClass}>Worth the exam weight for this term.</p>
        )}
      </div>
      {data.curriculum && data.examEligibility ? (
        <ExamEligibilityPanel
          eligibility={data.examEligibility}
          subjectId={subjectId}
          examRow={termExamRow}
        />
      ) : (
        termExamRow
      )}
    </section>
  );

  return (
    <main id="main-content" className="flex flex-col gap-5">
      <header className="flex flex-col gap-4">
        <section className="overflow-hidden rounded-xl border border-[var(--ov-line)] bg-[var(--ov-card)]">
          <GradeBand
            gradeLevel={data.subject.gradeLevel}
            label={`${gradeLevelLabel(data.subject.gradeLevel)} · ${termLabel(data.selectedTerm)}`}
          />
          <div className="flex flex-col gap-2 p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
                {data.subject.title}
              </h1>
              <span
                className={
                  data.selected.finalized ? canonChipSolidClass : canonChipOutlineClass
                }
              >
                {data.selected.finalized ? "Finalized" : "Provisional"}
              </span>
            </div>
            <p className="text-sm text-[var(--ov-muted)]">
              {data.subject.teacherName}
            </p>
          </div>
        </section>
        <TermTabs
          subjectId={subjectId}
          current={data.selectedTerm}
          terms={data.terms}
        />
      </header>

      {notice === "unavailable" ? (
        <NoticeBanner message={unavailableNotice} />
      ) : null}

      <section aria-label="Modules" className={canonPanelClass}>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <h2 className={canonSectionTitleClass}>Modules</h2>
            <p className={canonSectionDescClass}>
              {data.modules.length} module
              {data.modules.length === 1 ? "" : "s"} in{" "}
              {termLabel(data.selectedTerm)}
            </p>
          </div>
          <nav aria-label="Filter modules" className="flex flex-wrap gap-2">
            <Link
              href={allModulesHref}
              aria-current={!remainingOnly || undefined}
              className={filterChipClass(!remainingOnly)}
            >
              All modules
            </Link>
            <Link
              href={remainingHref}
              aria-current={remainingOnly || undefined}
              className={filterChipClass(remainingOnly)}
            >
              Remaining only
            </Link>
          </nav>
        </div>

        <div className="flex flex-col gap-4">
          {data.modules.length === 0 ? (
            <p className="text-sm text-[var(--ov-muted)]">
              No modules published for this term yet.
            </p>
          ) : (
            <>
              {nextUnfinished ? (
                <p>
                  <Link
                    href={`#module-${nextUnfinished.id}`}
                    className={`${canonLinkClass} gap-1.5`}
                  >
                    Next unfinished: Module {nextUnfinished.position} ·{" "}
                    {nextUnfinished.title}
                    <ArrowRight size={16} aria-hidden />
                  </Link>
                </p>
              ) : !remainingOnly ? (
                <p className="text-sm text-[var(--ov-muted)]">
                  All modules complete.
                </p>
              ) : null}

              {visibleModules.length === 0 ? (
                <p className="text-sm text-[var(--ov-muted)]">
                  No unfinished modules in {termLabel(data.selectedTerm)}.
                </p>
              ) : (
                visibleModules.map((module) => (
                  <details
                    key={module.id}
                    id={`module-${module.id}`}
                    open={module.id === nextUnfinished?.id}
                    className="flex flex-col gap-2 border-b border-[var(--ov-line)] pb-4 last:border-b-0 scroll-mt-6"
                  >
                    <summary className="flex min-h-11 cursor-pointer flex-wrap items-center justify-between gap-2 list-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ov-card)] [&::-webkit-details-marker]:hidden">
                      <span className="text-base font-extrabold tracking-tight">
                        {module.position}. {module.title}
                      </span>
                      <span className="flex items-center gap-1.5 text-xs font-bold text-[var(--ov-muted)]">
                        {module.lessons.length} lesson
                        {module.lessons.length === 1 ? "" : "s"}
                        {module.requiredTotal !== undefined ? (
                          <>
                            {" "}
                            · {module.requiredCompleted}/{module.requiredTotal}{" "}
                            required
                            {module.requiredCompleted === module.requiredTotal ? (
                              <>
                                <Check size={14} aria-hidden className="shrink-0 text-[var(--ov-accent-text)]" />{" "}
                                <span className="sr-only">(complete)</span>
                              </>
                            ) : null}
                          </>
                        ) : null}
                        <ChevronDown size={16} aria-hidden className="shrink-0" />
                      </span>
                    </summary>

                    <p>
                      <Link
                        className={`${canonLinkClass} gap-1 text-sm`}
                        href={`/student/subjects/${subjectId}/modules/${module.id}`}
                      >
                        Open module page <ArrowRight size={16} aria-hidden />
                      </Link>
                    </p>

                    <ul className="flex flex-col gap-1">
                      {module.lessons.map((lesson) => (
                        <li
                          key={lesson.id}
                          className="flex flex-wrap items-center justify-between gap-2 text-sm"
                        >
                          <span className="flex min-w-0 flex-wrap items-center gap-2">
                            <Link
                              className={`${canonLinkClass} gap-1.5 font-medium`}
                              href={`/student/subjects/${subjectId}/modules/${module.id}/lessons/${lesson.id}`}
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
                          {lesson.assessments.length > 0 ? (
                            <span className="flex gap-2">
                              {lesson.assessments.map((assessment) => (
                                <AssessmentStatusBadge
                                  key={assessment.id}
                                  status={assessment.displayStatus}
                                />
                              ))}
                            </span>
                          ) : null}
                        </li>
                      ))}
                    </ul>

                    <AssessmentList
                      assessments={module.assessments}
                      now={now}
                      emptyLabel="No module assessments."
                    />
                  </details>
                ))
              )}
            </>
          )}
        </div>
      </section>

      {examCard}

      <GradeCard
        provisional={data.grade.provisional}
        final={data.grade.final}
        finalized={data.selected.finalized}
      />

      <section aria-label="Score history" className={canonPanelClass}>
        <div className="flex flex-col gap-1.5">
          <h2 className={canonSectionTitleClass}>Score history</h2>
          <p className={canonSectionDescClass}>
            Every graded assessment in {termLabel(data.selectedTerm)}.
          </p>
        </div>
        {data.scoreHistory.length === 0 ? (
          <p className="text-sm text-[var(--ov-muted)]">
            Nothing graded yet.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {data.scoreHistory.map((item) => (
              <li
                key={item.assessmentId}
                className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ov-line)] pb-2.5 text-sm last:border-b-0 last:pb-0"
              >
                <div className="flex flex-col">
                  <Link className={canonLinkClass} href={`/student/assessments/${item.assessmentId}`}>
                    {item.title}
                  </Link>
                  <span className="text-xs text-[var(--ov-muted)]">
                    {assessmentTypeLabel(item.type)} · graded{" "}
                    {formatDateTime(item.gradedAt)}
                  </span>
                </div>
                <span className="text-base font-extrabold tabular-nums">
                  {formatScore(item.score, item.maxScore)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
