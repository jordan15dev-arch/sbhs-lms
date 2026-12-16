import { viewMetadata } from "@/lib/view-metadata";
import { viewPaths } from "@better-auth-ui/core";
import { ensureSessionServer } from "@better-auth-ui/core/server";
import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { Admin } from "@/components/auth/admin/admin";
import { auth } from "@/server/auth/auth";
import { getQueryClient } from "@/lib/query-client";
import { requireSession } from "@/lib/lms/access";

// This route reads request headers to resolve the session, so it renders
// per-request — opt it out of instant-navigation validation. Root `Providers`
// also calls `useParams()`, which has no value during prerendering.
export const instant = false;

// Keep in sync with the plugins registered in `components/providers.tsx`.
const validAdminPaths = new Set<string>(Object.values(viewPaths.admin));

export async function generateMetadata({ params }: { params: Promise<{ path: string }> }) {
  return viewMetadata((await params).path, validAdminPaths);
}

export default async function AdminPage({
  params
}: {
  params: Promise<{ path: string }>;
}) {
  const { path } = await params;

  if (!validAdminPaths.has(path)) {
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
      `/auth/sign-in?redirectTo=${encodeURIComponent(`/admin/${path}`)}`
    );
  }

  // Platform-admin only: teachers and students get a 404, not a tease.
  if (!(await requireSession(["admin"])).ok) {
    notFound();
  }

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <main id="main-content">
        <Admin path={path} hideNav />
      </main>
    </HydrationBoundary>
  );
}
