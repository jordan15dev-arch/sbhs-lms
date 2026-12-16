import { connection } from "next/server";

import { TeacherShell } from "@/components/layouts/teacher-shell";
import { academicPageSession } from "@/lib/lms/access";
import { roleLabel } from "@/lib/lms/format";
import { getTeacherDashboard, getTeacherNavContext } from "@/lib/lms/teacher-queries";
import { parseRoles } from "@/lib/roles";

// Reads the session cookie, so this route can't be prerendered into the
// static shell — let it block and render per request instead.
export const instant = false;

/**
 * Session + role gate for every /teacher/* route — unchanged. Teachers work
 * here; admins enter read-only as Academic Oversight (Option C); everyone
 * else is sent back to their own dashboard.
 * The shell's subject navigation is built from the same authorized query
 * the dashboard page uses (owned subjects; all subjects for admins), plus
 * a read-only id map for nested-route context. No term-page query runs
 * here (`ensureSubjectTerm` runs in page queries only, and persists solely
 * for teacher write paths — Administrator oversight reads never write).
 */
export default async function TeacherLayout({
  children,
}: LayoutProps<"/teacher">) {
  await connection();

  const { user } = await academicPageSession(["teacher", "admin"]);
  const roles = parseRoles(user.role);
  const isAdmin = roles.includes("admin");

  const [{ subjects }, context] = await Promise.all([
    getTeacherDashboard(user.id, isAdmin),
    getTeacherNavContext(user.id, isAdmin),
  ]);

  return (
    <TeacherShell
      user={{
        name: user.name || user.email,
        image: user.image ?? null,
        // Effective-role label: an admin in Teaching still reads
        // "Administrator" in the account footer.
        roleLabel: roleLabel(roles[0] ?? user.role ?? ""),
      }}
      isAdmin={isAdmin}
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
