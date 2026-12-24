import { categoryLabel } from "@/lib/lms/format";
import type { CategoryResult, GradeResult } from "@/lib/lms/grades";

const CATEGORY_ORDER = [
  "activities",
  "quizzes",
  "assignments",
  "exam"
] as const;

/** Per-category percentage, weight and earned/possible points. */
export function CategoryBreakdown({
  grade,
  showPossible = false
}: {
  grade: GradeResult;
  showPossible?: boolean;
}) {
  return (
    <ul className="flex flex-col gap-3">
      {CATEGORY_ORDER.map((category) => {
        const result: CategoryResult = grade.categories[category];

        return (
          <li key={category} className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
              <span className="font-bold text-[var(--ov-fg)]">
                {categoryLabel(category)}
                <span className="font-medium text-[var(--ov-muted)]">
                  {" "}
                  · {result.weight}%
                </span>
              </span>
              <span className="font-bold tabular-nums text-[var(--ov-muted)]">
                {result.percent === null
                  ? "Not graded yet"
                  : `${result.percent}%`}
                {showPossible && result.possible > 0
                  ? ` · ${trim(result.earned)} / ${trim(result.possible)}`
                  : ""}
              </span>
            </div>
            <div
              role="progressbar"
              aria-label={`${categoryLabel(category)}: ${
                result.percent === null ? "not graded" : `${result.percent}%`
              }`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={result.percent ?? 0}
              className="h-2 w-full overflow-hidden rounded-full bg-[var(--ov-line)]"
            >
              <div
                className="h-full rounded-full bg-[var(--ov-accent-text)]"
                style={{ width: `${result.percent ?? 0}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function trim(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}
