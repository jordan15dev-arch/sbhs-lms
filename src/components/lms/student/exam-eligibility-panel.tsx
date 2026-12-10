import Link from "next/link";
import type { ReactNode } from "react";

import { Progress } from "@/components/ui/progress";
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
        <p className="font-medium">{statusLabel}</p>
        {required > 0 ? (
          <span className="text-sm tabular-nums">
            {completed} of {required} required complete
          </span>
        ) : null}
      </div>

      {percent !== null ? (
        <Progress value={percent} aria-label="Required components complete" />
      ) : null}

      {reason ? (
        <p className="text-muted-foreground text-sm">{reason}</p>
      ) : null}
      {showOpensAt ? (
        <p className="text-muted-foreground text-sm">
          Exam opens {opensLabel}.
        </p>
      ) : null}

      {examRow}

      {incompleteModules.length > 0 ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm font-medium">
            Still needed for the term exam
          </p>
          {incompleteModules.map((group) => (
            <div key={group.id} className="flex flex-col">
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                <span className="text-muted-foreground">
                  Module {group.position} · {group.title}
                </span>
                <span className="text-muted-foreground tabular-nums">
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
                      className="flex flex-wrap items-baseline justify-between gap-2 border-b py-2 text-sm last:border-b-0"
                    >
                      <div className="flex min-w-0 flex-col break-words">
                        {href ? (
                          <Link
                            className="inline-flex items-center pointer-coarse:min-h-11 font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                            href={href}
                          >
                            {title}
                          </Link>
                        ) : (
                          <span className="font-medium">{title}</span>
                        )}
                        <span className="text-muted-foreground text-xs">
                          {componentLabels[component.kind]}
                        </span>
                      </div>
                      <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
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
        <p className="text-muted-foreground text-sm">
          All required work complete.
        </p>
      ) : null}
    </div>
  );
}
