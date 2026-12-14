import { connection } from "next/server";
import { StudentShell } from "@/components/layouts/student-shell";
import { effectiveRoleLabel } from "@/components/layouts/workspace-config";
import { academicPageSession } from "@/lib/lms/access";
import { parseRoles } from "@/lib/roles";

export const instant = false;

/**
 * Every /student/* route renders in the shared DashboardShell (student
 * configuration), for students directly and for teacher/admin catalogue
 * viewers alike — the former AcademicShell fallback is gone. Page-level
 * gates still decide access (e.g. the dashboard requires a student);
 * the shell only reflects the viewer's effective role.
 */
export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const { user } = await academicPageSession();
  const roles = parseRoles(user.role);
  return (
    <StudentShell
      user={{
        name: user.name || user.email,
        image: user.image ?? null,
        roleLabel: effectiveRoleLabel(roles),
      }}
      roles={roles}
    >
      {children}
    </StudentShell>
  );
}
