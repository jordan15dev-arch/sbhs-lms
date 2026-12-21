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
 * this layout only picks chrome from the verified session roles and
 * runs no queries for student viewers.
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

  return (
    <StudentShell user={shellUser} roles={roles}>
      {children}
    </StudentShell>
  );
}
