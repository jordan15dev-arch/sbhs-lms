import { AssessmentRow } from "@/components/lms/student/assessment-row";
import type { StudentAssessment } from "@/lib/lms/student-queries";

export function AssessmentList({
  assessments,
  now,
  emptyLabel = "No assessments yet."
}: {
  assessments: StudentAssessment[];
  now: Date;
  emptyLabel?: string;
}) {
  if (assessments.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">{emptyLabel}</p>
    );
  }

  return (
    <ul>
      {assessments.map((assessment) => (
        <AssessmentRow
          key={assessment.id}
          assessment={assessment}
          href={`/dashboard/student/assessments/${assessment.id}`}
          now={now}
        />
      ))}
    </ul>
  );
}
