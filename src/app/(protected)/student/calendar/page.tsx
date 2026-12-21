import Link from "next/link";
import { connection } from "next/server";
import { CalendarDays, ChevronRight } from "lucide-react";
import { getUpcomingDeadlines } from "@/features/assessments/student-deadlines";
import { academicPageSession } from "@/lib/lms/access";
import { formatDateTime } from "@/lib/lms/format";
import { gradeColor } from "@/components/dashboard/grade-color";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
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
  return <main id="main-content" className="flex flex-col gap-6">
    <header className="flex flex-col gap-1.5">
      <h1 className="text-3xl font-extrabold leading-tight [font-family:var(--font-display)] sm:text-4xl">
        Deadlines
      </h1>
      <p className="text-sm text-[var(--sign-muted)]">
        Upcoming assessment deadlines in Philippine time.
      </p>
    </header>
    {groups.size === 0 ? (
      <Empty className="w-full border-2 border-solid border-[var(--sign-line)] bg-[var(--sign-card)]">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <CalendarDays aria-hidden />
          </EmptyMedia>
          <EmptyTitle>No upcoming deadlines</EmptyTitle>
          <EmptyDescription>
            Nothing outstanding right now. New work will appear here as
            teachers set due dates.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button
            nativeButton={false}
            render={<Link href="/student/subjects" />}
            className="min-h-11 bg-[var(--sign-panel)] px-4 text-sm font-bold text-[var(--sign-paper)] hover:bg-[var(--sign-panel)]/85"
          >
            Browse subjects
          </Button>
        </EmptyContent>
      </Empty>
    ) : null}
    {Array.from(groups, ([label, items]) => <section key={label} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-xl font-extrabold [font-family:var(--font-display)]">
          {relativeLabel(label)}
        </h2>
        <span className="text-xs font-bold tabular-nums text-[var(--sign-muted)]">
          {items.length} due
        </span>
      </div>
      <ul className="border-2 border-[var(--sign-line)] bg-[var(--sign-card)]">
        {items.map(item => <li key={item.id} className="border-b border-[var(--sign-line)] last:border-b-0">
          <Link
            href={`/student/assessments/${item.id}`}
            className="group flex min-h-14 items-center gap-3 px-4 py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sign-focus)] focus-visible:ring-inset"
          >
            <span
              aria-hidden
              className={`flex size-11 shrink-0 items-center justify-center text-lg font-black [font-family:var(--font-display)] ${gradeColor(item.subjectTerm.subject.subjectDefinition.gradeLevel.code).tileClass}`}
            >
              {item.subjectTerm.subject.subjectDefinition.gradeLevel.code.slice("GRADE_".length)}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-bold leading-snug underline-offset-4 group-hover:underline">
                {item.title}
              </span>
              <span className="text-xs text-[var(--sign-muted)]">
                {item.subjectTerm.subject.title} · {formatDateTime(item.dueAt)}
              </span>
            </span>
            <ChevronRight
              size={20}
              aria-hidden
              className="shrink-0 text-[var(--sign-muted)] transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
            />
          </Link>
        </li>)}
      </ul>
    </section>)}
  </main>;
}
