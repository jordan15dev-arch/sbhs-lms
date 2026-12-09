import { academicPageSession } from "@/lib/lms/access";
import { connection } from "next/server";

import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { TeacherSubjectCard } from "@/components/lms/teacher/subject-card";
import { hasAnyRole } from "@/lib/roles";
import { getTeacherDashboard } from "@/lib/lms/teacher-queries";

export const instant = false;

/**
 * Teacher home: owned subjects (all subjects for admins) with module counts,
 * finalized terms and anything still awaiting grading.
 */
export default async function TeacherDashboardPage() {
  await connection();

  const session = await academicPageSession(["teacher", "admin"]);

  const isAdmin = hasAnyRole(session.user.role, ["admin"]);
  const { subjects } = await getTeacherDashboard(session.user.id, isAdmin);

  return (
    <section className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h2 className="text-lg font-medium">Your subjects</h2>
        <p className="text-sm text-muted-foreground">
          Pick a subject to manage its modules, lessons, assessments and
          grades.
        </p>
      </header>

      {subjects.length === 0 ? (
        <Empty className="w-full">
          <EmptyHeader>
            <EmptyTitle>No subjects yet</EmptyTitle>
            <EmptyDescription>
              Subjects are created from the admin panel.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {subjects.map((subject) => (
            <TeacherSubjectCard key={subject.id} subject={subject} />
          ))}
        </div>
      )}
    </section>
  );
}
