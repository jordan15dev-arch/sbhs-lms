import { academicPageSession } from "@/lib/lms/access";
import Link from "next/link";
import { connection } from "next/server";

import { Badge } from "@/components/ui/badge";
import { DashboardNav } from "@/components/dashboard/nav";
import { parseRoles } from "@/lib/roles";

// Reads the session cookie, so this route can't be prerendered into the
// static shell — let it block and render per request instead.


/**
 * Shared shell for every /dashboard/* route: session gate, greeting header,
 * role badges, and the section nav. Pages underneath only render their own
 * content.
 */
export default async function DashboardLayout({
  children
}: { children: React.ReactNode }) {
  // The session check reads the clock (token expiry), which is unstable
  // during prerendering — stop the static shell here.
  await connection();

  const session = await academicPageSession();
  const roles = parseRoles(session.user.role);

  return (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4 md:p-6">
        <header className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-base">Hello, {session.user.email}</p>
            {roles.map((role) => (
              <Badge key={role} variant="outline">
                {role}
              </Badge>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <DashboardNav
              showTeaching={roles.includes("teacher") || roles.includes("admin")}
              showAdmin={roles.includes("admin")}
            />

            <Link
              className="text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
              href="/auth/sign-out"
            >
              Sign Out
            </Link>
          </div>
        </header>

        {children}
      </div>
  );
}
