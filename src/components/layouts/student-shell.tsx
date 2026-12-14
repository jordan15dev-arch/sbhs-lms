"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Search, X } from "lucide-react";
import { Suspense, type ReactNode } from "react";

import type { AppRole } from "@/lib/roles";
import { DashboardShell } from "./dashboard-shell";
import { STUDENT_NAV_ITEMS, workspaceLinksForRoles } from "./workspace-config";

/**
 * Student workspace configuration of the shared DashboardShell, replacing
 * StudentWorkspace. The enrolled-subjects header search is moved verbatim
 * (Suspense fallback, ?q seeding, clear button, /student form action) and
 * renders only for students — for teacher/admin viewers the catalogue is
 * read-only, so the student-only control is omitted. Account role label
 * is the effective role (no longer a hardcoded "Student").
 */

const searchFormClass =
  "flex min-w-0 flex-1 items-center gap-2 focus-within:outline-none focus-within:ring-2 focus-within:ring-ring";
const searchInputClass =
  "h-10 w-full max-w-sm bg-transparent py-2 text-sm outline-none pointer-coarse:h-11";

/** Header search seeded from `?q` so the active query stays visible. */
function SearchField() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const query = searchParams.get("q") ?? "";

  return (
    <form action="/student" role="search" className={searchFormClass}>
      <Search size={18} aria-hidden />
      <input
        key={query}
        name="q"
        type="search"
        aria-label="Search enrolled subjects"
        placeholder="Search your enrolled subjects…"
        defaultValue={query}
        className={searchInputClass}
      />
      {query ? (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => router.push("/student")}
          className="grid size-8 shrink-0 place-items-center pointer-coarse:size-11 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X size={16} aria-hidden />
        </button>
      ) : null}
    </form>
  );
}

function SearchFallback() {
  return (
    <form action="/student" role="search" className={searchFormClass}>
      <Search size={18} aria-hidden />
      <input
        name="q"
        type="search"
        aria-label="Search enrolled subjects"
        placeholder="Search your enrolled subjects…"
        className={searchInputClass}
      />
    </form>
  );
}

export function StudentShell({
  user,
  roles,
  children,
}: {
  user: { name: string; image?: string | null; roleLabel: string };
  roles: AppRole[];
  children: ReactNode;
}) {
  const isStudent = roles.includes("student");
  return (
    <DashboardShell
      brandHref="/student"
      navGroups={[{ label: "Workspace", items: STUDENT_NAV_ITEMS }]}
      workspaceLinks={workspaceLinksForRoles(roles).filter(
        (link) => !link.href.startsWith("/student"),
      )}
      headerSearch={
        isStudent ? (
          <Suspense fallback={<SearchFallback />}>
            <SearchField />
          </Suspense>
        ) : undefined
      }
      user={user}
    >
      {children}
    </DashboardShell>
  );
}
