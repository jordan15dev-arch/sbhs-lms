import Link from "next/link";
import { Check } from "lucide-react";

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
              "inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-bold transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset motion-reduce:transition-none",
              term === current
                ? "bg-[var(--ov-accent)] text-[var(--ov-accent-fg)] focus-visible:ring-[var(--ov-accent-fg)]"
                : "border border-[var(--ov-line)] bg-[var(--ov-card)] text-[var(--ov-fg)] hover:border-[var(--ov-accent)] hover:text-[var(--ov-accent-text)] focus-visible:ring-[var(--ov-focus)]"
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
