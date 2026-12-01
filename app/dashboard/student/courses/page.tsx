import { ensureSessionServer } from "@better-auth-ui/core/server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getQueryClient } from "@/lib/query-client";
import { parseRoles } from "@/lib/roles";

import { enrollInCourse } from "./actions";

// Reads the session cookie, so this route can't be prerendered into the
// static shell — let it block and render per request instead.
export const instant = false;

/** Course catalogue for students: published courses only. */
export default async function BrowseCoursesPage() {
  // The session check reads the clock (token expiry), which is unstable
  // during prerendering — stop the static shell here.
  await connection();

  const queryClient = getQueryClient();

  const session = await ensureSessionServer(queryClient, auth, {
    headers: await headers()
  });

  if (!session) {
    redirect("/auth/sign-in?redirectTo=/dashboard/student/courses");
  }

  const isStudent = parseRoles(session.user.role).includes("student");

  const courses = await prisma.course.findMany({
    where: { published: true },
    orderBy: { createdAt: "asc" },
    include: {
      teacher: { select: { name: true } },
      modules: { include: { lessons: { select: { id: true } } } },
      // Which of these is the student already in (empty array for
      // non-students — they see the catalogue read-only).
      enrollments: {
        where: { studentId: session.user.id },
        select: { id: true }
      }
    }
  });

  return (
    <main className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg">Browse courses</h2>
        <p className="text-sm text-muted-foreground">
          Enroll to start tracking your progress.
        </p>
      </div>

      {courses.length === 0 ? (
        <Empty className="w-full">
          <EmptyHeader>
            <EmptyTitle>No courses published yet</EmptyTitle>
            <EmptyDescription>
              Check back soon — teachers are still writing material.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {courses.map((course) => {
            const lessonCount = course.modules.reduce(
              (total, module) => total + module.lessons.length,
              0
            );
            const enrolled = course.enrollments.length > 0;

            return (
              <Card key={course.id}>
                <CardHeader>
                  <CardTitle>{course.title}</CardTitle>
                  <CardDescription>
                    {course.teacher.name} · {lessonCount} lessons
                  </CardDescription>
                </CardHeader>

                {course.description ? (
                  <CardContent>{course.description}</CardContent>
                ) : null}

                <CardFooter className="justify-between gap-2">
                  {enrolled ? (
                    <Badge variant="secondary">Enrolled</Badge>
                  ) : isStudent ? (
                    <form action={enrollInCourse}>
                      <input type="hidden" name="courseId" value={course.id} />
                      <Button type="submit">Enroll</Button>
                    </form>
                  ) : (
                    <Badge variant="outline">Sign in as a student</Badge>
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
