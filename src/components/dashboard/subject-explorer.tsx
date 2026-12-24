"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Search, SearchX, X } from "lucide-react";

import type { SubjectCardData } from "@/features/performance/student";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { SubjectCard } from "./subject-card";

const searchFormClass =
  "flex min-h-12 w-full items-center gap-2 rounded-[10px] border border-[var(--ov-line)] bg-[var(--ov-card)] pl-4 pr-1.5 focus-within:outline-none focus-within:ring-2 focus-within:ring-[var(--ov-focus)] focus-within:ring-offset-2 focus-within:ring-offset-[var(--ov-ground)] sm:w-80";
const searchInputClass =
  "h-11 w-full min-w-0 bg-transparent py-2 text-sm font-medium text-[var(--ov-fg)] outline-none placeholder:text-[var(--ov-muted)] [&::-webkit-search-cancel-button]:hidden";
const searchClearClass =
  "grid size-11 shrink-0 place-items-center rounded-[8px] text-[var(--ov-fg)] hover:bg-[var(--ov-tint)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)]";
const browseLinkClass =
  "inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-[10px] border border-[var(--ov-line)] bg-[var(--ov-card)] px-4 text-sm font-bold text-[var(--ov-fg)] transition-colors duration-200 hover:border-[var(--ov-accent)] hover:text-[var(--ov-accent-text)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ov-ground)]";

/**
 * Enrolled-subject list with instant client-side filtering (critique
 * F9): the previous `?q` form reloaded the whole dashboard, destroying
 * scroll and focus. Filtering now happens over the already-rendered
 * list; scope is labeled ("in your subjects"). `?q` still seeds the
 * initial value for shared links.
 */
export function SubjectExplorer({
  subjects,
  initialQuery,
}: {
  subjects: SubjectCardData[];
  initialQuery: string;
}) {
  const [query, setQuery] = useState(initialQuery);
  const inputRef = useRef<HTMLInputElement>(null);
  const trimmed = query.trim();
  const needle = trimmed.toLowerCase();
  const filtered = needle
    ? subjects.filter((subject) => subject.title.toLowerCase().includes(needle))
    : subjects;

  const clearSearch = () => {
    setQuery("");
    inputRef.current?.focus();
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[22px] font-extrabold tracking-tight">Your subjects</h2>
          <p className="mt-1 text-sm text-[var(--ov-muted)]" role="status">
            {trimmed
              ? `${filtered.length} ${filtered.length === 1 ? "subject matches" : "subjects match"} “${trimmed}” in your subjects`
              : "Track progress across your enrolled subjects."}
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
          <form
            role="search"
            className={searchFormClass}
            onSubmit={(event) => event.preventDefault()}
          >
            <Search size={18} aria-hidden className="shrink-0 text-[var(--ov-muted)]" />
            <input
              ref={inputRef}
              type="search"
              aria-label="Search your enrolled subjects"
              placeholder="Search your enrolled subjects…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className={searchInputClass}
            />
            {query ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={clearSearch}
                className={searchClearClass}
              >
                <X size={16} aria-hidden />
              </button>
            ) : null}
          </form>
          <Link href="/student/subjects" className={browseLinkClass}>
            Browse subjects <ArrowRight size={16} aria-hidden />
          </Link>
        </div>
      </div>
      {filtered.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {filtered.map((subject) => (
            <SubjectCard key={subject.id} subject={subject} />
          ))}
        </div>
      ) : (
        <Empty
          role="status"
          className="mt-4 w-full rounded-xl border border-[var(--ov-line)] bg-[var(--ov-card)] text-[var(--ov-fg)]"
        >
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SearchX aria-hidden />
            </EmptyMedia>
            <EmptyTitle className="text-base font-bold">
              No subjects match “{trimmed}”
            </EmptyTitle>
            <EmptyDescription>Try a different search.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button
              type="button"
              onClick={clearSearch}
              className="min-h-11 rounded-[10px] bg-[var(--ov-accent)] px-5 text-[var(--ov-accent-fg)] hover:bg-[var(--ov-accent)]/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ov-card)]"
            >
              Clear search
            </Button>
          </EmptyContent>
        </Empty>
      )}
    </>
  );
}
