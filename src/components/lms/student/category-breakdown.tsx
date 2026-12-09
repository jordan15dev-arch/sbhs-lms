import { Progress } from "@/components/ui/progress";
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
          <li key={category} className="flex flex-col gap-1">
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
              <span className="font-medium">
                {categoryLabel(category)}
                <span className="text-muted-foreground">
                  {" "}
                  · {result.weight}%
                </span>
              </span>
              <span className="tabular-nums text-muted-foreground">
                {result.percent === null
                  ? "Not graded yet"
                  : `${result.percent}%`}
                {showPossible && result.possible > 0
                  ? ` · ${trim(result.earned)} / ${trim(result.possible)}`
                  : ""}
              </span>
            </div>
            <Progress
              value={result.percent ?? 0}
              aria-label={`${categoryLabel(category)}: ${
                result.percent === null ? "not graded" : `${result.percent}%`
              }`}
            />
          </li>
        );
      })}
    </ul>
  );
}

function trim(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}
