import Link from "next/link";
import { Book, ChevronRight } from "lucide-react";
import type { SubjectCardData } from "@/features/performance/student";
import { gradeLevelLabel } from "@/lib/lms/grade-level";
import { termLabel } from "@/lib/lms/terms";

const colors = ["bg-[#6044e8]", "bg-[#068573]", "bg-[#bc6206]", "bg-[#c31757]"];

export function SubjectCard({ subject, index }: { subject: SubjectCardData; index: number }) {
  const color = colors[index % colors.length];
  return <Link href={`/student/subjects/${subject.id}`} className="group block overflow-hidden rounded-2xl border bg-card shadow-sm hover:border-blue-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 dark:focus-visible:ring-blue-300">
    <div className={`flex h-[84px] items-start justify-between p-4 text-white ${color}`}>
      <span className="rounded-md bg-black/15 px-2 py-1 text-xs font-semibold">{termLabel(subject.term)}</span>
      <Book aria-hidden size={25} />
    </div>
    <div className="space-y-3 p-4">
      <div><h3 className="flex items-center justify-between gap-2 font-bold">{subject.title}<ChevronRight aria-hidden size={16} /></h3>
        <p className="mt-1 text-xs text-muted-foreground">{gradeLevelLabel(subject.gradeLevel)} · {subject.teacher}</p></div>
      <div className="border-y py-3"><p className="text-xs text-muted-foreground">Up next</p>
        <p className="mt-1 text-sm">{subject.next ?? "No remaining lessons this term"}</p></div>
      <div className="flex justify-between text-xs"><span>Term progress</span><b>{subject.percent}%</b></div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={`Term progress ${subject.percent}%`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={subject.percent}><div className={`h-full rounded-full ${color}`} style={{ width: `${subject.percent}%` }} /></div>
    </div>
  </Link>;
}
