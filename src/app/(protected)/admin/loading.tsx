/** Route-level skeleton while an admin page loads on slow connections. */
export default function AdminLoading() {
  return (
    <div role="status" aria-label="Loading" aria-busy="true" className="flex flex-col gap-4">
      <span className="sr-only">Loading…</span>
      <div aria-hidden="true" className="flex flex-col gap-2">
        <div className="bg-muted h-7 w-48 motion-safe:animate-pulse" />
        <div className="bg-muted h-4 w-64 max-w-full motion-safe:animate-pulse" />
      </div>
      <div aria-hidden="true" className="flex flex-col">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className="bg-muted/60 h-16 border-b motion-safe:animate-pulse" />
        ))}
      </div>
    </div>
  );
}
