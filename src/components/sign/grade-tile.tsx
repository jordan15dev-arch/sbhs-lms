import { gradeColor } from "@/components/dashboard/grade-color";
import { cn } from "@/lib/utils";


/**
 * Categorical grade pictogram tile ("Grade N" on the grade colour —
 * 7 green / 8 yellow / 9 red / 10 blue, default green). Identity
 * coding only: the grade always also appears as text nearby, and
 * yellow here (Grade 8) is categorical, never wayfinding.
 *
 * `header` matches the student subject/module/lesson header tiles
 * (size-16, growing to size-20); `card` stretches full height beside
 * a subject card body (catalogue pattern).
 */
export function SignGradeTile({
  gradeLevel,
  variant = "header",
  className,
}: {
  gradeLevel: string;
  variant?: "header" | "card";
  className?: string;
}) {
  return (
    <div
      aria-hidden
      className={cn(
        "flex shrink-0 flex-col items-center justify-center gap-0.5",
        variant === "header" ? "size-16 sm:size-20" : "w-16 sm:w-20",
        gradeColor(gradeLevel).tileClass,
        className,
      )}
    >
      {/* No opacity dim: white at 80% on GRADE_7 green is 3.81:1 (axe
          color-contrast failure); full tile text colour passes 4.5:1. */}
      <span className="text-xs font-extrabold uppercase tracking-wide">
        Grade
      </span>
      <span className="text-2xl font-black leading-none [font-family:var(--font-display)] sm:text-3xl">
        {gradeLevel.replace(/^GRADE_/, "")}
      </span>
    </div>
  );
}
