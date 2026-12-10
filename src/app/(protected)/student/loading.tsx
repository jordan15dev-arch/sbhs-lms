/** Route-level skeleton while a student page loads on slow connections. */
export default function StudentLoading() {
  return (
    <div role="status" aria-label="Loading" className="flex flex-col gap-5">
      <span className="sr-only">Loading…</span>
      <div aria-hidden="true" className="flex flex-col gap-2">
        <div className="bg-muted h-7 w-48 motion-safe:animate-pulse" />
        <div className="bg-muted h-4 w-64 max-w-full motion-safe:animate-pulse" />
      </div>
      <div aria-hidden="true" className="flex flex-col gap-4">
        <div className="bg-muted/60 h-40 motion-safe:animate-pulse" />
        <div className="bg-muted/60 h-40 motion-safe:animate-pulse" />
      </div>
    </div>
  );
}
