import Link from "next/link";
import { ArrowRight, Book } from "lucide-react";
import type { ContinueItem } from "@/features/performance/student";

export function ContinueCard({ item }: { item: ContinueItem }) {
  return <section aria-label="Continue learning" className="relative isolate flex min-h-[168px] flex-wrap items-center gap-5 overflow-hidden rounded-2xl border border-blue-300 bg-linear-to-r from-pink-100 to-white p-6 text-slate-950 after:absolute after:top-1/2 after:right-[6%] after:-z-10 after:size-56 after:-translate-y-1/2 after:rounded-full after:bg-indigo-50 dark:border-slate-700 dark:from-slate-900 dark:to-slate-900 dark:text-slate-50 dark:after:bg-slate-800">
    <Book size={56} className="rounded-xl bg-blue-700 p-4 text-white" aria-hidden />
    <div className="min-w-0 flex-1 basis-56">
      <div className="flex flex-wrap items-center gap-2 text-xs"><span className="rounded-full bg-blue-700 px-2 py-1 font-semibold text-white">Continue learning</span>
        {item.subject} · Module {item.module}</div>
      <h2 className="my-2 text-xl font-semibold">{item.title}</h2>
      <div className="max-w-sm"><div className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700" role="progressbar" aria-label={`${item.completed} of ${item.total} lessons complete`} aria-valuemin={0} aria-valuemax={item.total} aria-valuenow={item.completed}>
        <div className="h-full rounded-full bg-blue-700" style={{ width: `${100 * item.completed / item.total}%` }} /></div>
        <p className="mt-2 text-xs">{item.completed} of {item.total} lessons complete</p></div>
    </div>
    <Link href={item.href} className="flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-3 text-sm font-bold text-white hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 dark:focus-visible:ring-blue-300 dark:focus-visible:ring-offset-slate-900">
      Resume lesson <ArrowRight size={16} /></Link>
  </section>;
}
