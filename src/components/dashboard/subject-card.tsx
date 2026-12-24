import Link from "next/link";
import { BookOpen, ChevronRight } from "lucide-react";
import type { SubjectCardData } from "@/features/performance/student";
import { gradeLevelLabel } from "@/lib/lms/grade-level";
import { termLabel } from "@/lib/lms/terms";
import { subjectStatusLabel } from "./subject-status";
import { gradeColor } from "./grade-color";

/**
 * Subject card (canon overhaul): a grade-colour header band (7 green /
 * 8 yellow / 9 red / 10 blue, default green — always paired with the
 * grade and term written out) over a card body whose progress bar is
 * filled in the grade's text shade for ≥3:1 legibility. Percent is a
 * labeled figure, never a score.
 */
export function SubjectCard({ subject }: { subject: SubjectCardData }) {
  const status = subjectStatusLabel(subject.percent);
  const grade = gradeColor(subject.gradeLevel);
  return (
    <Link
      href={`/student/subjects/${subject.id}`}
      className="group flex flex-col overflow-hidden rounded-xl border border-[var(--ov-line)] bg-[var(--ov-card)] text-[var(--ov-fg)] transition duration-200 motion-reduce:transition-none hover:border-[var(--ov-accent)]/50 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ov-ground)]"
    >
      <span
        className={`flex h-12 items-center justify-between px-4 ${grade.bandClass}`}
      >
        <span className="text-sm font-extrabold">
          {gradeLevelLabel(subject.gradeLevel)} · {termLabel(subject.term)}
        </span>
        <BookOpen aria-hidden size={20} className="shrink-0 opacity-90" />
      </span>

      <span className="flex flex-1 flex-col p-4">
        <span className="flex items-start justify-between gap-2">
          <span className="min-w-0 text-base font-bold leading-snug tracking-tight">
            {subject.title}
          </span>
          <ChevronRight
            aria-hidden
            size={18}
            className="mt-0.5 shrink-0 text-[var(--ov-muted)] transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
          />
        </span>
        <span className="mt-1.5 block text-xs text-[var(--ov-muted)]">
          Teacher: <span className="font-semibold text-[var(--ov-fg)]">{subject.teacher}</span>
        </span>

        <span className="mt-3 block text-sm text-[var(--ov-muted)]">
          <span className="font-bold text-[var(--ov-fg)]">Next:</span>{" "}
          {subject.next ?? "No remaining lessons this term"}
        </span>

        {subject.examReadiness && (
          <span className="mt-1.5 block text-xs font-semibold text-[var(--ov-tint-fg)]">
            {`Exam: finish ${
              subject.examReadiness.required - subject.examReadiness.completed === 1
                ? "1 more required lesson or activity"
                : `${subject.examReadiness.required - subject.examReadiness.completed} more required lessons or activities`
            } (${subject.examReadiness.completed} of ${subject.examReadiness.required} done)`}
          </span>
        )}

        <span className="mt-auto flex items-center gap-3 pt-4">
          <span className="flex min-w-0 flex-1 flex-col gap-1.5">
            <span
              className="block h-2 w-full rounded-full bg-[var(--ov-line)]"
              role="progressbar"
              aria-label={`Completed this term ${subject.percent}% (${status})`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={subject.percent}
            >
              <span
                className={`block h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none ${grade.progressClass}`}
                style={{ width: `${subject.percent}%` }}
              />
            </span>
            <span className="text-xs font-semibold text-[var(--ov-muted)]">Completed this term</span>
          </span>
          <span className="shrink-0 text-right">
            <span className="block text-lg font-extrabold leading-none tabular-nums">
              {subject.percent}%
            </span>
            <span className="mt-1 block text-xs font-bold text-[var(--ov-muted)]">
              {status}
            </span>
          </span>
        </span>
      </span>
    </Link>
  );
}
