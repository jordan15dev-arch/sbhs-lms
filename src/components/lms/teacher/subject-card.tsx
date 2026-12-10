import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import { gradeLevelLabel } from "@/lib/lms/grade-level";
import { termLabel } from "@/lib/lms/terms";
import type { TeacherSubjectCard as TeacherSubjectCardData } from "@/lib/lms/teacher-queries";

/** One owned subject with its current-term entry point. */
export function TeacherSubjectCard({
  subject
}: {
  subject: TeacherSubjectCardData;
}) {
  const href = `/teacher/subjects/${subject.id}/terms/${subject.currentTerm}`;

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <Link className="underline-offset-4 hover:underline" href={href}>
            {subject.title}
          </Link>
        </CardTitle>
        <CardDescription>
          {gradeLevelLabel(subject.gradeLevel)} · {termLabel(subject.currentTerm)} · {subject.moduleCount} module
          {subject.moduleCount === 1 ? "" : "s"}
          {subject.published ? "" : " · draft"}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        <Badge variant="outline">
          {subject.finalizedCount} finalized
        </Badge>
        {subject.pendingGrading > 0 ? (
          <Badge variant="default">
            {subject.pendingGrading} awaiting grading
          </Badge>
        ) : null}
        <Badge variant="secondary">Open current term</Badge>
      </CardContent>
    </Card>
  );
}
