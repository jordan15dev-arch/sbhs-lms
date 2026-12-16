import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { ArrowRight, ChevronDown } from "lucide-react";

import { AssessmentList } from "@/components/lms/student/assessment-list";
import { ExamEligibilityPanel } from "@/components/lms/student/exam-eligibility-panel";
import { GradeCard } from "@/components/lms/student/grade-card";
import {
  NoticeBanner,
  unavailableNotice
} from "@/components/lms/student/notice-banner";
import { TermTabs } from "@/components/lms/student/term-tabs";
import { gradeColor } from "@/components/dashboard/grade-color";
import { gradeLevelLabel } from "@/lib/lms/grade-level";
import { AssessmentStatusBadge } from "@/components/lms/assessment-status-badge";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader
} from "@/components/ui/card";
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
    <p className="text-muted-foreground text-sm">
      No term exam has been created yet.
    </p>
  );

  const examCard = (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-sm font-medium">Term examination</h2>
        {data.curriculum ? null : (
          <CardDescription>Worth the exam weight for this term.</CardDescription>
        )}
      </CardHeader>
      <CardContent>
        {data.curriculum && data.examEligibility ? (
          <ExamEligibilityPanel
            eligibility={data.examEligibility}
            subjectId={subjectId}
            examRow={termExamRow}
          />
        ) : (
          termExamRow
        )}
      </CardContent>
    </Card>
  );

  return (
    <main id="main-content" className="flex flex-col gap-5">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-lg font-medium">{data.subject.title}</h1>
          {data.selected.finalized ? (
            <Badge variant="secondary">finalized</Badge>
          ) : (
            <Badge variant="outline">provisional</Badge>
          )}
        </div>
        <p className="text-sm text-[var(--sign-muted)]">
          <span
            aria-hidden
            className={`mr-1.5 inline-block size-2.5 align-[-1px] ${gradeColor(data.subject.gradeLevel).swatchClass}`}
          />
          {gradeLevelLabel(data.subject.gradeLevel)} · {data.subject.teacherName} ·{" "}
          {termLabel(data.selectedTerm)}
        </p>
        <TermTabs
          subjectId={subjectId}
          current={data.selectedTerm}
          terms={data.terms}
        />
      </header>

      {notice === "unavailable" ? (
        <NoticeBanner message={unavailableNotice} />
      ) : null}

      <Card>
        <CardHeader>
          <h2 className="font-heading text-sm font-medium">Modules</h2>
          <CardDescription>
            {data.modules.length} module
            {data.modules.length === 1 ? "" : "s"} in{" "}
            {termLabel(data.selectedTerm)}
          </CardDescription>
          <nav aria-label="Filter modules" className="flex flex-wrap gap-2 pt-2">
            <Link
              href={allModulesHref}
              aria-current={!remainingOnly || undefined}
              className={`inline-flex h-8 items-center pointer-coarse:h-11 border px-2.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 ${!remainingOnly ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background hover:bg-muted"}`}
            >
              All modules
            </Link>
            <Link
              href={remainingHref}
              aria-current={remainingOnly || undefined}
              className={`inline-flex h-8 items-center pointer-coarse:h-11 border px-2.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 ${remainingOnly ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background hover:bg-muted"}`}
            >
              Remaining only
            </Link>
          </nav>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {data.modules.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              No modules published for this term yet.
            </p>
          ) : (
            <>
              {nextUnfinished ? (
                <p>
                  <Link
                    href={`#module-${nextUnfinished.id}`}
                    className="inline-flex min-h-7 items-center gap-1.5 pointer-coarse:min-h-11 text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    Next unfinished: Module {nextUnfinished.position} ·{" "}
                    {nextUnfinished.title}
                    <ArrowRight size={16} aria-hidden />
                  </Link>
                </p>
              ) : !remainingOnly ? (
                <p className="text-muted-foreground text-sm">
                  All modules complete.
                </p>
              ) : null}

              {visibleModules.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  No unfinished modules in {termLabel(data.selectedTerm)}.
                </p>
              ) : (
                visibleModules.map((module) => (
                  <details
                    key={module.id}
                    id={`module-${module.id}`}
                    open={module.id === nextUnfinished?.id}
                    className="flex flex-col gap-2 border-b pb-4 last:border-b-0 scroll-mt-6"
                  >
                    <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 list-none pointer-coarse:min-h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
                      <span className="font-medium">
                        {module.position}. {module.title}
                      </span>
                      <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
                        {module.lessons.length} lesson
                        {module.lessons.length === 1 ? "" : "s"}
                        {module.requiredTotal !== undefined
                          ? ` · ${module.requiredCompleted}/${module.requiredTotal} required${module.requiredCompleted === module.requiredTotal ? " ✓" : ""}`
                          : ""}
                        <ChevronDown size={16} aria-hidden className="shrink-0" />
                      </span>
                    </summary>

                    <p>
                      <Link
                        className="inline-flex min-h-7 items-center gap-1 pointer-coarse:min-h-11 text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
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
                              className="inline-flex min-h-7 items-center pointer-coarse:min-h-11 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                              href={`/student/subjects/${subjectId}/modules/${module.id}/lessons/${lesson.id}`}
                            >
                              {lesson.position}. {lesson.title}
                              {lesson.isRead ? (
                                <>
                                  <span aria-hidden="true"> ✓</span>
                                  <span className="sr-only"> (completed)</span>
                                </>
                              ) : null}
                            </Link>
                            {lesson.slotKind ? (
                              <span className="text-muted-foreground text-xs">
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
        </CardContent>
      </Card>

      {examCard}

      <GradeCard
        provisional={data.grade.provisional}
        final={data.grade.final}
        finalized={data.selected.finalized}
      />

      <Card>
        <CardHeader>
          <h2 className="font-heading text-sm font-medium">Score history</h2>
          <CardDescription>
            Every graded assessment in {termLabel(data.selectedTerm)}.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.scoreHistory.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Nothing graded yet.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {data.scoreHistory.map((item) => (
                <li
                  key={item.assessmentId}
                  className="flex flex-wrap items-center justify-between gap-2 border-b pb-2 text-sm"
                >
                  <div className="flex flex-col">
                    <Link
                      className="font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      href={`/student/assessments/${item.assessmentId}`}
                    >
                      {item.title}
                    </Link>
                    <span className="text-muted-foreground text-xs">
                      {assessmentTypeLabel(item.type)} · graded{" "}
                      {formatDateTime(item.gradedAt)}
                    </span>
                  </div>
                  <span className="tabular-nums">
                    {formatScore(item.score, item.maxScore)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
