import { BookOpen } from "lucide-react";

import { gradeColor } from "@/components/dashboard/grade-color";

/**
 * Grade header band for student page headers and catalogue cards
 * (canon overhaul): the subject's grade colour across the top of its
 * card, with the grade (and term, when known) written out beside a
 * book pictogram — colour always paired with text.
 */
export function GradeBand({
  gradeLevel,
  label,
}: {
  gradeLevel: string;
  label: string;
}) {
  return (
    <div
      className={`flex h-12 items-center justify-between px-4 ${gradeColor(gradeLevel).tileClass}`}
    >
      <span className="text-sm font-extrabold">{label}</span>
      <BookOpen aria-hidden size={20} className="shrink-0 opacity-90" />
    </div>
  );
}
