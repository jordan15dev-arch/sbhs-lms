import Link from "next/link";
import { Check } from "lucide-react";

import { cn } from "@/lib/utils";
import { termLabel, TERM_ORDER } from "@/lib/lms/terms";

/** Links to the three terms of a subject, marking the finalized ones. */
export function TermNav({
  subjectId,
  current,
  terms
}: {
  subjectId: string;
  current: string;
  terms: { term: string; finalizedAt: Date | null }[];
}) {
  const byTerm = new Map(terms.map((row) => [row.term, row]));

  return (
    <nav className="flex flex-wrap gap-2" aria-label="Terms">
      {TERM_ORDER.map((term) => {
        const row = byTerm.get(term);
        const finalized = Boolean(row?.finalizedAt);

        return (
          <Link
            key={term}
            href={`/teacher/subjects/${subjectId}/terms/${term}`}
            aria-current={term === current ? "page" : undefined}
            className={cn(
              "inline-flex min-h-11 items-center gap-1.5 border-2 px-3.5 text-sm font-bold transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset motion-reduce:transition-none",
              term === current
                ? "border-transparent bg-[var(--sign-panel)] text-[var(--sign-paper)] focus-visible:ring-[var(--sign-paper)]"
                : "border-[var(--sign-line)] bg-[var(--sign-card)] text-[var(--sign-fg)] hover:bg-[var(--sign-ground)] focus-visible:ring-[var(--sign-focus)]"
            )}
          >
            {termLabel(term)}
            {finalized ? (
              <>
                <Check size={14} aria-hidden className="shrink-0" />{" "}
                <span className="sr-only">(finalized)</span>
              </>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
