import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { ContinueItem } from "@/features/performance/student";
import { gradeThemeTokensClass } from "./grade-color";

/**
 * Continue-learning banner (canon overhaul): the next lesson themed by
 * its own subject's grade (critique F5) — the hero re-declares that
 * grade's token set locally, so the band and Resume button match the
 * subject's card band even when the shell accent follows another grade.
 * Wide screens lay it out as a band with the action at the right edge;
 * phones stack it — the button never changes.
 */
export function ContinueCard({ item }: { item: ContinueItem }) {
  const percent = item.total > 0 ? (item.completed / item.total) * 100 : 0;

  return (
    <section
      aria-label="Continue learning"
      className={`rounded-xl border border-[var(--ov-line)] bg-[var(--ov-hero-bg)] text-[var(--ov-hero-fg)] ${gradeThemeTokensClass(item.gradeLevel)}`}
    >
      <div className="flex flex-col p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h2 className="text-2xl font-extrabold leading-tight tracking-tight sm:text-[28px]">
            Next: {item.subject}
          </h2>
          <p className="mt-2.5 flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-[var(--ov-hero-fg)]/25 px-2.5 py-1 text-xs font-bold">
              Module {item.module}
            </span>
            <span className="text-base font-semibold leading-snug">{item.title}</span>
          </p>

          <div
            className="mt-4 max-w-md"
            role="progressbar"
            aria-label={`${item.completed} of ${item.total} lessons complete in this module`}
            aria-valuemin={0}
            aria-valuemax={item.total}
            aria-valuenow={item.completed}
          >
            <span aria-hidden className="block h-2 w-full rounded-full bg-[var(--ov-hero-fg)]/15">
              <span
                className="block h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none"
                style={{ width: `${percent}%`, backgroundColor: "var(--ov-accent-text)" }}
              />
            </span>
          </div>
          <p className="mt-2 text-sm font-medium text-[var(--ov-hero-muted)]">
            {item.completed} of {item.total} lessons complete in this module
          </p>
        </div>

        <Link
          href={item.href}
          className="mt-5 inline-flex min-h-11 shrink-0 items-center gap-2 self-start rounded-[10px] bg-[var(--ov-accent)] px-5 text-sm font-bold text-[var(--ov-accent-fg)] transition duration-200 hover:bg-[var(--ov-accent)]/90 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ov-hero-bg)] lg:mt-0 lg:self-center"
        >
          Resume lesson
          <ArrowRight size={16} aria-hidden />
        </Link>
      </div>
    </section>
  );
}

/**
 * Shown when the student has enrolled subjects but no next lesson to resume
 * in the current term (term complete or finalized). Copy is scoped to
 * "this term" — it makes no claim about grades or earlier terms.
 */
export function CaughtUpCard() {
  return (
    <section
      aria-label="Continue learning"
      className="rounded-xl border border-[var(--ov-line)] bg-[var(--ov-card)] text-[var(--ov-fg)]"
    >
      <div className="flex flex-col p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h2 className="text-2xl font-extrabold leading-tight tracking-tight sm:text-[28px]">
            You&rsquo;re caught up this term
          </h2>
          <p className="mt-2 max-w-md text-sm text-[var(--ov-muted)]">
            Pick a subject below to review earlier lessons.
          </p>
        </div>
        <div className="mt-5 flex shrink-0 flex-col gap-2 self-start lg:mt-0 lg:self-center lg:items-end">
          <Link
            href="#subjects"
            className="inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-[var(--ov-accent)] px-5 text-sm font-bold text-[var(--ov-accent-fg)] transition duration-200 hover:bg-[var(--ov-accent)]/90 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ov-card)]"
          >
            Review your subjects
            <ArrowRight size={16} aria-hidden />
          </Link>
          <Link
            href="/student/subjects"
            className="inline-flex min-h-11 items-center font-bold text-[var(--ov-accent-text)] underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ov-card)]"
          >
            Browse subjects
          </Link>
        </div>
      </div>
    </section>
  );
}
