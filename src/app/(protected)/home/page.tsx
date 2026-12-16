import { academicPageSession } from "@/lib/lms/access";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { parseRoles } from "@/lib/roles";

export const metadata = { title: "Dashboard" };

// Reads the session cookie, so this route can't be prerendered into the
// static shell — let it block and render per request instead.
export const instant = false;

/**
 * Role dispatcher: /dashboard has no content of its own, it picks the
 * role-specific dashboard. The layout above already gates on session +
 * role, so this only resolves which sub-route to send them to.
 *
 * Precedence: student first (the view we're building out), then teacher,
 * then admin-only users.
 */
export default async function Dashboard() {
  // The session check reads the clock (token expiry), which is unstable
  // during prerendering — stop the static shell here.
  await connection();

  const session = await academicPageSession();

  const roles = parseRoles(session.user.role);

  if (roles.includes("student")) {
    redirect("/student");
  }

  if (roles.includes("teacher")) {
    redirect("/teacher");
  }

  // Admin-only accounts: the admin panel is the real destination.
  redirect("/admin");
}
