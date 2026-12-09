import { NextResponse, type NextRequest } from "next/server";

/** Preserve bookmarks and query strings from before the route reorganization. */
export function proxy(request: NextRequest) {
  const destination = request.nextUrl.clone();
  destination.pathname = destination.pathname.replace(/^\/dashboard\/?/, "/") || "/";
  if (destination.pathname === "/") destination.pathname = "/home";
  return NextResponse.redirect(destination);
}

export const config = {
  matcher: ["/dashboard", "/dashboard/student/:path*", "/dashboard/teacher/:path*", "/dashboard/admin/:path*"]
};
