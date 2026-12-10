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
            href={`/student/subjects/${subjectId}?term=${term}`}
            aria-current={term === current ? "page" : undefined}
            className={cn(
              "inline-flex min-h-7 items-center rounded-none border border-border px-3 py-1.5 text-xs pointer-coarse:min-h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              term === current
                ? "bg-primary text-primary-foreground"
                : "bg-card text-card-foreground hover:bg-accent"
            )}
          >
            {termLabel(term)}
            {finalized ? (
              <>
                <span aria-hidden="true"> ✓</span>
                <span className="sr-only"> (finalized)</span>
              </>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
