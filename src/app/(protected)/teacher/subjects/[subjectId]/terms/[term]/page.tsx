import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { AssessmentForm } from "@/components/lms/teacher/assessment-form";
import { CurriculumPanel } from "@/components/lms/teacher/curriculum-panel";
import { FinalizeForm } from "@/components/lms/teacher/finalize-form";
import { ModuleForm } from "@/components/lms/teacher/module-form";
import { TermNav } from "@/components/lms/teacher/term-nav";
import { WeightsForm } from "@/components/lms/teacher/weights-form";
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
import { gradeLevelLabel } from "@/lib/lms/grade-level";
import { hasAnyRole } from "@/lib/roles";
import { requireSubjectManager } from "@/lib/lms/access";
import { categoryLabel, formatDateTime } from "@/lib/lms/format";
import { getTeacherTermPage } from "@/lib/lms/teacher-queries";
import { isTermValue, termLabel } from "@/lib/lms/terms";

import {
  createAssessment,
  createModule,
  finalizeTerm,
  updateAssessment,
  updateWeights
} from "./actions";

export const metadata = { title: "Subject Term" };

export const instant = false;

/** Manage one subject-term: weights, modules, the term exam, finalization. */
export default async function TeacherTermPage({
  params
}: {
  params: Promise<{ subjectId: string; term: string }>;
}) {
  await connection();

  const { subjectId, term: termRaw } = await params;

  if (!isTermValue(termRaw)) {
    notFound();
  }
  const term = termRaw;

  const access = await requireSubjectManager(subjectId);

  if (!access.ok) {
    if (access.reason === "UNAUTHENTICATED") {
      redirect(`/auth/sign-in?redirectTo=/teacher/subjects/${subjectId}/terms/${term}`);
    }
    if (access.reason === "NOT_FOUND") {
      notFound();
    }
    redirect("/teacher");
  }

  const data = await getTeacherTermPage(subjectId, term);

  if (!data) {
    notFound();
  }

  const { subjectTerm, weights, finalized } = data;
  const isAdminViewer = hasAnyRole(access.data.session.user.role, ["admin"]);
  const readOnly = finalized || isAdminViewer;

  const missingCategories = (
    ["activities", "quizzes", "assignments", "exam"] as const
  )
    .filter((category) => {
      const type =
        category === "activities"
          ? "ACTIVITY"
          : category === "quizzes"
            ? "QUIZ"
            : category === "assignments"
              ? "ASSIGNMENT"
              : "EXAM";

      return weights[category] > 0 && data.categoryCounts[type] === 0;
    })
    .map(categoryLabel);

  return (
    <main
      id="main-content"
      className={`flex flex-col gap-5 ${gradeThemeTokensClass(data.subject.gradeLevel)}`}
    >
      <header className="flex flex-col gap-4">
        <section className="overflow-hidden rounded-xl border border-[var(--ov-line)] bg-[var(--ov-card)]">
          <GradeBand
            gradeLevel={data.subject.gradeLevel}
            label={`${gradeLevelLabel(data.subject.gradeLevel)} · ${termLabel(term)}`}
          />
          <div className="flex flex-col gap-2 p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
                {data.subject.title}
              </h1>
              <span className={finalized ? canonChipSolidClass : canonChipOutlineClass}>
                {termLabel(term)}
                {finalized ? " · finalized" : " · provisional"}
              </span>
            </div>
            <p className="text-sm text-[var(--ov-muted)]">
              {gradeLevelLabel(data.subject.gradeLevel)} · {data.subject.teacherName} ·{" "}
              {termLabel(term)}
            </p>
          </div>
        </section>
        <TermNav
          subjectId={subjectId}
          current={term}
          terms={data.terms}
        />
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className={canonPanelClass} aria-label="Grading weights">
          <div className="flex flex-col gap-1.5">
            <h2 className={canonSectionTitleClass}>Grading weights</h2>
            <p className={canonSectionDescClass}>
              Percentages must total 100. Saved weights are used for every
              provisional and final grade in this term.
            </p>
          </div>
          <WeightsForm
            action={updateWeights}
            subjectTermId={subjectTerm.id}
            weights={weights}
            disabled={readOnly}
          />
        </section>

        <section className={canonPanelClass} aria-label="Finalize term">
          <div className="flex flex-col gap-1.5">
            <h2 className={canonSectionTitleClass}>Finalize term</h2>
            <p className={canonSectionDescClass}>
              Finalizing locks the term and snapshots every enrolled student&apos;s
              grade.
            </p>
          </div>
          {isAdminViewer ? (
            <p className="text-sm text-[var(--ov-muted)]">
              Finalization is limited to the assigned teacher. Academic Oversight is read-only.
            </p>
          ) : (
            <FinalizeForm
              action={finalizeTerm}
              subjectTermId={subjectTerm.id}
              pendingGrading={data.pendingGrading}
              missingCategories={missingCategories}
              futureDueCount={data.futureDueCount}
              finalized={finalized}
            />
          )}
        </section>
      </div>

      <CurriculumPanel
        termId={subjectTerm.id}
        subjectId={subjectId}
        termValue={term}
        readOnly={isAdminViewer}
      />
      <section className={canonPanelClass} aria-label="Term examination">
        <div className="flex flex-col gap-1.5">
          <h2 className={canonSectionTitleClass}>Term examination</h2>
          <p className={canonSectionDescClass}>One exam per term, worth the exam weight.</p>
        </div>
          {data.termExam ? (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-bold">{data.termExam.title}</span>
                <span className={canonChipOutlineClass}>
                  {data.termExam.maxScore} points
                </span>
                <span className="text-[var(--ov-muted)]">
                  Due {formatDateTime(data.termExam.dueAt)}
                </span>
                <a
                  className={canonLinkClass}
                  href={`/teacher/assessments/${data.termExam.id}`}
                >
                  Manage submissions
                </a>
              </div>
              {!readOnly ? (
                <AssessmentForm
                  action={updateAssessment}
                  subjectTermId={subjectTerm.id}
                  term={term}
                  scope="TERM"
                  assessmentId={data.termExam.id}
                  defaults={{
                    title: data.termExam.title,
                    instructions: data.termExam.instructions,
                    dueAt: data.termExam.dueAt,
                    acceptUntil: data.termExam.acceptUntil,
                    maxScore: data.termExam.maxScore,
                    type: data.termExam.type
                  }}
                  locked={data.termExam.submissionCount > 0}
                  updatedAt={data.termExam.updatedAt}
                  submitLabel="Save exam"
                />
              ) : (
                <p className="text-sm text-[var(--ov-muted)]">
                  {finalized
                    ? "This term is finalized; the exam is read-only."
                    : "The term exam is read-only in Academic Oversight."}
                </p>
              )}
            </div>
          ) : finalized ? (
            <p className="text-sm text-[var(--ov-muted)]">
              No term exam was created before finalization.
            </p>
          ) : isAdminViewer ? (
            <p className="text-sm text-[var(--ov-muted)]">
              No term exam has been created yet.
            </p>
          ) : (
            <AssessmentForm
              action={createAssessment}
              subjectTermId={subjectTerm.id}
              term={term}
              scope="TERM"
              defaults={{ maxScore: 100, type: "EXAM" }}
              submitLabel="Create term exam"
            />
          )}
      </section>

      <section className={canonPanelClass} aria-label="Modules">
        <div className="flex flex-col gap-1.5">
          <h2 className={canonSectionTitleClass}>Modules</h2>
          <p className={canonSectionDescClass}>
            {data.modules.length} of 18 modules in {termLabel(term)}.
          </p>
        </div>
        <div className="flex flex-col gap-4">
          {data.modules.length === 0 ? (
            <p className="text-sm text-[var(--ov-muted)]">
              {readOnly ? "No modules yet." : "No modules yet. Create the first one below."}
            </p>
          ) : (
            <>
              {data.modules.length > 1 ? (
                <nav aria-label="Jump to a module" className="flex flex-wrap gap-x-4 gap-y-1">
                  {data.modules.map((module) => (
                    <a
                      key={module.id}
                      href={`#module-${module.position}`}
                      className={`${canonLinkClass} text-sm`}
                    >
                      {module.position}. {module.title}
                    </a>
                  ))}
                </nav>
              ) : null}
              <ul className="flex flex-col">
                {data.modules.map((module) => (
                  <li
                    key={module.id}
                    id={`module-${module.position}`}
                    className="flex scroll-mt-24 flex-wrap items-center justify-between gap-2 border-b border-[var(--ov-line)] py-3 text-sm first:pt-0 last:border-b-0 last:pb-0"
                  >
                  <div className="flex flex-col">
                    <a
                      className={canonLinkClass}
                      href={`/teacher/modules/${module.id}`}
                    >
                      {module.position}. {module.title}
                    </a>
                    <span className="text-xs text-[var(--ov-muted)]">
                      {module.lessons.length} lesson
                      {module.lessons.length === 1 ? "" : "s"} ·{" "}
                      {module.assessments.length} assessment
                      {module.assessments.length === 1 ? "" : "s"}
                    </span>
                  </div>
                  <span className={canonChipOutlineClass}>
                    {module.assessments.reduce(
                      (sum, assessment) => sum + assessment.pendingCount,
                      0
                    )}{" "}
                    pending
                  </span>
                  </li>
                ))}
              </ul>
            </>
          )}

          {!readOnly ? (
            <div className="max-w-md">
              <ModuleForm
                action={createModule}
                subjectId={subjectId}
                term={term}
                submitLabel="Create module"
              />
            </div>
          ) : null}
        </div>
      </section>
    </main>
  );
}
