import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { ArrowLeft, ArrowRight } from "lucide-react";

import { AssessmentList } from "@/components/lms/student/assessment-list";
import { MarkReadButton } from "@/components/lms/student/mark-read-button";
import { Markdown } from "@/components/lms/markdown";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader
} from "@/components/ui/card";
import { requireSession } from "@/lib/lms/access";
import { componentLabels } from "@/lib/lms/curriculum";
import { getStudentLessonPage } from "@/lib/lms/student-queries";
import { termLabel } from "@/lib/lms/terms";

export const metadata = { title: "Lesson" };

export const instant = false;

/** One lesson for a student: the Markdown material plus its assessments. */
export default async function StudentLessonPage({
  params
}: {
  params: Promise<{
    subjectId: string;
    moduleId: string;
    lessonId: string;
  }>;
}) {
  await connection();

  const { subjectId, moduleId, lessonId } = await params;

  const session = await requireSession(["student"]);

  if (!session.ok) {
    redirect(
      `/auth/sign-in?redirectTo=/student/subjects/${subjectId}/modules/${moduleId}/lessons/${lessonId}`
    );
  }

  const data = await getStudentLessonPage(
    session.data.user.id,
    subjectId,
    moduleId,
    lessonId
  );

  if (!data) {
    redirect(
      `/student/subjects/${subjectId}/modules/${moduleId}?notice=unavailable`
    );
  }

  const now = new Date();

  return (
    <main id="main-content" className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-lg font-medium">{data.lesson.title}</h1>
          <Badge variant="outline">{termLabel(data.module.term)}</Badge>
          {data.lesson.slotKind ? (
            <Badge variant="outline">
              {componentLabels[data.lesson.slotKind]}
              {data.lesson.requiredForExam ? " · Required for exam" : ""}
            </Badge>
          ) : null}
          {data.finalized ? <Badge variant="secondary">finalized</Badge> : null}
        </div>
        <nav aria-label="Breadcrumb">
          <ol className="text-muted-foreground flex flex-wrap items-center gap-1.5 text-sm">
            <li>
              <Link
                href={`/student/subjects/${subjectId}`}
                className="underline underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {data.subject.title}
              </Link>
            </li>
            <li aria-hidden="true">›</li>
            <li>
              <Link
                href={`/student/subjects/${subjectId}/modules/${moduleId}`}
                className="underline underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {data.module.title}
              </Link>
            </li>
            <li aria-hidden="true">›</li>
            <li>
              <span aria-current="page" className="text-foreground">
                {data.lesson.title}
              </span>
            </li>
          </ol>
        </nav>
      </header>

      <Card>
        <CardHeader>
          <h2 className="font-heading text-sm font-medium">Material</h2>
          <CardDescription>
            {data.isRead
              ? "You have marked this lesson as read."
              : data.finalized
                ? "Not marked as read"
                : "Mark this lesson as read when you finish it."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground pb-3 text-sm">
            Marking this lesson as read records your progress only — it does
            not submit any assessment. Turn in work from the assessments
            list.
          </p>
          {data.lesson.content ? (
            <Markdown>{data.lesson.content}</Markdown>
          ) : (
            <p className="text-muted-foreground text-sm">
              This lesson has no content yet.
            </p>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3">
            {data.finalized && !data.isRead ? (
              <span className="text-muted-foreground text-xs">
                Not marked as read
              </span>
            ) : (
              <MarkReadButton
                lessonId={data.lesson.id}
                read={data.isRead}
                allowUndo={!data.finalized}
              />
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="font-heading text-sm font-medium">Lesson assessments</h2>
          <CardDescription>
            {data.assessments.length} assessment
            {data.assessments.length === 1 ? "" : "s"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <AssessmentList
            assessments={data.assessments}
            now={now}
            emptyLabel="No lesson assessments yet."
          />
        </CardContent>
      </Card>

      <nav
        aria-label="Lesson navigation"
        className="flex flex-wrap items-center justify-between gap-2"
      >
        {data.lessonNav.prev ? (
          <Link
            href={`/student/subjects/${subjectId}/modules/${moduleId}/lessons/${data.lessonNav.prev.id}`}
            className="inline-flex min-h-7 items-center gap-1.5 pointer-coarse:min-h-11 text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <ArrowLeft size={16} aria-hidden /> Previous lesson
          </Link>
        ) : (
          <span aria-hidden="true" />
        )}
        <span className="text-muted-foreground text-xs tabular-nums">
          Lesson {data.lessonNav.index + 1} of {data.lessonNav.total} · Module{" "}
          {data.module.position}
        </span>
        {data.lessonNav.next ? (
          <Link
            href={`/student/subjects/${subjectId}/modules/${moduleId}/lessons/${data.lessonNav.next.id}`}
            className="inline-flex min-h-7 items-center gap-1.5 pointer-coarse:min-h-11 text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Next lesson <ArrowRight size={16} aria-hidden />
          </Link>
        ) : (
          <span aria-hidden="true" />
        )}
      </nav>
    </main>
  );
}
