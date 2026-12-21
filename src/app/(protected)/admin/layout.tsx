import { connection } from "next/server";

import { DashboardShell } from "@/components/layouts/dashboard-shell";
import {
  adminNavItems,
  effectiveRoleLabel,
  workspaceLinksForRoles,
} from "@/components/layouts/workspace-config";
import { academicPageSession } from "@/lib/lms/access";
import { pendingCounts } from "@/lib/lms/admin-queries";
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

  return (
    <DashboardShell
      brandHref="/admin"
      navGroups={[
        { label: "Administration", items: adminNavItems(counts.teachers + counts.enrollments + counts.sections) },
      ]}
      workspaceLinks={workspaceLinksForRoles(roles).filter(
        (link) => !link.href.startsWith("/admin"),
      )}
      user={{
        name: user.name || user.email,
        image: user.image ?? null,
        roleLabel: effectiveRoleLabel(roles),
      }}
    >
      {children}
    </DashboardShell>
  );
}
