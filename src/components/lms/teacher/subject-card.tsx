import Link from "next/link";
import { BookOpen, ChevronRight } from "lucide-react";

import { gradeColor } from "@/components/dashboard/grade-color";
import { canonChipOutlineClass } from "@/components/sign/sign-classes";
import { gradeLevelLabel } from "@/lib/lms/grade-level";
import { termLabel } from "@/lib/lms/terms";
import type { TeacherSubjectCard as TeacherSubjectCardData } from "@/lib/lms/teacher-queries";

/**
 * One managed subject, in the student canon SubjectCard grammar: a
 * grade-colour header band (always paired with grade/term text) over a
 * card body with whole-card link to the current term,
 * approved-enrollment and awaiting-grading counts, and finalized-term
 * progress (count of terms, never a grade). Draft state stays a text
 * chip.
 */
export function TeacherSubjectCard({
  subject,
}: {
  subject: TeacherSubjectCardData;
}) {
  const href = `/teacher/subjects/${subject.id}/terms/${subject.currentTerm}`;
  const finalizedPercent = Math.round((subject.finalizedCount / 3) * 100);
  const grade = gradeColor(subject.gradeLevel);

  return (
    <Link
      href={href}
      className="group flex flex-col overflow-hidden rounded-xl border border-[var(--ov-line)] bg-[var(--ov-card)] text-[var(--ov-fg)] transition duration-200 motion-reduce:transition-none hover:border-[var(--ov-accent)]/50 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ov-ground)]"
    >
      <span
        className={`flex h-12 items-center justify-between px-4 ${grade.bandClass}`}
      >
        <span className="text-sm font-extrabold">
          {gradeLevelLabel(subject.gradeLevel)} · {termLabel(subject.currentTerm)}
        </span>
        <BookOpen aria-hidden size={20} className="shrink-0 opacity-90" />
      </span>

      <span className="flex flex-1 flex-col p-4">
        <span className="flex items-start justify-between gap-3">
          <span className="min-w-0">
            <span className="block text-base font-bold leading-snug tracking-tight">
              {subject.title}
              {subject.published ? null : (
                <span className={`${canonChipOutlineClass} ml-2 align-middle`}>
                  Draft
                </span>
              )}
            </span>
            <span className="mt-1.5 block text-xs text-[var(--ov-muted)]">
              {subject.moduleCount} module{subject.moduleCount === 1 ? "" : "s"}
            </span>
          </span>
          <span className="flex shrink-0 items-start gap-1.5">
            <span className="text-right">
              <span className="block text-sm font-extrabold tabular-nums">
                {subject.finalizedCount} of 3
              </span>
              <span className="mt-0.5 block text-xs font-bold text-[var(--ov-muted)]">
                terms finalized
              </span>
            </span>
            <ChevronRight
              aria-hidden
              size={18}
              className="mt-0.5 shrink-0 text-[var(--ov-muted)] transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
            />
          </span>
        </span>

        <span className="mt-3 grid grid-cols-2 gap-3 border-y border-[var(--ov-line)] py-3">
          <span>
            <span className="block text-xs font-semibold text-[var(--ov-muted)]">Students enrolled</span>
            <span className="text-sm font-bold tabular-nums">
              {subject.studentCount} approved
            </span>
          </span>
          <span>
            <span className="block text-xs font-semibold text-[var(--ov-muted)]">Awaiting grading</span>
            <span className="text-sm font-bold tabular-nums">{subject.pendingGrading}</span>
          </span>
        </span>

        <span
          className="mt-3 block h-2 w-full rounded-full bg-[var(--ov-line)]"
          role="progressbar"
          aria-label={`${subject.finalizedCount} of 3 terms finalized`}
          aria-valuemin={0}
          aria-valuemax={3}
          aria-valuenow={subject.finalizedCount}
        >
          <span
            className={`block h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none ${grade.progressClass}`}
            style={{ width: `${finalizedPercent}%` }}
          />
        </span>
      </span>
    </Link>
  );
}
