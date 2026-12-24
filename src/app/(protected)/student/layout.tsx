import { connection } from "next/server";
import { StudentShell } from "@/components/layouts/student-shell";
import { TeacherShell } from "@/components/layouts/teacher-shell";
import { DashboardShell } from "@/components/layouts/dashboard-shell";
import {
  adminNavItems,
  effectiveRole,
  effectiveRoleLabel,
  workspaceLinksForRoles,
} from "@/components/layouts/workspace-config";
import { academicPageSession } from "@/lib/lms/access";
import { getTeacherDashboard, getTeacherNavContext } from "@/lib/lms/teacher-queries";
import { pendingCounts } from "@/lib/lms/admin-queries";
import { parseRoles } from "@/lib/roles";
import { prisma } from "@/server/db/prisma";

/**
 * The student's theme grade for the overhaul accent (owner-directed):
 * the most frequent grade level across approved enrollments, ties
 * broken by most recent enrollment. Null when the student has no
 * approved enrollments yet — the shell falls back to the blue default.
 */
async function studentThemeGrade(studentId: string): Promise<string | null> {
  const enrollments = await prisma.enrollment.findMany({
    where: { studentId, reviewStatus: "APPROVED" },
    orderBy: { enrolledAt: "desc" },
    select: {
      subject: {
        select: {
          subjectDefinition: {
            select: { gradeLevel: { select: { code: true } } },
          },
        },
      },
    },
  });
  const counts = new Map<string, number>();
  for (const enrollment of enrollments) {
    const code = enrollment.subject.subjectDefinition?.gradeLevel?.code;
    if (code) counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  let themeGrade: string | null = null;
  let best = 0;
  for (const enrollment of enrollments) {
    const code = enrollment.subject.subjectDefinition?.gradeLevel?.code;
    const count = code ? (counts.get(code) ?? 0) : 0;
    if (code && count > best) {
      best = count;
      themeGrade = code;
    }
  }
  return themeGrade;
}

export const instant = false;

/**
 * Route shell follows the viewer's effective role (2026-12-16 fix):
 * students get the Yellow Signs StudentShell; a teacher browsing the
 * catalogue (`/student/subjects` is reachable by any academic session)
 * gets the Teacher sign shell with its sidebar/account navigation; an
 * administrator gets the Admin DashboardShell. Previously every viewer
 * was wrapped in StudentShell, so teachers/admins saw student
 * destinations (and a phone bottom bar) on the catalogue. Page-level
 * gates still decide access (e.g. the dashboard requires a student);
 * this layout only picks chrome from the verified session roles. For
 * student viewers it also derives the grade-theme accent (one small
 * enrollment query) — see `studentThemeGrade` above.
 */
export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const { user } = await academicPageSession();
  const roles = parseRoles(user.role);
  const role = effectiveRole(roles);
  const shellUser = {
    name: user.name || user.email,
    image: user.image ?? null,
    roleLabel: effectiveRoleLabel(roles),
  };

  if (role === "teacher") {
    const [{ subjects }, context] = await Promise.all([
      getTeacherDashboard(user.id, false),
      getTeacherNavContext(user.id, false),
    ]);
    return (
      <TeacherShell
        user={shellUser}
        isAdmin={false}
        subjects={subjects.map((subject) => ({
          id: subject.id,
          title: subject.title,
          pendingGrading: subject.pendingGrading,
        }))}
        context={context}
      >
        {children}
      </TeacherShell>
    );
  }

  if (role === "admin") {
    const counts = await pendingCounts();
    return (
      <DashboardShell
        brandHref="/admin"
        navGroups={[
          {
            label: "Administration",
            items: adminNavItems(counts.teachers + counts.enrollments + counts.sections),
          },
        ]}
        workspaceLinks={workspaceLinksForRoles(roles).filter(
          (link) => !link.href.startsWith("/admin"),
        )}
        user={shellUser}
      >
        {children}
      </DashboardShell>
    );
  }

  const themeGrade = await studentThemeGrade(user.id);

  return (
    <StudentShell user={shellUser} roles={roles} themeGrade={themeGrade}>
      {children}
    </StudentShell>
  );
}
