import { ensureSessionServer } from "@better-auth-ui/core/server";
import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { Badge } from "@/components/ui/badge";
import { DashboardNav } from "@/components/dashboard/nav";
import { auth } from "@/lib/auth";
import { getQueryClient } from "@/lib/query-client";
import { parseRoles } from "@/lib/roles";

// Reads the session cookie, so this route can't be prerendered into the
// static shell — let it block and render per request instead.
export const instant = false;

/**
 * Shared shell for every /dashboard/* route: session gate, greeting header,
 * role badges, and the section nav. Pages underneath only render their own
 * content.
 */
export default async function DashboardLayout({
  children
}: LayoutProps<"/dashboard">) {
  // The session check reads the clock (token expiry), which is unstable
  // during prerendering — stop the static shell here.
  await connection();

  const queryClient = getQueryClient();

  const session = await ensureSessionServer(queryClient, auth, {
    headers: await headers()
  });

  if (!session) {
    redirect("/auth/sign-in?redirectTo=/dashboard");
  }

  const roles = parseRoles(session.user.role);

  // Signed in but never picked a role — send them to the picker.
  if (roles.length === 0) {
    redirect("/onboarding/role");
  }

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4 md:p-6">
        <header className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl">Hello, {session.user.email}</h1>
            {roles.map((role) => (
              <Badge key={role} variant="outline">
                {role}
              </Badge>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <DashboardNav />

            <Link
              className="text-sm underline underline-offset-4"
              href="/auth/sign-out"
            >
              Sign Out
            </Link>
          </div>
        </header>

        {children}
      </div>
    </HydrationBoundary>
  );
}
