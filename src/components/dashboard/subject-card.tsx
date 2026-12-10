import Link from "next/link";
import { Book, ChevronRight } from "lucide-react";
import type { SubjectCardData } from "@/features/performance/student";
import { gradeLevelLabel } from "@/lib/lms/grade-level";
import { termLabel } from "@/lib/lms/terms";

export function SubjectCard({ subject }: { subject: SubjectCardData }) {
  return <Link href={`/student/subjects/${subject.id}`} className="group block overflow-hidden rounded-none border bg-card hover:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
    <div className="flex h-[84px] items-start justify-between bg-muted p-4 text-foreground">
      <span className="rounded-none border bg-card px-2 py-1 text-xs font-semibold">{termLabel(subject.term)}</span>
      <Book aria-hidden size={25} className="text-muted-foreground" />
    </div>
    <div className="space-y-3 p-4">
      <div><h3 className="flex items-center justify-between gap-2 font-bold">{subject.title}<ChevronRight aria-hidden size={16} /></h3>
        <p className="mt-1 text-xs text-muted-foreground">{gradeLevelLabel(subject.gradeLevel)} · {subject.teacher}</p></div>
      <div className="border-y py-3"><p className="text-xs text-muted-foreground">Up next</p>
        <p className="mt-1 text-sm">{subject.next ?? "No remaining lessons this term"}</p></div>
      <div className="flex justify-between text-xs"><span>Term progress</span><b>{subject.percent}%</b></div>
      <div className="h-1.5 overflow-hidden rounded-none bg-muted" role="progressbar" aria-label={`Term progress ${subject.percent}%`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={subject.percent}><div className="h-full rounded-none bg-primary" style={{ width: `${subject.percent}%` }} /></div>
    </div>
  </Link>;
}
