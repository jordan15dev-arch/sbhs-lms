import Link from "next/link";

import { PAGE_SIZE } from "@/lib/lms/admin-queries";
import { cn } from "@/lib/utils";
import { adminChromeFocusClass } from "./nav-chip";
import { PagerRange } from "./pager-range";

const pagerLink = cn(
  "inline-flex h-8 items-center pointer-coarse:min-h-11 border border-input bg-background px-2.5 text-xs font-medium hover:bg-muted",
  adminChromeFocusClass
);
const pagerDisabled = "inline-flex h-8 items-center pointer-coarse:min-h-11 border border-input px-2.5 text-xs font-medium text-muted-foreground opacity-50";

/**
 * Link-based pager for server-paged admin lists. There is no shared pager in
 * src/components/ui; this uses the shared admin chip focus grammar and keeps
 * every other search param in the href.
 */
export function Pager({ page, pageCount, total, label, makeHref }: {
  page: number;
  pageCount: number;
  total: number;
  label: string;
  makeHref: (page: number) => string;
}) {
  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, total);
  return (
    <nav aria-label={label} className="flex flex-wrap items-center justify-between gap-2">
      <PagerRange from={from} to={to} total={total} />
      <div className="flex gap-2">
        {page > 1 ? (
          <Link className={pagerLink} href={makeHref(page - 1)}>Previous</Link>
        ) : (
          <span aria-disabled="true" className={pagerDisabled}>Previous</span>
        )}
        {page < pageCount ? (
          <Link className={cn(pagerLink)} href={makeHref(page + 1)}>Next</Link>
        ) : (
          <span aria-disabled="true" className={pagerDisabled}>Next</span>
        )}
      </div>
    </nav>
  );
}
