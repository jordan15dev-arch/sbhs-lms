import Link from "next/link";
import { ArrowRight, Book } from "lucide-react";
import type { ContinueItem } from "@/features/performance/student";

export function ContinueCard({ item }: { item: ContinueItem }) {
  return <section aria-label="Continue learning" className="relative isolate flex flex-wrap items-center gap-5 overflow-hidden rounded-none border bg-card p-6 text-card-foreground">
    <Book size={40} className="rounded-none bg-primary p-3 text-primary-foreground" aria-hidden />
    <div className="min-w-0 flex-1 basis-56">
      <div className="flex flex-wrap items-center gap-2 text-xs"><span className="rounded-none bg-primary px-2 py-1 font-semibold text-primary-foreground">Continue learning</span>
        {item.subject} · Module {item.module}</div>
      <h2 className="my-2 text-xl font-semibold">{item.title}</h2>
      <div className="max-w-sm"><div className="h-1.5 overflow-hidden rounded-none bg-muted" role="progressbar" aria-label={`${item.completed} of ${item.total} lessons complete`} aria-valuemin={0} aria-valuemax={item.total} aria-valuenow={item.completed}>
        <div className="h-full rounded-none bg-primary" style={{ width: `${100 * item.completed / item.total}%` }} /></div>
        <p className="mt-2 text-xs">{item.completed} of {item.total} lessons complete</p></div>
    </div>
    <Link href={item.href} className="flex min-h-11 items-center gap-2 rounded-none bg-primary px-4 py-3 text-sm font-bold text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
      Resume lesson <ArrowRight size={16} /></Link>
  </section>;
}

/**
 * Shown when the student has enrolled subjects but no next lesson to resume
 * in the current term (term complete or finalized). Copy is scoped to
 * "this term" — it makes no claim about grades or earlier terms.
 */
export function CaughtUpCard() {
  return <section aria-label="Continue learning" className="relative isolate flex flex-wrap items-center gap-5 overflow-hidden rounded-none border bg-card p-6 text-card-foreground">
    <div className="min-w-0 flex-1 basis-56">
      <span className="rounded-none bg-primary px-2 py-1 text-xs font-semibold text-primary-foreground">Continue learning</span>
      <h2 className="my-2 text-xl font-semibold">Nothing new to resume this term</h2>
      <p className="text-sm text-muted-foreground">Pick a subject below to review earlier lessons, or browse the catalogue for more.</p>
    </div>
    <Link href="/student/subjects" className="flex min-h-11 items-center gap-2 rounded-none bg-primary px-4 py-3 text-sm font-bold text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
      Browse subjects <ArrowRight size={16} /></Link>
  </section>;
}
