import { connection } from "next/server";

import { DashboardShell, type DashboardNavItem } from "@/components/layouts/dashboard-shell";
import { academicPageSession } from "@/lib/lms/access";
import { pendingCounts } from "@/lib/lms/admin-queries";
import { roleLabel } from "@/lib/lms/format";
import { parseRoles } from "@/lib/roles";

// Reads the session cookie, so this route can't be prerendered into the
// static shell — let it block and render per request instead.
export const instant = false;

/**
 * The one admin shell (ADR 0001 §1, as amended 2026-12-14): the shared
 * DashboardShell with Administration navigation — Overview | Reviews |
 * Users | Subjects | History. Every /admin/* page renders inside this
 * single shell; the former academic-shell + chip-row arrangement and the
 * duplicate DashboardNav row are gone. The session gate below is the
 * authorization boundary; the shell only receives role-permitted links.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const { user } = await academicPageSession(["admin"]);
  const roles = parseRoles(user.role);
  const counts = await pendingCounts();

  const navItems: DashboardNavItem[] = [
    { href: "/admin", label: "Overview", icon: "overview", exact: true },
    {
      href: "/admin/reviews",
      label: "Reviews",
      icon: "reviews",
      badge: counts.teachers + counts.enrollments,
    },
    { href: "/admin/users", label: "Users", icon: "users" },
    { href: "/admin/subjects", label: "Subjects", icon: "subjects" },
    { href: "/admin/history", label: "History", icon: "history" },
  ];

  // Cross-workspace links mirror the teacher-layout permission (teachers
  // and admins) and student access; nothing the server would refuse.
  const workspaceLinks: DashboardNavItem[] = [];
  if (roles.includes("teacher") || roles.includes("admin")) {
    workspaceLinks.push({ href: "/teacher", label: "Teaching", icon: "teaching" });
  }
  if (roles.includes("student")) {
    workspaceLinks.push({ href: "/student", label: "My learning", icon: "learning" });
  }

  return (
    <DashboardShell
      brandHref="/admin"
      groupLabel="Administration"
      navLabel="Administration"
      navItems={navItems}
      workspaceLinks={workspaceLinks}
      user={{
        name: user.name || user.email,
        image: user.image ?? null,
        roleLabel: roleLabel(roles[0] ?? user.role ?? ""),
      }}
    >
      {children}
    </DashboardShell>
  );
}
