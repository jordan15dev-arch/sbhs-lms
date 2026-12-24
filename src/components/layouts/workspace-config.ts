import { roleLabel } from "@/lib/lms/format";
import type { AppRole } from "@/lib/roles";
import type { DashboardNavItem } from "./dashboard-shell";

/**
 * Centralized, permission-aware workspace navigation configuration shared
 * by every DashboardShell wrapper (Admin, Teacher, Student, Settings).
 * Pure configuration: roles always come from the verified session in the
 * calling server layout, and each wrapper filters out its own workspace
 * home from the footer links. No queries live here.
 */

export function effectiveRole(roles: readonly AppRole[]): AppRole | null {
  if (roles.includes("admin")) return "admin";
  if (roles.includes("teacher")) return "teacher";
  if (roles.includes("student")) return "student";
  return roles[0] ?? null;
}

/** Account-footer label for the effective role (admin stays Administrator). */
export function effectiveRoleLabel(roles: readonly AppRole[]): string {
  const role = effectiveRole(roles);
  return role ? roleLabel(role) : "";
}

/**
 * Cross-workspace footer links a role may see: the catalogue (readable by
 * any academic session), Teaching (teacher) or Academic Oversight
 * (admin, read-only), Administration (admin), and My learning (student).
 * Callers filter their own home.
 */
export function workspaceLinksForRoles(roles: readonly AppRole[]): DashboardNavItem[] {
  const links: DashboardNavItem[] = [
    { href: "/student/subjects", label: "Browse subjects", icon: "learning" },
  ];
  if (roles.includes("student")) {
    links.push({ href: "/student", label: "Overview", icon: "learning" });
  }
  if (roles.includes("admin")) {
    // Option C: administrators enter the /teacher routes as read-only
    // Academic Oversight, never as teachers.
    links.push({ href: "/teacher", label: "Academic Oversight", icon: "teaching" });
  } else if (roles.includes("teacher")) {
    links.push({ href: "/teacher", label: "Teaching", icon: "teaching" });
  }
  if (roles.includes("admin")) {
    links.push({ href: "/admin", label: "Administration", icon: "admin" });
  }
  return links;
}

export const STUDENT_NAV_ITEMS: DashboardNavItem[] = [
  { href: "/student", label: "Overview", icon: "overview", exact: true },
  { href: "/student/subjects", label: "Browse subjects", icon: "subjects" },
  { href: "/student/sections", label: "Sections", icon: "users" },
  { href: "/student/calendar", label: "Deadlines", icon: "calendar" },
  { href: "/student/help", label: "Help", icon: "help" },
];

/** Omit pendingTotal where the caller must not run the counts query (Settings). */
export function adminNavItems(pendingTotal?: number): DashboardNavItem[] {
  return [
    { href: "/admin", label: "Overview", icon: "overview", exact: true },
    { href: "/admin/reviews", label: "Reviews", icon: "reviews", badge: pendingTotal },
    { href: "/admin/users", label: "Users", icon: "users" },
    { href: "/admin/subjects", label: "Subjects", icon: "subjects" },
    { href: "/admin/sections", label: "Sections", icon: "users" },
    { href: "/admin/history", label: "History", icon: "history" },
  ];
}
