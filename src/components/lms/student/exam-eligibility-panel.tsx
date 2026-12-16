import Link from "next/link";
import type { ReactNode } from "react";

import {
  componentLabels,
  type examEligibility
} from "@/lib/lms/curriculum";
import { formatDateTime } from "@/lib/lms/format";

type Eligibility = NonNullable<Awaited<ReturnType<typeof examEligibility>>>;

/**
 * Exam readiness as a register block: lead status, tabular count, progress,
 * the blocking reason, and every still-pending required component grouped
 * by module, each linking straight to the work. Shared by the subject and
 * assessment pages so readiness reads the same way in both places.
 */
export function ExamEligibilityPanel({
  eligibility,
  subjectId,
  examRow
}: {
  eligibility: Eligibility;
  subjectId: string;
  examRow?: ReactNode;
}) {
  const { reason, opensAt, statusLabel, completed, required, incompleteModules } =
    eligibility;
  const percent =
    required > 0 ? Math.round((completed / required) * 100) : null;
  const opensLabel = opensAt ? formatDateTime(opensAt) : null;
  const showOpensAt = Boolean(
    opensAt &&
      opensLabel &&
      opensAt > new Date() &&
      !(reason && reason.includes(opensLabel))
  );
  const allComplete = required > 0 && completed === required;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-lg font-extrabold [font-family:var(--font-display)]">
          {statusLabel}
        </p>
        {required > 0 ? (
          <span className="text-sm font-bold tabular-nums text-[var(--sign-muted)]">
            {completed} of {required} required complete
          </span>
        ) : null}
      </div>

      {percent !== null ? (
        <div
          role="progressbar"
          aria-label="Required components complete"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="h-1.5 w-full overflow-hidden bg-[var(--sign-ground)]"
        >
          <div
            className="h-full bg-[var(--sign-fg)]"
            style={{ width: `${percent}%` }}
          />
        </div>
      ) : null}

      {reason ? (
        <p className="text-sm text-[var(--sign-muted)]">{reason}</p>
      ) : null}
      {showOpensAt ? (
        <p className="text-sm text-[var(--sign-muted)]">
          Exam opens {opensLabel}.
        </p>
      ) : null}

      {examRow}

      {incompleteModules.length > 0 ? (
        <div className="flex flex-col gap-3">
          <p className="text-base font-extrabold [font-family:var(--font-display)]">
            Still needed for the term exam
          </p>
          {incompleteModules.map((group) => (
            <div key={group.id} className="flex flex-col">
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                <span className="font-bold text-[var(--sign-muted)]">
                  Module {group.position} · {group.title}
                </span>
                <span className="font-bold tabular-nums text-[var(--sign-muted)]">
                  {group.completed}/{group.total} complete
                </span>
              </div>
              <ul>
                {group.components.map((component) => {
                  const title =
                    component.lessonTitle ??
                    component.assessmentTitle ??
                    componentLabels[component.kind];
                  const href = component.lessonId
                    ? `/student/subjects/${subjectId}/modules/${group.id}/lessons/${component.lessonId}`
                    : component.assessmentId
                      ? `/student/assessments/${component.assessmentId}`
                      : null;
                  return (
                    <li
                      key={`${component.kind}-${component.lessonId ?? component.assessmentId ?? "none"}`}
                      className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--sign-line)] py-2.5 text-sm last:border-b-0"
                    >
                      <div className="flex min-w-0 flex-col break-words">
                        {href ? (
                          <Link
                            className="inline-flex min-h-11 items-center font-bold underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sign-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sign-card)]"
                            href={href}
                          >
                            {title}
                          </Link>
                        ) : (
                          <span className="font-medium">{title}</span>
                        )}
                        <span className="text-xs text-[var(--sign-muted)]">
                          {componentLabels[component.kind]}
                        </span>
                      </div>
                      <span className="shrink-0 text-xs font-bold uppercase tracking-wide tabular-nums text-[var(--sign-muted)]">
                        Pending
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      ) : allComplete ? (
        <p className="text-sm text-[var(--sign-muted)]">
          All required work complete.
        </p>
      ) : null}
    </div>
  );
}
