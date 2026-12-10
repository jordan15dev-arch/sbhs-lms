import { viewPaths } from "@better-auth-ui/core";
import { ensureSessionServer } from "@better-auth-ui/core/server";
import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { Settings } from "@/components/auth/settings/settings";
import { Button } from "@/components/ui/button";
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
  const back = roles.includes("student")
    ? { href: "/student", label: "Back to your student overview" }
    : roles.includes("teacher")
      ? { href: "/teacher", label: "Back to your teaching dashboard" }
      : roles.includes("admin")
        ? { href: "/admin", label: "Back to admin" }
        : { href: "/", label: "Back" };

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <main id="main-content" className="w-full max-w-3xl mx-auto p-4 md:p-6">
        <div className="flex items-center justify-between gap-2 pb-3">
          <h1 className="text-lg font-medium">Settings</h1>
          <Button
            variant="ghost"
            size="sm"
            nativeButton={false}
            className="pointer-coarse:h-11"
            render={<Link href={back.href} aria-label={back.label} />}
          >
            <ArrowLeft data-icon="inline-start" />
            Back
          </Button>
        </div>
        <Settings path={path} />
      </main>
    </HydrationBoundary>
  );
}
