import type { CSSProperties } from "react";
import Link from "next/link";
import type { SubjectCardData } from "@/features/performance/student";
import { gradeLevelLabel } from "@/lib/lms/grade-level";
import { termLabel } from "@/lib/lms/terms";
import { subjectStatusLabel } from "./subject-status";
import { subjectTheme } from "./subject-theme";

export function SubjectCard({
  subject,
  index,
}: {
  subject: SubjectCardData;
  index: number;
}) {
  const status = subjectStatusLabel(subject.percent);
  const theme = subjectTheme(subject.title, index);
  const Icon = theme.Icon;
  return (
    <Link
      href={`/student/subjects/${subject.id}`}
      style={{ "--dp-accent": theme.accent } as CSSProperties}
      className="group block rounded-[18px] bg-[var(--dp-card)] p-4 shadow-[var(--dp-shadow-tile)] transition duration-200 hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dp-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--dp-canvas)]"
    >
      <div className="flex items-start justify-between gap-3">
        <span
          style={{ backgroundColor: theme.tint }}
          className="flex size-11 shrink-0 items-center justify-center rounded-[13px]"
        >
          <Icon aria-hidden size={22} style={{ color: theme.accent }} />
        </span>
        <span className="rounded-full bg-[var(--dp-canvas)] px-2.5 py-1 text-[11px] font-bold text-[var(--dp-muted)]">
          {termLabel(subject.term)}
        </span>
      </div>

      <h3 className="mt-3 [font-family:var(--font-display)] text-base font-bold leading-snug text-[var(--dp-ink)]">
        {subject.title}
      </h3>
      <p className="mt-0.5 text-xs text-[var(--dp-muted)]">
        {gradeLevelLabel(subject.gradeLevel)} · {subject.teacher}
      </p>

      <p className="mt-3 text-xs text-[var(--dp-muted)]">
        <span className="font-semibold">Up next:</span>{" "}
        {subject.next ?? "No remaining lessons this term"}
      </p>

      <div className="mt-4">
        <div
          className="h-2.5 overflow-hidden rounded-full bg-[var(--dp-canvas)]"
          role="progressbar"
          aria-label={`Term progress ${subject.percent}% (${status})`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={subject.percent}
        >
          <div
            className="h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none dark:brightness-150"
            style={{ width: `${subject.percent}%`, backgroundColor: theme.accent }}
          />
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-xs font-bold text-[var(--dp-accent)] dark:text-[var(--dp-ink)]">
          <span
            aria-hidden
            className="inline-block size-2 rounded-full dark:brightness-150"
            style={{ backgroundColor: theme.accent }}
          />
          {status} · <span className="tabular-nums">{subject.percent}%</span>
        </p>
      </div>
    </Link>
  );
}
