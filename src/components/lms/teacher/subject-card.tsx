import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { gradeLevelLabel } from "@/lib/lms/grade-level";
import { termLabel } from "@/lib/lms/terms";
import type { TeacherSubjectCard as TeacherSubjectCardData } from "@/lib/lms/teacher-queries";

/**
 * One managed subject, in the shared square card grammar of the student
 * SubjectCard: whole-card link to the current term, approved-enrollment
 * and awaiting-grading counts, and finalized-term progress (count of
 * terms, never a grade). Draft state stays a text badge.
 */
export function TeacherSubjectCard({
  subject,
}: {
  subject: TeacherSubjectCardData;
}) {
  const href = `/teacher/subjects/${subject.id}/terms/${subject.currentTerm}`;
  const finalizedPercent = Math.round((subject.finalizedCount / 3) * 100);

  return (
    <Link
      href={href}
      className="group block border bg-card hover:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="space-y-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="flex items-center gap-2 font-bold">
            {subject.title}
            <ChevronRight aria-hidden size={16} className="shrink-0 text-muted-foreground" />
          </h3>
          {subject.published ? null : <Badge variant="secondary">Draft</Badge>}
        </div>
        <p className="text-xs text-muted-foreground">
          {gradeLevelLabel(subject.gradeLevel)} · {termLabel(subject.currentTerm)} term ·{" "}
          {subject.moduleCount} module{subject.moduleCount === 1 ? "" : "s"} this term
        </p>
        <div className="grid grid-cols-2 gap-3 border-y py-3">
          <div>
            <span className="block text-xs text-muted-foreground">Students enrolled</span>
            <span className="text-sm font-medium tabular-nums">
              {subject.studentCount} approved
            </span>
          </div>
          <div>
            <span className="block text-xs text-muted-foreground">Awaiting grading</span>
            <span className="text-sm font-medium tabular-nums">{subject.pendingGrading}</span>
          </div>
        </div>
        <div>
          <div className="flex justify-between text-xs">
            <span>Terms finalized</span>
            <b className="tabular-nums">{subject.finalizedCount} of 3</b>
          </div>
          <div
            className="mt-2 h-1.5 overflow-hidden rounded-none bg-muted"
            role="progressbar"
            aria-label={`${subject.finalizedCount} of 3 terms finalized`}
            aria-valuemin={0}
            aria-valuemax={3}
            aria-valuenow={subject.finalizedCount}
          >
            <div className="h-full rounded-none bg-primary" style={{ width: `${finalizedPercent}%` }} />
          </div>
        </div>
      </div>
    </Link>
  );
}
