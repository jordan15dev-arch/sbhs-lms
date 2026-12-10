import { connection } from "next/server";
import AcademicShell from "@/components/layouts/academic-shell";
import { StudentWorkspace } from "@/components/layouts/student-workspace";
import { academicPageSession } from "@/lib/lms/access";
import { parseRoles } from "@/lib/roles";

export const instant = false;

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const { user } = await academicPageSession();
  const roles = parseRoles(user.role);
  if (!roles.includes("student")) return <AcademicShell>{children}</AcademicShell>;
  return <StudentWorkspace name={user.name || user.email} image={user.image ?? null} teaching={roles.includes("teacher")} admin={roles.includes("admin")}>
    {children}
  </StudentWorkspace>;
}
