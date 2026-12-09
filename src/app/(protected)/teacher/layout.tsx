import { academicPageSession } from "@/lib/lms/access";
import { connection } from "next/server";
import AcademicShell from "@/components/layouts/academic-shell";


// Reads the session cookie, so this route can't be prerendered into the
// static shell — let it block and render per request instead.
export const instant = false;

/**
 * Session + role gate for every /teacher/* route. Teachers and
 * admins work here; everyone else is sent back to their own dashboard.
 */
export default async function TeacherLayout({
  children
}: LayoutProps<"/teacher">) {
  await connection();

  await academicPageSession(["teacher", "admin"]);

  return <AcademicShell>{children}</AcademicShell>;
}
