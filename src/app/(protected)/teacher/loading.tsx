/**
 * Route-level skeleton while a teacher page loads on slow connections.
 * Mirrors the teacher dashboard rhythm (greeting, summary tiles,
 * panels, subjects) to minimize layout shift on arrival — the teacher
 * counterpart of the student canon `loading.tsx`.
 */
export default function TeacherLoading() {
  const block = "bg-[var(--ov-muted)]/25 rounded-xl motion-safe:animate-pulse";
  return (
    <div role="status" aria-label="Loading" className="flex flex-col gap-4">
      <span className="sr-only">Loading…</span>
      <div aria-hidden="true" className="flex flex-col gap-2">
        <div className="bg-[var(--ov-muted)]/25 h-8 w-56 rounded-[10px] motion-safe:animate-pulse" />
        <div className="bg-[var(--ov-muted)]/25 h-4 w-72 max-w-full rounded-[10px] motion-safe:animate-pulse" />
      </div>
      <div aria-hidden="true" className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <div className={`${block} h-32`} />
          <div className={`${block} h-32`} />
          <div className={`${block} h-32`} />
          <div className={`${block} h-32`} />
        </div>
        <div className={`${block} h-40`} />
        <div className={`${block} h-36`} />
        <div className="bg-[var(--ov-muted)]/25 mt-2 h-6 w-40 rounded-[10px] motion-safe:animate-pulse" />
        <div className="overflow-hidden rounded-xl motion-safe:animate-pulse">
          <div className="bg-[var(--ov-muted)]/35 h-12" />
          <div className="bg-[var(--ov-muted)]/25 h-28" />
        </div>
        <div className="overflow-hidden rounded-xl motion-safe:animate-pulse">
          <div className="bg-[var(--ov-muted)]/35 h-12" />
          <div className="bg-[var(--ov-muted)]/25 h-28" />
        </div>
      </div>
    </div>
  );
}
