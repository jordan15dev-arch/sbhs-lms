import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { SignGradeTile } from "@/components/sign/grade-tile";
import { signChipOutlineClass } from "@/components/sign/sign-classes";
import { gradeLevelLabel } from "@/lib/lms/grade-level";
import { termLabel } from "@/lib/lms/terms";
import type { TeacherSubjectCard as TeacherSubjectCardData } from "@/lib/lms/teacher-queries";

/**
 * One managed subject, in the Yellow Signs subject-row grammar of the
 * student SubjectCard: grade pictogram tile (categorical identity,
 * grade also rendered as text), whole-card link to the current term,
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

  return (
    <Link
      href={href}
      className="group flex items-stretch overflow-hidden border-2 border-[var(--sign-line)] bg-[var(--sign-card)] text-[var(--sign-fg)] transition-colors duration-200 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sign-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sign-ground)]"
    >
      <SignGradeTile gradeLevel={subject.gradeLevel} variant="card" />

      <span className="min-w-0 flex-1 p-4">
        <span className="flex items-start justify-between gap-3">
          <span className="min-w-0">
            <span className="block text-lg font-extrabold leading-tight [font-family:var(--font-display)]">
              {subject.title}
              {subject.published ? null : (
                <span className={`${signChipOutlineClass} ml-2 align-middle`}>
                  Draft
                </span>
              )}
            </span>
            <span className="mt-0.5 block text-xs text-[var(--sign-muted)]">
              {gradeLevelLabel(subject.gradeLevel)} · {termLabel(subject.currentTerm)} term ·{" "}
              {subject.moduleCount} module{subject.moduleCount === 1 ? "" : "s"} this term
            </span>
          </span>
          <span className="shrink-0 text-right">
            <span className="block text-sm font-extrabold uppercase tracking-wide">
              {subject.finalizedCount} of 3
            </span>
            <span className="mt-1 block text-xs font-bold tabular-nums text-[var(--sign-muted)]">
              terms finalized
            </span>
          </span>
        </span>

        <span className="mt-3 grid grid-cols-2 gap-3 border-y border-[var(--sign-line)] py-3">
          <span>
            <span className="block text-xs text-[var(--sign-muted)]">Students enrolled</span>
            <span className="text-sm font-bold tabular-nums">
              {subject.studentCount} approved
            </span>
          </span>
          <span>
            <span className="block text-xs text-[var(--sign-muted)]">Awaiting grading</span>
            <span className="text-sm font-bold tabular-nums">{subject.pendingGrading}</span>
          </span>
        </span>

        <span
          className="mt-3 block h-1.5 w-full bg-[var(--sign-ground)]"
          role="progressbar"
          aria-label={`${subject.finalizedCount} of 3 terms finalized`}
          aria-valuemin={0}
          aria-valuemax={3}
          aria-valuenow={subject.finalizedCount}
        >
          <span
            className="block h-full bg-[var(--sign-fg)]"
            style={{ width: `${finalizedPercent}%` }}
          />
        </span>
      </span>

      <span className="flex shrink-0 items-center pr-3 text-[var(--sign-muted)] transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0">
        <ChevronRight aria-hidden size={20} />
      </span>
    </Link>
  );
}
