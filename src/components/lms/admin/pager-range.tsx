/**
 * Shared "Showing x–y of z" range for paged Admin lists (Phase 4, F10).
 * Kept in its own client-safe module: the server Pager and the client Users
 * table both render it, and importing it must not pull server-only query
 * code (PAGE_SIZE/prisma) into the client bundle. The range is a polite
 * live region so page changes are announced on both surfaces.
 */
export function PagerRange({ from, to, total }: {
  from: number;
  to: number;
  total: number;
}) {
  return (
    <p aria-live="polite" className="text-xs text-muted-foreground tabular-nums">
      Showing {from}–{to} of {total}
    </p>
  );
}
