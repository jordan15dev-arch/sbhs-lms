import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { ContinueItem } from "@/features/performance/student";

const MAX_SEGMENTS = 12;

export function ContinueCard({ item }: { item: ContinueItem }) {
  const segments = item.total > 0 ? Math.min(item.total, MAX_SEGMENTS) : 0;
  const filled =
    item.total > 0 && item.completed > 0
      ? Math.max(1, Math.min(segments, Math.round((segments * item.completed) / item.total)))
      : 0;

  return (
    <section
      aria-label="Continue learning"
      className="rounded-[22px] bg-gradient-to-br from-[var(--dp-primary)] to-[var(--dp-primary-deep)] p-5 text-white shadow-[var(--dp-shadow-hero)] sm:p-6"
    >
      <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-white">
        Up next · {item.subject}
      </p>
      <h2 className="mt-2 [font-family:var(--font-display)] text-2xl font-extrabold leading-snug">
        Module {item.module} — {item.title}
      </h2>

      <div
        className="mt-4 flex gap-1.5"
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
            className="h-2.5 flex-1 rounded-full bg-white/35 transition-[background-color] duration-300 motion-reduce:transition-none"
            style={i < filled ? { backgroundColor: "#FFC24D" } : undefined}
          />
        ))}
      </div>
      <p className="mt-2 text-sm text-white/90">
        {item.completed} of {item.total} lessons complete
      </p>

      <Link
        href={item.href}
        style={{ backgroundColor: "var(--dp-cta)", color: "var(--dp-on-cta)" }}
        className="mt-5 flex min-h-11 items-center justify-center gap-2 rounded-full px-6 text-base font-extrabold shadow-[var(--dp-shadow-tile)] transition duration-200 hover:brightness-105 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--dp-primary-deep)] sm:inline-flex"
      >
        Resume lesson <ArrowRight size={18} aria-hidden />
      </Link>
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
      className="rounded-[22px] bg-[var(--dp-card)] p-5 text-[var(--dp-ink)] shadow-[var(--dp-shadow-tile)] sm:p-6"
    >
      <span
        style={{ backgroundColor: "var(--dp-primary-deep)" }}
        className="inline-block rounded-full px-3 py-1 text-xs font-bold text-white"
      >
        Continue learning
      </span>
      <h2 className="mt-3 [font-family:var(--font-display)] text-2xl font-extrabold leading-snug">
        Nothing new to resume this term
      </h2>
      <p className="mt-1.5 max-w-md text-sm text-[var(--dp-muted)]">
        Pick a subject below to review earlier lessons, or browse the catalogue for more.
      </p>
      <Link
        href="/student/subjects"
        style={{ backgroundColor: "var(--dp-primary-deep)" }}
        className="mt-5 flex min-h-11 items-center justify-center gap-2 rounded-full px-6 text-base font-extrabold text-white shadow-[var(--dp-shadow-tile)] transition duration-200 hover:brightness-110 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dp-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--dp-canvas)] sm:inline-flex"
      >
        Browse subjects <ArrowRight size={18} aria-hidden />
      </Link>
    </section>
  );
}
