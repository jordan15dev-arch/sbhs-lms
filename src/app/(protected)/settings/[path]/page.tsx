import { viewMetadata } from "@/lib/view-metadata";
import { viewPaths } from "@better-auth-ui/core";
import { ensureSessionServer } from "@better-auth-ui/core/server";
import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { Settings } from "@/components/auth/settings/settings";
import { DashboardShell } from "@/components/layouts/dashboard-shell";
import { StudentShell } from "@/components/layouts/student-shell";
import {
  adminNavItems,
  effectiveRole,
  effectiveRoleLabel,
  workspaceLinksForRoles,
} from "@/components/layouts/workspace-config";
import { requireSession } from "@/lib/lms/access";
import { parseRoles } from "@/lib/roles";
import { auth } from "@/server/auth/auth";
import { organizationPlugin } from "@/features/auth/organization-plugin";
import { getQueryClient } from "@/lib/query-client";

// This route reads request headers to resolve the session, so it renders
// per-request — opt it out of instant-navigation validation. Root `Providers`
// also calls `useParams()`, which has no value during prerendering.
export const instant = false;

// Keep in sync with the plugins registered in `components/providers.tsx`.
const validSettingsPaths = new Set<string>([
  ...Object.values(viewPaths.settings),
  ...Object.values(organizationPlugin().viewPaths?.settings ?? {})
]);

export async function generateMetadata({ params }: { params: Promise<{ path: string }> }) {
  return viewMetadata((await params).path, validSettingsPaths);
}

export default async function SettingsPage({
  params
}: {
  params: Promise<{ path: string }>;
}) {
  const { path } = await params;

  if (!validSettingsPaths.has(path)) {
    notFound();
  }

  // The session check reads the clock (token expiry), which is unstable
  // during prerendering — stop the static shell here.
  await connection();

  const requestHeaders = await headers();
  const queryClient = getQueryClient();

  const session = await ensureSessionServer(queryClient, auth, {
    headers: requestHeaders
  });

  if (!session) {
    redirect(
      `/auth/sign-in?redirectTo=${encodeURIComponent(`/settings/${path}`)}`
    );
  }

  const academic = await requireSession();
  const roles = academic.ok ? parseRoles(academic.data.user.role) : [];
  const role = effectiveRole(roles);
  const accountUser = academic.ok ? academic.data.user : session.user;

  // Settings live inside the active authorized workspace's shell (1A):
  // static per-role navigation only — no dashboard/counts queries here.
  // The brand mark is the way back; footer links switch workspaces.
  // Students get the Yellow Signs StudentShell (2026-12-16); teacher and
  // admin keep the shared DashboardShell.
  const navGroups =
    role === "teacher"
      ? [{ label: "Teaching", items: [{ href: "/teacher", label: "Overview", icon: "teaching" as const, exact: true }] }]
      : role === "admin"
        ? [{ label: "Administration", items: adminNavItems() }]
        : [];

  const shellUser = {
    name: accountUser.name || accountUser.email,
    image: accountUser.image ?? null,
    roleLabel: effectiveRoleLabel(roles),
  };
  const settingsMain = (
    <main id="main-content" className="mx-auto w-full max-w-3xl">
      <h1 className="pb-3 text-lg font-medium">Settings</h1>
      <Settings path={path} />
    </main>
  );

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      {role === "student" ? (
        <StudentShell user={shellUser} roles={roles}>
          {settingsMain}
        </StudentShell>
      ) : (
        <DashboardShell
          variant={role === "teacher" ? "canon" : "default"}
          brandHref={role === "teacher" ? "/teacher" : role === "admin" ? "/admin" : "/student"}
          navGroups={navGroups}
          workspaceLinks={workspaceLinksForRoles(roles)}
          user={shellUser}
        >
          {settingsMain}
        </DashboardShell>
      )}
    </HydrationBoundary>
  );
}
