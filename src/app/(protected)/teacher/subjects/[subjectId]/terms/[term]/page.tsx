import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { AssessmentForm } from "@/components/lms/teacher/assessment-form";
import { CurriculumPanel } from "@/components/lms/teacher/curriculum-panel";
import { FinalizeForm } from "@/components/lms/teacher/finalize-form";
import { ModuleForm } from "@/components/lms/teacher/module-form";
import { TermNav } from "@/components/lms/teacher/term-nav";
import { WeightsForm } from "@/components/lms/teacher/weights-form";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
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
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-lg font-medium">{data.subject.title}</h1>
          <Badge variant={finalized ? "secondary" : "outline"}>
            {termLabel(term)}
            {finalized ? " · finalized" : " · provisional"}
          </Badge>
        </div>
        <TermNav
          subjectId={subjectId}
          current={term}
          terms={data.terms}
        />
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Grading weights</CardTitle>
            <CardDescription>
              Percentages must total 100. Saved weights are used for every
              provisional and final grade in this term.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <WeightsForm
              action={updateWeights}
              subjectTermId={subjectTerm.id}
              weights={weights}
              disabled={readOnly}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Finalize term</CardTitle>
            <CardDescription>
              Finalizing locks the term and snapshots every enrolled student&apos;s
              grade.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isAdminViewer ? (
              <p className="text-muted-foreground text-sm">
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
          </CardContent>
        </Card>
      </div>

      <CurriculumPanel
        termId={subjectTerm.id}
        subjectId={subjectId}
        termValue={term}
        readOnly={isAdminViewer}
      />
      <Card>
        <CardHeader>
          <CardTitle>Term examination</CardTitle>
          <CardDescription>
            One exam per term, worth the exam weight.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.termExam ? (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-medium">{data.termExam.title}</span>
                <Badge variant="outline">
                  {data.termExam.maxScore} points
                </Badge>
                <span className="text-muted-foreground">
                  Due {formatDateTime(data.termExam.dueAt)}
                </span>
                <a
                  className="underline underline-offset-4"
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
                <p className="text-muted-foreground text-sm">
                  {finalized
                    ? "This term is finalized; the exam is read-only."
                    : "The term exam is read-only in Academic Oversight."}
                </p>
              )}
            </div>
          ) : finalized ? (
            <p className="text-muted-foreground text-sm">
              No term exam was created before finalization.
            </p>
          ) : isAdminViewer ? (
            <p className="text-muted-foreground text-sm">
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
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Modules</CardTitle>
          <CardDescription>
            {data.modules.length} of 18 modules in {termLabel(term)}.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {data.modules.length === 0 ? (
            <p className="text-muted-foreground text-sm">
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
                      className="text-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
                    >
                      {module.position}. {module.title}
                    </a>
                  ))}
                </nav>
              ) : null}
              <ul className="flex flex-col gap-2">
                {data.modules.map((module) => (
                  <li
                    key={module.id}
                    id={`module-${module.position}`}
                    className="flex scroll-mt-24 flex-wrap items-center justify-between gap-2 border-b pb-2 text-sm"
                  >
                  <div className="flex flex-col">
                    <a
                      className="font-medium underline-offset-4 hover:underline"
                      href={`/teacher/modules/${module.id}`}
                    >
                      {module.position}. {module.title}
                    </a>
                    <span className="text-muted-foreground text-xs">
                      {module.lessons.length} lesson
                      {module.lessons.length === 1 ? "" : "s"} ·{" "}
                      {module.assessments.length} assessment
                      {module.assessments.length === 1 ? "" : "s"}
                    </span>
                  </div>
                  <Badge variant="outline">
                    {module.assessments.reduce(
                      (sum, assessment) => sum + assessment.pendingCount,
                      0
                    )}{" "}
                    pending
                  </Badge>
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
        </CardContent>
      </Card>
    </main>
  );
}
