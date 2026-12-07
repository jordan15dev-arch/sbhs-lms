import Link from "next/link";

import { Progress } from "@/components/ui/progress";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import { termLabel } from "@/lib/lms/terms";

import type { SubjectCardData } from "@/lib/dashboard/student";

/** One enrolled subject: current term, grade and completion bar. */
export function SubjectCard({ subject }: { subject: SubjectCardData }) {
  const gradeLabel = subject.isFinalized ? "Final grade" : "Provisional";

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <Link
            className="underline-offset-4 hover:underline"
            href={`/dashboard/student/subjects/${subject.id}`}
          >
            {subject.title}
          </Link>
        </CardTitle>
        <CardDescription>
          {subject.teacherName} · {termLabel(subject.currentTerm)} ·{" "}
          {subject.completed}/{subject.total} lessons
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-xs text-muted-foreground">{gradeLabel}</span>
          <span className="text-xl tabular-nums">
            {subject.termGrade === null ? "—" : subject.termGrade.toFixed(1)}
          </span>
        </div>

        <div className="flex items-baseline justify-between gap-2">
          <span className="text-xs text-muted-foreground">Progress</span>
          <span className="text-xs tabular-nums">
            {subject.percent}% complete
          </span>
        </div>
        <Progress
          value={subject.percent}
          aria-label={`${subject.title}: ${subject.percent}% complete`}
        />
      </CardContent>
    </Card>
  );
}
