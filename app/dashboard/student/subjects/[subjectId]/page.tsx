import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { AssessmentList } from "@/components/lms/student/assessment-list";
import { GradeCard } from "@/components/lms/student/grade-card";
import { TermTabs } from "@/components/lms/student/term-tabs";
import { AssessmentStatusBadge } from "@/components/lms/assessment-status-badge";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import { requireSession } from "@/lib/lms/access";
import { componentLabels } from "@/lib/lms/curriculum";
import {
  assessmentTypeLabel,
  formatDateTime,
  formatScore
} from "@/lib/lms/format";
import { getStudentSubjectPage } from "@/lib/lms/student-queries";
import { termLabel } from "@/lib/lms/terms";

export const instant = false;

/** One subject for a student: term tabs, grade, modules, exam, history. */
export default async function StudentSubjectPage({
  params,
  searchParams
}: {
  params: Promise<{ subjectId: string }>;
  searchParams: Promise<{ term?: string }>;
}) {
  await connection();

  const { subjectId } = await params;
  const { term } = await searchParams;

  const session = await requireSession(["student"]);

  if (!session.ok) {
    redirect(`/auth/sign-in?redirectTo=/dashboard/student/subjects/${subjectId}`);
  }

  const data = await getStudentSubjectPage(
    session.data.user.id,
    subjectId,
    term
  );

  if (!data) {
    redirect("/dashboard/student/subjects");
  }

  const now = new Date();

  return (
    <section className="flex flex-col gap-5">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-medium">{data.subject.title}</h2>
          {data.selected.finalized ? (
            <Badge variant="secondary">finalized</Badge>
          ) : (
            <Badge variant="outline">provisional</Badge>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          {data.subject.teacherName} · {termLabel(data.selectedTerm)}
        </p>
        <TermTabs
          subjectId={subjectId}
          current={data.selectedTerm}
          terms={data.terms}
        />
      </header>

      <GradeCard
        provisional={data.grade.provisional}
        final={data.grade.final}
        finalized={data.selected.finalized}
      />

      <Card>
        <CardHeader>
          <CardTitle>Modules</CardTitle>
          <CardDescription>
            {data.modules.length} module
            {data.modules.length === 1 ? "" : "s"} in{" "}
            {termLabel(data.selectedTerm)}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {data.modules.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              No modules published for this term yet.
            </p>
          ) : (
            data.modules.map((module) => (
              <div
                key={module.id}
                className="flex flex-col gap-2 border-b pb-4 last:border-b-0"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <Link
                    className="font-medium underline-offset-4 hover:underline"
                    href={`/dashboard/student/subjects/${subjectId}/modules/${module.id}`}
                  >
                    {module.position}. {module.title}
                  </Link>
                  <span className="text-muted-foreground text-xs">
                    {module.lessons.length} lesson
                    {module.lessons.length === 1 ? "" : "s"}
                  </span>
                </div>

                <ul className="flex flex-col gap-1">
                  {module.lessons.map((lesson) => (
                    <li
                      key={lesson.id}
                      className="flex flex-wrap items-center justify-between gap-2 text-sm"
                    >
                      <Link
                        className="underline-offset-4 hover:underline"
                        href={`/dashboard/student/subjects/${subjectId}/modules/${module.id}/lessons/${lesson.id}`}
                      >
                        {lesson.position}. {lesson.title}
                        {lesson.isRead ? " ✓" : ""}
                      </Link>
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
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Term examination</CardTitle>
          <CardDescription>
            {data.curriculum
              ? `Required components completed: ${data.curriculum.completed}/${data.curriculum.required}.`
              : "Worth the exam weight for this term."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.termExam ? (
            <AssessmentList
              assessments={[data.termExam]}
              now={now}
              emptyLabel="No term exam."
            />
          ) : (
            <p className="text-muted-foreground text-sm">
              No term exam has been created yet.
            </p>
          )}
          {data.curriculum && <details><summary>Required work by module</summary>
            {data.curriculum.modules.map(m => <p key={m.position}>Module {m.position}: {m.components
              .map(c => `${componentLabels[c.kind]} (${c.complete ? "complete" : "pending"})`).join(", ") || "No published required work"}</p>)}
          </details>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Score history</CardTitle>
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
                      className="font-medium underline-offset-4 hover:underline"
                      href={`/dashboard/student/assessments/${item.assessmentId}`}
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
    </section>
  );
}
