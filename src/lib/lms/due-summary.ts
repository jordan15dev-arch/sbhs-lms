const weekMs = 7 * 24 * 60 * 60 * 1000;

/**
 * Split open-work rows into overdue vs due-within-7-days and pick the
 * items the dashboard names (overdue first, then soonest upcoming).
 * Pure: the caller fetches rows already bounded to `dueAt < now + 7d`
 * with the acceptance-window filter applied; this only classifies.
 */
export function summarizeDueItems<T extends { dueAt: Date | null }>(
  items: readonly T[],
  now: Date,
  limit = 3,
) {
  const weekEnd = now.getTime() + weekMs;
  const dated = items.filter(
    (item): item is T & { dueAt: Date } => item.dueAt !== null,
  );
  const overdue = dated.filter((item) => item.dueAt.getTime() < now.getTime());
  const upcoming = dated.filter(
    (item) =>
      item.dueAt.getTime() >= now.getTime() && item.dueAt.getTime() < weekEnd,
  );
  return {
    overdueCount: overdue.length,
    upcomingCount: upcoming.length,
    items: [...overdue, ...upcoming].slice(0, limit),
  };
}
