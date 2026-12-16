import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { AssessmentForm } from "@/components/lms/teacher/assessment-form";
import { LessonForm } from "@/components/lms/teacher/lesson-form";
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
import { getTeacherLessonPage } from "@/lib/lms/teacher-queries";
import { termLabel } from "@/lib/lms/terms";

import { createAssessment, updateLesson } from "./actions";

export const metadata = { title: "Lesson" };

export const instant = false;

/** Manage one lesson: title, Markdown content, and lesson assessments. */
export default async function TeacherLessonPage({
  params
}: {
  params: Promise<{ lessonId: string }>;
}) {
  await connection();

  const { lessonId } = await params;
  const data = await getTeacherLessonPage(lessonId);

  if (!data) {
    notFound();
  }

  const access = await requireSubjectManager(data.subject.id);

  if (!access.ok) {
    if (access.reason === "UNAUTHENTICATED") {
      redirect(`/auth/sign-in?redirectTo=/teacher/lessons/${lessonId}`);
    }
    notFound();
  }

  const { module, lesson, subjectTerm, finalized } = data;
  const isAdminViewer = hasAnyRole(access.data.session.user.role, ["admin"]);
  const readOnly = finalized || isAdminViewer;

  return (
    <main id="main-content" className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-lg font-medium">{lesson.title}</h1>
          <Badge variant="outline">{termLabel(module.term)}</Badge>
          {finalized ? <Badge variant="secondary">finalized</Badge> : null}
        </div>
        <p className="text-sm text-muted-foreground">
          <Link
            className="underline underline-offset-4"
            href={`/teacher/modules/${module.id}`}
          >
            {data.subject.title} · {module.title}
          </Link>
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Lesson details</CardTitle>
            <CardDescription>
              Content is Markdown and renders for students.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isAdminViewer ? (
              <p className="whitespace-pre-wrap text-sm">
                {lesson.content ?? "No content yet."}
              </p>
            ) : (
              <LessonForm
                action={updateLesson}
                lessonId={lesson.id}
                defaultTitle={lesson.title}
                defaultContent={lesson.content ?? ""}
                submitLabel="Save lesson"
              />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Add a lesson assessment</CardTitle>
            <CardDescription>
              Activities, quizzes and assignments attached to this lesson.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!readOnly ? (
              <AssessmentForm
                action={createAssessment}
                subjectTermId={subjectTerm.id}
                term={module.term}
                scope="LESSON"
                moduleId={module.id}
                lessonId={lesson.id}
                defaults={{ maxScore: 20 }}
                submitLabel="Create assessment"
              />
            ) : (
              <p className="text-muted-foreground text-sm">
                {finalized
                  ? "This term is finalized; no new assessments can be added."
                  : "Assessments are created by the assigned teacher."}
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Lesson assessments</CardTitle>
          <CardDescription>
            {data.assessments.length} assessment
            {data.assessments.length === 1 ? "" : "s"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.assessments.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              No lesson assessments yet.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {data.assessments.map((assessment) => (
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
        </CardContent>
      </Card>
    </main>
  );
}
