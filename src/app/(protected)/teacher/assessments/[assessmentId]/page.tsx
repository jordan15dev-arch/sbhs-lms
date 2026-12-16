import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { AssessmentForm } from "@/components/lms/teacher/assessment-form";
import { SubmissionsTable } from "@/components/lms/teacher/submissions-table";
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
import {
  assessmentScopeLabel,
  assessmentTypeLabel,
  formatDateTime
} from "@/lib/lms/format";
import { getTeacherAssessmentPage } from "@/lib/lms/teacher-queries";
import { termLabel } from "@/lib/lms/terms";

import { gradeSubmission, updateAssessment } from "./actions";

export const metadata = { title: "Assessment" };

export const instant = false;

/** One assessment: edit its details and grade the submissions. */
export default async function TeacherAssessmentPage({
  params
}: {
  params: Promise<{ assessmentId: string }>;
}) {
  await connection();

  const { assessmentId } = await params;
  const data = await getTeacherAssessmentPage(assessmentId);

  if (!data) {
    notFound();
  }

  const access = await requireSubjectManager(data.subject.id);

  if (!access.ok) {
    if (access.reason === "UNAUTHENTICATED") {
      redirect(`/auth/sign-in?redirectTo=/teacher/assessments/${assessmentId}`);
    }
    notFound();
  }

  const { assessment, subjectTerm, finalized, counts } = data;
  const isAdminViewer = hasAnyRole(access.data.session.user.role, ["admin"]);
  const readOnly = finalized || isAdminViewer;
  const locked = data.submissions.length > 0;

  return (
    <main id="main-content" className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-lg font-medium">{assessment.title}</h1>
          <Badge variant="outline">{assessmentTypeLabel(assessment.type)}</Badge>
          <Badge variant="outline">
            {assessmentScopeLabel(assessment.scope)}
          </Badge>
          {finalized ? <Badge variant="secondary">finalized</Badge> : null}
        </div>
        <p className="text-sm text-muted-foreground">
          <Link
            className="underline underline-offset-4"
            href={`/teacher/subjects/${data.subject.id}/terms/${data.term}`}
          >
            {data.subject.title} · {termLabel(data.term)}
          </Link>
          {assessment.module ? (
            <>
              {" · "}
              <Link
                className="underline underline-offset-4"
                href={`/teacher/modules/${assessment.module.id}`}
              >
                {assessment.module.title}
              </Link>
            </>
          ) : null}
          {assessment.lesson ? <> · {assessment.lesson.title}</> : null}
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Details</CardTitle>
            <CardDescription>
              Due {formatDateTime(assessment.dueAt)}
              {assessment.acceptUntil
                ? ` · accepting until ${formatDateTime(assessment.acceptUntil)}`
                : ""}{" "}
              · max {assessment.maxScore} points
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!readOnly ? (
              <AssessmentForm
                action={updateAssessment}
                subjectTermId={subjectTerm.id}
                term={data.term}
                scope={assessment.scope}
                moduleId={assessment.module?.id ?? undefined}
                lessonId={assessment.lesson?.id ?? undefined}
                assessmentId={assessment.id}
                defaults={{
                  title: assessment.title,
                  instructions: assessment.instructions,
                  dueAt: assessment.dueAt,
                  acceptUntil: assessment.acceptUntil,
                  maxScore: assessment.maxScore,
                  type: assessment.type
                }}
                locked={locked}
                updatedAt={assessment.updatedAt}
                submitLabel="Save assessment"
              />
            ) : (
              <p className="text-muted-foreground text-sm">
                {finalized
                  ? "This term is finalized; the assessment is read-only."
                  : "This assessment is read-only in Academic Oversight."}
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Overview</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <div className="text-muted-foreground text-xs">Enrolled</div>
              <div className="text-xl tabular-nums">{counts.enrolled}</div>
            </div>
            <div>
              <div className="text-muted-foreground text-xs">
                Awaiting grading
              </div>
              <div className="text-xl tabular-nums">{counts.pending}</div>
            </div>
            <div>
              <div className="text-muted-foreground text-xs">Graded</div>
              <div className="text-xl tabular-nums">{counts.graded}</div>
            </div>
            <div>
              <div className="text-muted-foreground text-xs">Not started</div>
              <div className="text-xl tabular-nums">{counts.notStarted}</div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Submissions</CardTitle>
          <CardDescription>
            {isAdminViewer
              ? "Grades recorded by the assigned teacher."
              : "Grade and re-grade until the term is finalized."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <SubmissionsTable
            submissions={data.submissions}
            maxScore={assessment.maxScore}
            action={gradeSubmission}
            finalized={finalized}
            readOnly={isAdminViewer}
          />
        </CardContent>
      </Card>
    </main>
  );
}
