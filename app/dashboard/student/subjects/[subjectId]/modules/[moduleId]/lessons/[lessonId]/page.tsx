import { redirect } from "next/navigation";
import { connection } from "next/server";

import { AssessmentList } from "@/components/lms/student/assessment-list";
import { MarkReadButton } from "@/components/lms/student/mark-read-button";
import { Markdown } from "@/components/lms/markdown";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import { requireSession } from "@/lib/lms/access";
import { getStudentLessonPage } from "@/lib/lms/student-queries";
import { termLabel } from "@/lib/lms/terms";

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
      `/auth/sign-in?redirectTo=/dashboard/student/subjects/${subjectId}/modules/${moduleId}/lessons/${lessonId}`
    );
  }

  const data = await getStudentLessonPage(
    session.data.user.id,
    subjectId,
    moduleId,
    lessonId
  );

  if (!data) {
    redirect(`/dashboard/student/subjects/${subjectId}/modules/${moduleId}`);
  }

  const now = new Date();

  return (
    <section className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-medium">{data.lesson.title}</h2>
          <Badge variant="outline">{termLabel(data.module.term)}</Badge>
          {data.finalized ? <Badge variant="secondary">finalized</Badge> : null}
        </div>
        <p className="text-sm text-muted-foreground">
          <a
            className="underline underline-offset-4"
            href={`/dashboard/student/subjects/${subjectId}/modules/${moduleId}`}
          >
            {data.subject.title} · {data.module.title}
          </a>
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Material</CardTitle>
          <CardDescription>
            {data.finalized && !data.isRead ? "Not marked as read" :
              <MarkReadButton lessonId={data.lesson.id} read={data.isRead} />}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.lesson.content ? (
            <Markdown>{data.lesson.content}</Markdown>
          ) : (
            <p className="text-muted-foreground text-sm">
              This lesson has no content yet.
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Lesson assessments</CardTitle>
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
    </section>
  );
}
