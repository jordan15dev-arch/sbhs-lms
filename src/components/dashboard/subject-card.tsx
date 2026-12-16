import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { SubjectCardData } from "@/features/performance/student";
import { gradeLevelLabel } from "@/lib/lms/grade-level";
import { termLabel } from "@/lib/lms/terms";
import { subjectStatusLabel } from "./subject-status";
import { gradeColor } from "./grade-color";

/**
 * Yellow Signs subject row: a wayfinding sign card — the pictogram
 * square carries the row's gate number (sequence) on the subject's
 * grade color (7 green / 8 yellow / 9 red / 10 blue, default green;
 * grade also appears as text in the meta line), the percent is a
 * labeled figure, never a score. Yellow wayfinding bands stay reserved
 * for direction; the Grade 8 tile is categorical identity, not a band.
 */
export function SubjectCard({
  subject,
  index,
}: {
  subject: SubjectCardData;
  index: number;
}) {
  const status = subjectStatusLabel(subject.percent);
  const gate = String(index + 1).padStart(2, "0");
  return (
    <Link
      href={`/student/subjects/${subject.id}`}
      className="group flex items-stretch overflow-hidden border-2 border-[var(--sign-line)] bg-[var(--sign-card)] text-[var(--sign-fg)] transition-colors duration-200 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sign-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sign-ground)]"
    >
      <span
        aria-hidden
        className={`flex w-14 shrink-0 items-center justify-center [font-family:var(--font-display)] text-xl font-black sm:w-16 sm:text-2xl ${gradeColor(subject.gradeLevel).tileClass}`}
      >
        {gate}
      </span>

      <span className="min-w-0 flex-1 p-4">
        <span className="flex items-start justify-between gap-3">
          <span>
            <span className="block [font-family:var(--font-display)] text-lg font-extrabold leading-tight">
              {subject.title}
            </span>
            <span className="mt-0.5 block text-xs text-[var(--sign-muted)]">
              {gradeLevelLabel(subject.gradeLevel)} · {subject.teacher} · {termLabel(subject.term)}
            </span>
          </span>
          <span className="shrink-0 text-right">
            <span className="block text-sm font-extrabold uppercase tracking-wide text-[var(--sign-fg)]">
              {status}
            </span>
            <span className="mt-1 block text-base font-bold tabular-nums text-[var(--sign-muted)]">
              {subject.percent}%
            </span>
          </span>
        </span>

        <span className="mt-3 block text-sm text-[var(--sign-muted)]">
          <span className="font-bold text-[var(--sign-fg)]">Next:</span>{" "}
          {subject.next ?? "No remaining lessons this term"}
        </span>

        <span
          className="mt-3 block h-1.5 w-full bg-[var(--sign-ground)]"
          role="progressbar"
          aria-label={`Term progress ${subject.percent}% (${status})`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={subject.percent}
        >
          <span
            className="block h-full bg-[var(--sign-fg)] transition-[width] duration-300 motion-reduce:transition-none"
            style={{ width: `${subject.percent}%` }}
          />
        </span>
      </span>

      <span className="flex shrink-0 items-center pr-3 text-[var(--sign-muted)] transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0">
        <ChevronRight aria-hidden size={20} />
      </span>
    </Link>
  );
}
