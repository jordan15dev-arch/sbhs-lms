import { CategoryBreakdown } from "@/components/lms/student/category-breakdown";
import { formatDate } from "@/lib/lms/format";
import type { GradeResult } from "@/lib/lms/grades";
import type { TermGradeView } from "@/lib/lms/student-queries";

function finalToGradeResult(final: TermGradeView): GradeResult {
  return {
    grade: final.finalGrade,
    categories: {
      activities: {
        earned: 0,
        possible: 0,
        percent: final.activitiesPct,
        weight: final.weights.activities,
        gradedCount: 0,
        totalCount: 0
      },
      quizzes: {
        earned: 0,
        possible: 0,
        percent: final.quizzesPct,
        weight: final.weights.quizzes,
        gradedCount: 0,
        totalCount: 0
      },
      assignments: {
        earned: 0,
        possible: 0,
        percent: final.assignmentsPct,
        weight: final.weights.assignments,
        gradedCount: 0,
        totalCount: 0
      },
      exam: {
        earned: 0,
        possible: 0,
        percent: final.examPct,
        weight: final.weights.exam,
        gradedCount: 0,
        totalCount: 0
      }
    }
  };
}

/** The student's term grade: provisional while open, snapshot once final. */
export function GradeCard({
  provisional,
  final,
  finalized
}: {
  provisional: GradeResult;
  final: TermGradeView | null;
  finalized: boolean;
}) {
  const noRecordedGrade = finalized && final === null;
  const grade = final ? final.finalGrade : provisional.grade;
  const result = final ? finalToGradeResult(final) : provisional;

  return (
    <section
      aria-label="Term grade"
      className="flex flex-col gap-4 border-2 border-[var(--sign-line)] bg-[var(--sign-card)] p-4 sm:p-5"
    >
      <div className="flex flex-col gap-1.5">
        <h2 className="text-xl font-extrabold [font-family:var(--font-display)]">
          Term grade
        </h2>
        <p className="text-sm text-[var(--sign-muted)]">
          {noRecordedGrade
            ? "No grade recorded (enrolled after finalization)"
            : finalized
              ? `Final · finalized ${formatDate(final?.finalizedAt ?? null)}`
              : "Provisional grade — counts only work graded so far, so it can still change. The final grade counts missing work as zero."}
        </p>
      </div>

      <p className="text-4xl font-black tabular-nums [font-family:var(--font-display)]">
        {grade === null ? "—" : grade.toFixed(1)}
      </p>

      {grade === null && !noRecordedGrade ? (
        <p className="text-sm text-[var(--sign-muted)]">No grade yet</p>
      ) : null}

      <CategoryBreakdown grade={result} showPossible={!finalized} />
    </section>
  );
}
