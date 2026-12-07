import Link from "next/link";

import { cn } from "@/lib/utils";
import { termLabel, TERM_ORDER, type TermValue } from "@/lib/lms/terms";
import type { TermView } from "@/lib/lms/student-queries";

/** All three terms always render; a missing row just shows default weights. */
export function TermTabs({
  subjectId,
  current,
  terms
}: {
  subjectId: string;
  current: TermValue;
  terms: TermView[];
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
            href={`/dashboard/student/subjects/${subjectId}?term=${term}`}
            className={cn(
              "rounded-none border border-border px-3 py-1.5 text-xs",
              term === current
                ? "bg-primary text-primary-foreground"
                : "bg-card text-card-foreground hover:bg-accent"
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
