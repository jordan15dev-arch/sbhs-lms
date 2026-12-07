import { redirect } from "next/navigation";
import { connection } from "next/server";

import { AssessmentList } from "@/components/lms/student/assessment-list";
import { MarkReadButton } from "@/components/lms/student/mark-read-button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import { requireSession } from "@/lib/lms/access";
import { getStudentModulePage } from "@/lib/lms/student-queries";
import { termLabel } from "@/lib/lms/terms";

export const instant = false;

/** One module for a student: lessons, read state, and assessments. */
export default async function StudentModulePage({
  params
}: {
  params: Promise<{ subjectId: string; moduleId: string }>;
}) {
  await connection();

  const { subjectId, moduleId } = await params;

  const session = await requireSession(["student"]);

  if (!session.ok) {
    redirect(
      `/auth/sign-in?redirectTo=/dashboard/student/subjects/${subjectId}/modules/${moduleId}`
    );
  }

  const data = await getStudentModulePage(
    session.data.user.id,
    subjectId,
    moduleId
  );

  if (!data) {
    redirect(`/dashboard/student/subjects/${subjectId}`);
  }

  const now = new Date();

  return (
    <section className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-medium">{data.module.title}</h2>
          <Badge variant="outline">{termLabel(data.term)}</Badge>
          {data.finalized ? <Badge variant="secondary">finalized</Badge> : null}
        </div>
        <p className="text-sm text-muted-foreground">
          <a
            className="underline underline-offset-4"
            href={`/dashboard/student/subjects/${subjectId}`}
          >
            {data.subject.title}
          </a>
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Lessons</CardTitle>
          <CardDescription>
            {data.module.lessons.length} lesson
            {data.module.lessons.length === 1 ? "" : "s"}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {data.module.lessons.length === 0 ? (
            <p className="text-muted-foreground text-sm">No lessons yet.</p>
          ) : (
            data.module.lessons.map((lesson) => (
              <div
                key={lesson.id}
                className="flex flex-col gap-2 border-b pb-3 last:border-b-0"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <a
                    className="font-medium underline-offset-4 hover:underline"
                    href={`/dashboard/student/subjects/${subjectId}/modules/${moduleId}/lessons/${lesson.id}`}
                  >
                    {lesson.position}. {lesson.title}
                  </a>
                  <MarkReadButton lessonId={lesson.id} read={lesson.isRead} />
                </div>

                {lesson.assessments.length > 0 ? (
                  <AssessmentList
                    assessments={lesson.assessments}
                    now={now}
                    emptyLabel="No lesson assessments."
                  />
                ) : null}
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Module assessments</CardTitle>
          <CardDescription>
            {data.module.assessments.length} assessment
            {data.module.assessments.length === 1 ? "" : "s"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <AssessmentList
            assessments={data.module.assessments}
            now={now}
            emptyLabel="No module assessments yet."
          />
        </CardContent>
      </Card>
    </section>
  );
}
