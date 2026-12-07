import { ensureSessionServer } from "@better-auth-ui/core/server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { auth } from "@/lib/auth";
import { getQueryClient } from "@/lib/query-client";
import { hasAnyRole } from "@/lib/roles";

// Reads the session cookie, so this route can't be prerendered into the
// static shell — let it block and render per request instead.
export const instant = false;

/**
 * Session + role gate for every /dashboard/teacher/* route. Teachers and
 * admins work here; everyone else is sent back to their own dashboard.
 */
export default async function TeacherLayout({
  children
}: LayoutProps<"/dashboard/teacher">) {
  await connection();

  const queryClient = getQueryClient();

  const session = await ensureSessionServer(queryClient, auth, {
    headers: await headers()
  });

  if (!session) {
    redirect("/auth/sign-in?redirectTo=/dashboard/teacher");
  }

  if (!hasAnyRole(session.user.role, ["teacher", "admin"])) {
    redirect("/dashboard");
  }

  return <>{children}</>;
}
