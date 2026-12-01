import { Progress } from "@/components/ui/progress";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";

import type { CourseCardData } from "@/lib/dashboard/student";

/** One enrolled course with its completion bar. */
export function CourseCard({ course }: { course: CourseCardData }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{course.title}</CardTitle>
        <CardDescription>
          {course.teacherName} · {course.completed}/{course.total} lessons
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-xs text-muted-foreground">Progress</span>
          <span className="text-xs tabular-nums">
            {course.percent}% complete
          </span>
        </div>
        <Progress
          value={course.percent}
          aria-label={`${course.title}: ${course.percent}% complete`}
        />
      </CardContent>
    </Card>
  );
}
