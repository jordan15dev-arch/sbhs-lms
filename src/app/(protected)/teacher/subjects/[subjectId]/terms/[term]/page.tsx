import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { AssessmentForm } from "@/components/lms/teacher/assessment-form";
import { CurriculumPanel } from "@/components/lms/teacher/curriculum-panel";
import { FinalizeForm } from "@/components/lms/teacher/finalize-form";
import { ModuleForm } from "@/components/lms/teacher/module-form";
import { TermNav } from "@/components/lms/teacher/term-nav";
import { WeightsForm } from "@/components/lms/teacher/weights-form";
import { SignGradeTile } from "@/components/sign/grade-tile";
import {
  signChipOutlineClass,
  signChipSolidClass,
  signLinkClass,
  signPanelClass,
  signSectionDescClass,
  signSectionTitleClass,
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
    <main id="main-content" className="flex flex-col gap-5">
      <header className="flex flex-col gap-4">
        <div className="flex items-start gap-4">
          <SignGradeTile gradeLevel={data.subject.gradeLevel} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-3xl font-extrabold leading-tight [font-family:var(--font-display)] sm:text-4xl">
                {data.subject.title}
              </h1>
              <span className={finalized ? signChipSolidClass : signChipOutlineClass}>
                {termLabel(term)}
                {finalized ? " · finalized" : " · provisional"}
              </span>
            </div>
            <p className="mt-1.5 text-sm text-[var(--sign-muted)]">
              {gradeLevelLabel(data.subject.gradeLevel)} · {data.subject.teacherName} ·{" "}
              {termLabel(term)}
            </p>
          </div>
        </div>
        <TermNav
          subjectId={subjectId}
          current={term}
          terms={data.terms}
        />
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className={signPanelClass} aria-label="Grading weights">
          <div className="flex flex-col gap-1.5">
            <h2 className={signSectionTitleClass}>Grading weights</h2>
            <p className={signSectionDescClass}>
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

        <section className={signPanelClass} aria-label="Finalize term">
          <div className="flex flex-col gap-1.5">
            <h2 className={signSectionTitleClass}>Finalize term</h2>
            <p className={signSectionDescClass}>
              Finalizing locks the term and snapshots every enrolled student&apos;s
              grade.
            </p>
          </div>
          {isAdminViewer ? (
            <p className="text-sm text-[var(--sign-muted)]">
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
      <section className={signPanelClass} aria-label="Term examination">
        <div className="flex flex-col gap-1.5">
          <h2 className={signSectionTitleClass}>Term examination</h2>
          <p className={signSectionDescClass}>One exam per term, worth the exam weight.</p>
        </div>
          {data.termExam ? (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-bold">{data.termExam.title}</span>
                <span className={signChipOutlineClass}>
                  {data.termExam.maxScore} points
                </span>
                <span className="text-[var(--sign-muted)]">
                  Due {formatDateTime(data.termExam.dueAt)}
                </span>
                <a
                  className={signLinkClass}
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
                <p className="text-sm text-[var(--sign-muted)]">
                  {finalized
                    ? "This term is finalized; the exam is read-only."
                    : "The term exam is read-only in Academic Oversight."}
                </p>
              )}
            </div>
          ) : finalized ? (
            <p className="text-sm text-[var(--sign-muted)]">
              No term exam was created before finalization.
            </p>
          ) : isAdminViewer ? (
            <p className="text-sm text-[var(--sign-muted)]">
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

      <section className={signPanelClass} aria-label="Modules">
        <div className="flex flex-col gap-1.5">
          <h2 className={signSectionTitleClass}>Modules</h2>
          <p className={signSectionDescClass}>
            {data.modules.length} of 18 modules in {termLabel(term)}.
          </p>
        </div>
        <div className="flex flex-col gap-4">
          {data.modules.length === 0 ? (
            <p className="text-sm text-[var(--sign-muted)]">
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
                      className={`${signLinkClass} text-sm`}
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
                    className="flex scroll-mt-24 flex-wrap items-center justify-between gap-2 border-b border-[var(--sign-line)] py-3 text-sm first:pt-0 last:border-b-0 last:pb-0"
                  >
                  <div className="flex flex-col">
                    <a
                      className={signLinkClass}
                      href={`/teacher/modules/${module.id}`}
                    >
                      {module.position}. {module.title}
                    </a>
                    <span className="text-xs text-[var(--sign-muted)]">
                      {module.lessons.length} lesson
                      {module.lessons.length === 1 ? "" : "s"} ·{" "}
                      {module.assessments.length} assessment
                      {module.assessments.length === 1 ? "" : "s"}
                    </span>
                  </div>
                  <span className={signChipOutlineClass}>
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
