import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { AssessmentForm } from "@/components/lms/teacher/assessment-form";
import { LessonForm } from "@/components/lms/teacher/lesson-form";
import { ModuleForm } from "@/components/lms/teacher/module-form";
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
import { assessmentTypeLabel, formatDateTime } from "@/lib/lms/format";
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
      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-lg font-medium">{module.title}</h1>
          <Badge variant="outline">{termLabel(module.term)}</Badge>
          {finalized ? <Badge variant="secondary">finalized</Badge> : null}
        </div>
        <p className="text-sm text-muted-foreground">
          <Link
            className="underline underline-offset-4"
            href={`/teacher/subjects/${data.subject.id}/terms/${module.term}`}
          >
            {data.subject.title} · {termLabel(module.term)}
          </Link>
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Module details</CardTitle>
          </CardHeader>
          <CardContent>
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
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Add a lesson</CardTitle>
            <CardDescription>
              Lessons hold the Markdown material students read.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isAdminViewer ? (
              <p className="text-muted-foreground text-sm">
                Lessons are created by the assigned teacher.
              </p>
            ) : (
              <LessonForm
                action={createLesson}
                moduleId={module.id}
                submitLabel="Create lesson"
              />
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Lessons</CardTitle>
          <CardDescription>
            {module.lessons.length} lesson{module.lessons.length === 1 ? "" : "s"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {module.lessons.length === 0 ? (
            <p className="text-muted-foreground text-sm">No lessons yet.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {module.lessons.map((lesson) => (
                <li
                  key={lesson.id}
                  className="flex items-center justify-between gap-2 border-b pb-2 text-sm"
                >
                  <a
                    className="font-medium underline-offset-4 hover:underline"
                    href={`/teacher/lessons/${lesson.id}`}
                  >
                    {lesson.position}. {lesson.title}
                  </a>
                  <span className="text-muted-foreground text-xs">
                    {readOnly ? "read-only" : "open to edit"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Module assessments</CardTitle>
          <CardDescription>
            Activities, quizzes and assignments attached to this module.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {module.assessments.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              No module-level assessments yet.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {module.assessments.map((assessment) => (
                <li
                  key={assessment.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-b pb-2 text-sm"
                >
                  <div className="flex flex-col">
                    <a
                      className="font-medium underline-offset-4 hover:underline"
                      href={`/teacher/assessments/${assessment.id}`}
                    >
                      {assessment.title}
                    </a>
                    <span className="text-muted-foreground text-xs">
                      {assessmentTypeLabel(assessment.type)} ·{" "}
                      {assessment.maxScore} points · due{" "}
                      {formatDateTime(assessment.dueAt)}
                    </span>
                  </div>
                  <Badge variant="outline">
                    {assessment.pendingCount} pending
                  </Badge>
                </li>
              ))}
            </ul>
          )}

          {!readOnly ? (
            <div className="max-w-xl border-t pt-4">
              <h3 className="mb-2 text-sm font-medium">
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
        </CardContent>
      </Card>
    </main>
  );
}
