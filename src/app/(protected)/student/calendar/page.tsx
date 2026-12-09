import Link from "next/link";
import { connection } from "next/server";
import { getUpcomingDeadlines } from "@/features/assessments/student-deadlines";
import { academicPageSession } from "@/lib/lms/access";
import { formatDateTime } from "@/lib/lms/format";

export const instant = false;
const day = new Intl.DateTimeFormat("en-PH", { dateStyle: "full", timeZone: "Asia/Manila" });

export default async function CalendarPage() {
  await connection();
  const session = await academicPageSession(["student"]);
  const work = await getUpcomingDeadlines(session.user.id, new Date());
  const groups = new Map<string, typeof work>();
  for (const item of work) {
    if (!item.dueAt) continue;
    const label = day.format(item.dueAt);
    const items = groups.get(label) ?? [];
    items.push(item);
    groups.set(label, items);
  }
  return <main className="space-y-6">
    <header><h1 className="text-3xl font-bold">Calendar</h1>
      <p className="mt-2 text-muted-foreground">Upcoming assessment deadlines in Philippine time.</p></header>
    {groups.size === 0 && <p className="rounded-xl border bg-card p-6">No upcoming deadlines for outstanding assessments.</p>}
    {Array.from(groups, ([label, items]) => <section key={label}>
      <h2 className="mb-3 font-semibold">{label}</h2>
      <ul className="divide-y rounded-xl border bg-card">{items.map(item => <li key={item.id}>
        <Link href={`/student/assessments/${item.id}`} className="block p-4 hover:bg-muted">
          <strong>{item.title}</strong><p className="text-sm text-muted-foreground">
            {item.subjectTerm.subject.title} · {formatDateTime(item.dueAt)}</p>
        </Link>
      </li>)}</ul>
    </section>)}
  </main>;
}
