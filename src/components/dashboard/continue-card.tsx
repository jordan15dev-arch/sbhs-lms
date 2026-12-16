import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { ContinueItem } from "@/features/performance/student";

const MAX_SEGMENTS = 12;

/**
 * Yellow Signs wayfinding band: the next lesson is the sign to follow.
 * Yellow is reserved for wayfinding (this band + the due band) only.
 */
export function ContinueCard({ item }: { item: ContinueItem }) {
  const segments = item.total > 0 ? Math.min(item.total, MAX_SEGMENTS) : 0;
  const filled =
    item.total > 0 && item.completed > 0
      ? Math.max(1, Math.min(segments, Math.round((segments * item.completed) / item.total)))
      : 0;

  return (
    <section
      aria-label="Continue learning"
      className="flex overflow-hidden bg-[var(--sign-yellow)] text-[var(--sign-black)] shadow-[0_10px_24px_rgba(11,11,11,0.18)]"
    >
      <div className="min-w-0 flex-1 p-5 sm:p-6">
        <h2 className="[font-family:var(--font-display)] text-[28px] font-extrabold leading-[1.05] sm:text-4xl">
          {item.subject}
        </h2>
        <p className="mt-1.5 text-lg font-bold leading-snug">
          Module {item.module} — {item.title}
        </p>

        <div
          className="mt-4 flex max-w-xs gap-1.5"
          role="progressbar"
          aria-label={`${item.completed} of ${item.total} lessons complete`}
          aria-valuemin={0}
          aria-valuemax={item.total}
          aria-valuenow={item.completed}
        >
          {Array.from({ length: segments }, (_, i) => (
            <span
              key={i}
              data-seg={i < filled ? "on" : ""}
              aria-hidden
              className="h-2 flex-1 bg-black/25 transition-[background-color] duration-300 motion-reduce:transition-none"
              style={i < filled ? { backgroundColor: "var(--sign-black)" } : undefined}
            />
          ))}
        </div>
        <p className="mt-2 text-sm font-semibold text-black/70">
          {item.completed} of {item.total} lessons complete
        </p>

        <Link
          href={item.href}
          className="mt-5 inline-flex min-h-11 items-center gap-2 bg-[var(--sign-black)] px-6 text-base font-bold text-[var(--sign-yellow)] transition duration-200 hover:brightness-125 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sign-black)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sign-yellow)]"
        >
          <span
            aria-hidden
            className="flex size-6 items-center justify-center border border-[var(--sign-yellow)]"
          >
            <ArrowRight size={15} />
          </span>
          Resume lesson
        </Link>
      </div>

      {/* Edge-locked arrow square: the wayfinding pictogram. */}
      <div
        aria-hidden
        className="flex w-12 shrink-0 items-center justify-center bg-[var(--sign-black)] text-[var(--sign-yellow)] sm:w-16"
      >
        <ArrowRight size={28} strokeWidth={2.5} />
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
      className="flex overflow-hidden bg-[var(--sign-black)] text-[var(--sign-paper)] shadow-[0_10px_24px_rgba(11,11,11,0.25)]"
    >
      <div className="min-w-0 flex-1 p-5 sm:p-6">
        <h2 className="[font-family:var(--font-display)] text-2xl font-extrabold leading-tight sm:text-3xl">
          Nothing new to resume this term
        </h2>
        <p className="mt-2 max-w-md text-sm text-[var(--sign-paper)]/75">
          Pick a subject below to review earlier lessons, or browse the catalogue for more.
        </p>
        <Link
          href="/student/subjects"
          className="mt-5 inline-flex min-h-11 items-center gap-2 bg-[var(--sign-yellow)] px-6 text-base font-bold text-[var(--sign-black)] transition duration-200 hover:brightness-105 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sign-yellow)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sign-black)]"
        >
          <span
            aria-hidden
            className="flex size-6 items-center justify-center border border-[var(--sign-black)]"
          >
            <ArrowRight size={15} />
          </span>
          Browse subjects
        </Link>
      </div>
      <div
        aria-hidden
        className="flex w-12 shrink-0 items-center justify-center bg-[var(--sign-yellow)] text-[var(--sign-black)] sm:w-16"
      >
        <ArrowRight size={28} strokeWidth={2.5} />
      </div>
    </section>
  );
}
