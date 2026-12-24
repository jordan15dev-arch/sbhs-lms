import Link from "next/link";
import { ChevronRight, Clock } from "lucide-react";

import type { DashboardDueItem } from "@/features/performance/student";
import { dueHint, formatDateTime } from "@/lib/lms/format";

/**
 * Due-status panel (critique F1/F3): always names the counts —
 * overdue separately from the next 7 days, with a positive zero
 * state — and links the nearest open items straight to their
 * assessment pages. Hard cutoffs (`acceptUntil` past `dueAt`) are
 * labeled "closes …" instead of being conflated with the due date.
 */
export function DuePanel({
  overdueCount,
  upcomingCount,
  items,
  now,
}: {
  overdueCount: number;
  upcomingCount: number;
  items: DashboardDueItem[];
  now: Date;
}) {
  return (
    <section
      aria-labelledby="due-soon-heading"
      className="overflow-hidden rounded-xl border border-[var(--ov-line)] bg-[var(--ov-card)]"
    >
      <div className="flex items-center gap-3 px-4 py-3 sm:px-5">
        <span
          aria-hidden
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--ov-amber-bg)] text-[var(--ov-amber-fg)]"
        >
          <Clock size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="due-soon-heading" className="text-base font-extrabold tracking-tight">
            Due soon
          </h2>
          <p className="text-sm text-[var(--ov-muted)]">
            {overdueCount > 0 ? (
              <>
                <span className="font-bold text-[var(--ov-amber-fg)]">
                  {overdueCount} overdue
                </span>
                {upcomingCount > 0 && <> · {upcomingCount} due in the next 7 days</>}
              </>
            ) : upcomingCount > 0 ? (
              <>{upcomingCount} due in the next 7 days</>
            ) : (
              <>Nothing due in the next 7 days</>
            )}
          </p>
        </div>
        <Link
          href="/student/calendar"
          className="inline-flex min-h-11 shrink-0 items-center font-bold text-[var(--ov-accent-text)] underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ov-card)]"
        >
          View all deadlines
        </Link>
      </div>
      {items.length > 0 && (
        <ul className="border-t border-[var(--ov-line)]">
          {items.map((item) => {
            const isOverdue = item.dueAt !== null && item.dueAt.getTime() < now.getTime();
            const closes =
              item.acceptUntil !== null &&
              item.dueAt !== null &&
              item.acceptUntil.getTime() !== item.dueAt.getTime()
                ? ` · closes ${formatDateTime(item.acceptUntil)}`
                : "";
            return (
              <li key={item.id} className="border-b border-[var(--ov-line)] last:border-b-0">
                <Link
                  href={`/student/assessments/${item.id}`}
                  className="group flex min-h-14 items-center gap-3 px-4 py-2.5 transition-colors duration-200 hover:bg-[var(--ov-tint)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ov-focus)]"
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-bold leading-snug group-hover:underline">
                        {item.title}
                      </span>
                      {isOverdue && (
                        <span className="rounded-full bg-[var(--ov-amber-bg)] px-2 py-0.5 text-xs font-extrabold text-[var(--ov-amber-fg)]">
                          Overdue
                        </span>
                      )}
                    </span>
                    <span className="text-xs text-[var(--ov-tint-fg)]">
                      {item.subject} · {dueHint(item.dueAt, now)} · {formatDateTime(item.dueAt)}
                      {closes}
                    </span>
                  </span>
                  <ChevronRight
                    size={18}
                    aria-hidden
                    className="shrink-0 text-[var(--ov-muted)] transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
                  />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {overdueCount + upcomingCount > items.length && (
        <p className="border-t border-[var(--ov-line)] px-4 py-2.5 text-xs font-semibold text-[var(--ov-muted)] sm:px-5">
          Showing {items.length} of {overdueCount + upcomingCount} open deadlines
        </p>
      )}
    </section>
  );
}
