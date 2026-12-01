import { Progress } from "@/components/ui/progress";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";

import type { SubjectCardData } from "@/lib/dashboard/student";

/** One enrolled subject with its completion bar. */
export function SubjectCard({ subject }: { subject: SubjectCardData }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{subject.title}</CardTitle>
        <CardDescription>
          {subject.teacherName} · {subject.completed}/{subject.total} lessons
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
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
