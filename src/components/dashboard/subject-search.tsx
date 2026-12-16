"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Search, X } from "lucide-react";
import { Suspense } from "react";

/**
 * Enrolled-subject search, distilled out of the sign bar (2026-12-16):
 * it only ever filtered this dashboard's subject list, so it now lives
 * in that list's header. Behaviour is the former header search verbatim
 * (Suspense fallback, ?q seeding, clear button, /student form action).
 */

const searchFormClass =
  "flex min-h-11 w-full items-center gap-2 border-2 border-[var(--sign-line)] bg-[var(--sign-card)] px-3 focus-within:outline-none focus-within:ring-2 focus-within:ring-[var(--sign-focus)] focus-within:ring-offset-2 focus-within:ring-offset-[var(--sign-ground)] sm:w-64";
const searchInputClass =
  "h-11 w-full min-w-0 bg-transparent py-2 text-sm font-medium text-[var(--sign-fg)] outline-none placeholder:text-[var(--sign-muted)]";
const searchClearClass =
  "grid size-11 shrink-0 place-items-center text-[var(--sign-fg)] hover:bg-[var(--sign-ground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sign-focus)]";

/** Search seeded from `?q` so the active query stays visible. */
function SearchField() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const query = searchParams.get("q") ?? "";

  return (
    <form action="/student" role="search" className={searchFormClass}>
      <Search size={18} aria-hidden className="shrink-0 text-[var(--sign-muted)]" />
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
          className={searchClearClass}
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
      <Search size={18} aria-hidden className="shrink-0 text-[var(--sign-muted)]" />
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

export function SubjectSearch() {
  return (
    <Suspense fallback={<SearchFallback />}>
      <SearchField />
    </Suspense>
  );
}
