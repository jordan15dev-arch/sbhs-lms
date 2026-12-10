import { CategoryBreakdown } from "@/components/lms/student/category-breakdown";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader
} from "@/components/ui/card";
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
    <Card>
      <CardHeader>
        <h2 className="font-heading text-sm font-medium">Term grade</h2>
        <CardDescription>
          {noRecordedGrade
            ? "No grade recorded (enrolled after finalization)"
            : finalized
              ? `Final · finalized ${formatDate(final?.finalizedAt ?? null)}`
              : "Provisional grade — counts only work graded so far, so it can still change. The final grade counts missing work as zero."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-3xl tabular-nums">
          {grade === null ? "—" : grade.toFixed(1)}
        </p>

        {grade === null && !noRecordedGrade ? (
          <p className="text-muted-foreground text-sm">No grade yet</p>
        ) : null}

        <CategoryBreakdown grade={result} showPossible={!finalized} />
      </CardContent>
    </Card>
  );
}
