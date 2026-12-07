import Link from "next/link";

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
            href={`/dashboard/teacher/subjects/${subjectId}/terms/${term}`}
            className={cn(
              "rounded-none border border-border px-3 py-1.5 text-xs",
              term === current
                ? "bg-primary text-primary-foreground"
                : "bg-card text-card-foreground hover:bg-accent",
              finalized && "opacity-70"
            )}
          >
            {termLabel(term)}
            {finalized ? " ✓" : ""}
          </Link>
        );
      })}
    </nav>
  );
}
