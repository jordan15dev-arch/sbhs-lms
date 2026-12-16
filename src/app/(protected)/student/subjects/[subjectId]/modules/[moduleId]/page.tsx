import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { ArrowLeft, ArrowRight } from "lucide-react";

import { AssessmentList } from "@/components/lms/student/assessment-list";
import { MarkReadButton } from "@/components/lms/student/mark-read-button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader
} from "@/components/ui/card";
import { requireSession } from "@/lib/lms/access";
import { componentLabels } from "@/lib/lms/curriculum";
import {
  NoticeBanner,
  unavailableNotice
} from "@/components/lms/student/notice-banner";
import { getStudentModulePage } from "@/lib/lms/student-queries";
import { termLabel } from "@/lib/lms/terms";

export const metadata = { title: "Module" };

export const instant = false;

/** One module for a student: lessons, read state, and assessments. */
export default async function StudentModulePage({
  params,
  searchParams
}: {
  params: Promise<{ subjectId: string; moduleId: string }>;
  searchParams: Promise<{ notice?: string }>;
}) {
  await connection();

  const { subjectId, moduleId } = await params;
  const { notice } = await searchParams;

  const session = await requireSession(["student"]);

  if (!session.ok) {
    redirect(
      `/auth/sign-in?redirectTo=/student/subjects/${subjectId}/modules/${moduleId}`
    );
  }

  const data = await getStudentModulePage(
    session.data.user.id,
    subjectId,
    moduleId
  );

  if (!data) {
    redirect(`/student/subjects/${subjectId}?notice=unavailable`);
  }

  const now = new Date();

  return (
    <main id="main-content" className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-lg font-medium">{data.module.title}</h1>
          <Badge variant="outline">{termLabel(data.term)}</Badge>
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
              <span aria-current="page" className="text-foreground">
                {data.module.title}
              </span>
            </li>
          </ol>
        </nav>
      </header>

      {notice === "unavailable" ? (
        <NoticeBanner message={unavailableNotice} />
      ) : null}

      <Card>
        <CardHeader>
          <h2 className="font-heading text-sm font-medium">Lessons</h2>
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
                  <span className="flex min-w-0 flex-wrap items-center gap-2">
                    <a
                      className="inline-flex min-h-7 items-center pointer-coarse:min-h-11 font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      href={`/student/subjects/${subjectId}/modules/${moduleId}/lessons/${lesson.id}`}
                    >
                      {lesson.position}. {lesson.title}
                    </a>
                    {lesson.slotKind ? (
                      <span className="text-muted-foreground text-xs">
                        {componentLabels[lesson.slotKind]}
                        {lesson.requiredForExam
                          ? " · Required for exam"
                          : ""}
                      </span>
                    ) : null}
                  </span>
                  <MarkReadButton lessonId={lesson.id} read={lesson.isRead} allowUndo={!data.finalized} />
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
          <h2 className="font-heading text-sm font-medium">Module assessments</h2>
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

      <nav
        aria-label="Module navigation"
        className="flex flex-wrap items-center justify-between gap-2"
      >
        {data.moduleNav.prev ? (
          <Link
            href={`/student/subjects/${subjectId}/modules/${data.moduleNav.prev.id}`}
            className="inline-flex min-h-7 items-center gap-1.5 pointer-coarse:min-h-11 text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <ArrowLeft size={16} aria-hidden /> Previous module
          </Link>
        ) : (
          <span aria-hidden="true" />
        )}
        <span className="text-muted-foreground text-xs tabular-nums">
          Module {data.module.position} of {data.moduleNav.total} ·{" "}
          {termLabel(data.term)}
        </span>
        {data.moduleNav.next ? (
          <Link
            href={`/student/subjects/${subjectId}/modules/${data.moduleNav.next.id}`}
            className="inline-flex min-h-7 items-center gap-1.5 pointer-coarse:min-h-11 text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Next module <ArrowRight size={16} aria-hidden />
          </Link>
        ) : (
          <span aria-hidden="true" />
        )}
      </nav>
    </main>
  );
}
