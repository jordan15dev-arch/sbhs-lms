import Link from "next/link";
import { connection } from "next/server";

import { academicPageSession } from "@/lib/lms/access";
import {
  NoticeBanner,
  unavailableNotice
} from "@/components/lms/student/notice-banner";
import { GRADE_LEVELS, gradeLevelLabel, isGradeLevelValue } from "@/lib/lms/grade-level";
import { gradeColor } from "@/components/dashboard/grade-color";

import { Badge } from "@/components/ui/badge";
import { EnrollButton } from "@/components/lms/student/enroll-button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader
} from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { prisma } from "@/server/db/prisma";
import { parseRoles } from "@/lib/roles";

import { enrollInSubject } from "./actions";

// Reads the session cookie, so this route can't be prerendered into the
// static shell — let it block and render per request instead.
export const instant = false;

/** Subject catalogue for students: published subjects only. */
export default async function BrowseSubjectsPage({ searchParams }: PageProps<"/student/subjects">) {
  // The session check reads the clock (token expiry), which is unstable
  // during prerendering — stop the static shell here.
  await connection();

  const session = await academicPageSession();
  const params = await searchParams;
  const gradeParam = typeof params.grade === "string" ? params.grade : "";
  const notice = typeof params.notice === "string" ? params.notice : "";
  const grade = isGradeLevelValue(gradeParam) ? gradeParam : null;

  const isStudent = parseRoles(session.user.role).includes("student");

  const subjects = await prisma.subject.findMany({
    where: { published: true, ...(grade ? { gradeLevel: grade } : {}) },
    orderBy: [{ gradeLevel: "asc" }, { createdAt: "asc" }],
    include: {
      teacher: { select: { name: true } },
      modules: { include: { lessons: { select: { id: true } } } },
      // Which of these is the student already in (empty array for
      // non-students — they see the catalogue read-only).
      enrollments: {
        where: { studentId: session.user.id },
        select: { reviewStatus: true }
      }
    }
  });

  return (
    <main id="main-content" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-lg">Browse subjects</h1>
        <p className="text-sm text-[var(--sign-muted)]">
          Request enrollment. An administrator verifies access to each subject.
        </p>
      </div>

      {notice === "unavailable" ? (
        <NoticeBanner message={unavailableNotice} />
      ) : null}

      <nav aria-label="Filter by grade level" className="flex flex-wrap gap-2">
        {[{ value: null, label: "All grades" }, ...GRADE_LEVELS.map(value => ({ value, label: gradeLevelLabel(value) }))].map(({ value, label }) => {
          const active = grade === value;
          const colors = value ? gradeColor(value) : null;
          return (
            <Link
              key={label}
              href={value ? `/student/subjects?grade=${value}` : "/student/subjects"}
              aria-current={active || undefined}
              className={`inline-flex h-8 items-center gap-1.5 pointer-coarse:h-11 border px-2.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 ${
                active && colors
                  ? `${colors.tileClass} border-transparent`
                  : active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-input bg-background hover:bg-muted"
              }`}
            >
              {colors ? (
                <span aria-hidden className={`size-2.5 shrink-0 ${colors.swatchClass}`} />
              ) : null}
              {label}
            </Link>
          );
        })}
      </nav>

      {subjects.length === 0 ? (
        <Empty className="w-full">
          <EmptyHeader>
            <EmptyTitle>{grade ? `No ${gradeLevelLabel(grade)} subjects published yet` : "No subjects published yet"}</EmptyTitle>
            <EmptyDescription>
              Check back soon — teachers are still writing material.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {subjects.map((subject) => {
            const lessonCount = subject.modules.reduce(
              (total, module) => total + module.lessons.length,
              0
            );
            const status = subject.enrollments[0]?.reviewStatus;

            return (
              <Card key={subject.id}>
                <CardHeader>
                  <h2 className="font-heading text-sm font-medium">{subject.title}</h2>
                  <CardDescription>
                    <span
                      aria-hidden
                      className={`mr-1.5 inline-block size-2.5 align-[-1px] ${gradeColor(subject.gradeLevel).swatchClass}`}
                    />
                    {gradeLevelLabel(subject.gradeLevel)} · {subject.teacher.name} · {lessonCount} lessons
                  </CardDescription>
                </CardHeader>

                {subject.description ? (
                  <CardContent>{subject.description}</CardContent>
                ) : null}

                <CardFooter className="justify-between gap-2">
                  {status === "REJECTED" ? (
                  <>
                    <Badge variant="secondary">Request rejected</Badge>
                    <form action={enrollInSubject}>
                      <input type="hidden" name="subjectId" value={subject.id} />
                      <EnrollButton label="Request again" />
                    </form>
                  </>
                ) : status ? (
                    <Badge variant="secondary">{{ APPROVED: "Enrolled", PENDING: "Awaiting approval", REJECTED: "Request rejected" }[status]}</Badge>
                  ) : isStudent ? (
                    <form action={enrollInSubject}>
                      <input type="hidden" name="subjectId" value={subject.id} />
                      <EnrollButton />
                    </form>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      Students can request enrollment
                    </span>
                  )}
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}
    </main>
  );
}
