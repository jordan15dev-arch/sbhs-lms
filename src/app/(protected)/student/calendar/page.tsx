import Link from "next/link";
import { connection } from "next/server";
import { getUpcomingDeadlines } from "@/features/assessments/student-deadlines";
import { academicPageSession } from "@/lib/lms/access";
import { formatDateTime } from "@/lib/lms/format";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle
} from "@/components/ui/empty";

export const metadata = { title: "Deadlines" };

export const instant = false;
const day = new Intl.DateTimeFormat("en-PH", { dateStyle: "full", timeZone: "Asia/Manila" });

export default async function DeadlinesPage() {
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
  const now = new Date();
  const todayLabel = day.format(now);
  const tomorrowLabel = day.format(new Date(now.getTime() + 24 * 60 * 60 * 1000));
  const relativeLabel = (key: string) =>
    key === todayLabel ? "Today" : key === tomorrowLabel ? "Tomorrow" : key;
  return <main id="main-content" className="space-y-6">
    <header><h1 className="text-lg font-medium">Deadlines</h1>
      <p className="mt-2 text-muted-foreground">Upcoming assessment deadlines in Philippine time.</p></header>
    {groups.size === 0 ? (
      <Empty className="w-full">
        <EmptyHeader>
          <EmptyTitle>No upcoming deadlines</EmptyTitle>
          <EmptyDescription>
            Nothing outstanding right now. New work will appear here as
            teachers set due dates.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button nativeButton={false} render={<Link href="/student/subjects" />}>
            Browse subjects
          </Button>
        </EmptyContent>
      </Empty>
    ) : null}
    {Array.from(groups, ([label, items]) => <section key={label}>
      <h2 className="mb-3 font-semibold">{relativeLabel(label)}</h2>
      <ul className="divide-y border bg-card">{items.map(item => <li key={item.id}>
        <Link href={`/student/assessments/${item.id}`} className="block p-4 hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          <strong>{item.title}</strong><p className="text-sm text-muted-foreground">
            {item.subjectTerm.subject.title} · {formatDateTime(item.dueAt)}</p>
        </Link>
      </li>)}</ul>
    </section>)}
  </main>;
}
