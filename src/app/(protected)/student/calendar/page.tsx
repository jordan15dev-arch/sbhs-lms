import Link from "next/link";
import { connection } from "next/server";
import { CalendarDays, ChevronRight } from "lucide-react";
import { getOverdueDeadlines, getUpcomingDeadlines } from "@/features/assessments/student-deadlines";
import { academicPageSession } from "@/lib/lms/access";
import { formatDateTime } from "@/lib/lms/format";
import { gradeColor } from "@/components/dashboard/grade-color";
import { canonPrimaryButtonClass } from "@/components/sign/sign-classes";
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
  const fetchedAt = new Date();
  const [work, overdue] = await Promise.all([
    getUpcomingDeadlines(session.user.id, fetchedAt),
    getOverdueDeadlines(session.user.id, fetchedAt),
  ]);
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
  const renderItem = (item: (typeof work)[number]) => {
    const closes =
      item.acceptUntil !== null &&
      item.dueAt !== null &&
      item.acceptUntil.getTime() !== item.dueAt.getTime()
        ? ` · closes ${formatDateTime(item.acceptUntil)}`
        : "";
    return (
      <li key={item.id} className="border-b border-[var(--ov-line)] last:border-b-0">
        <Link
          href={`/student/assessments/${item.id}`}
          className="group flex min-h-14 items-center gap-3 px-4 py-2.5 transition-colors duration-200 hover:bg-[var(--ov-tint)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ov-focus)]"
        >
          <span
            aria-hidden
            className={`flex size-11 shrink-0 items-center justify-center rounded-[10px] text-lg font-black ${gradeColor(item.subjectTerm.subject.subjectDefinition.gradeLevel.code).tileClass}`}
          >
            {item.subjectTerm.subject.subjectDefinition.gradeLevel.code.replace(/^GRADE_/, "")}
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="font-bold leading-snug underline-offset-4 group-hover:underline">
              {item.title}
            </span>
            <span className="text-xs text-[var(--ov-tint-fg)]">
              <span className="sr-only">
                Grade {item.subjectTerm.subject.subjectDefinition.gradeLevel.code.replace(/^GRADE_/, "")} ·{" "}
              </span>
              {item.subjectTerm.subject.title} · {formatDateTime(item.dueAt)}{closes}
            </span>
          </span>
          <ChevronRight
            size={20}
            aria-hidden
            className="shrink-0 text-[var(--ov-muted)] transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
          />
        </Link>
      </li>
    );
  };
  return <main id="main-content" className="flex flex-col gap-6">
    <header className="flex flex-col gap-1.5">
      <h1 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
        Deadlines
      </h1>
      <p className="text-sm text-[var(--ov-muted)]">
        Overdue and upcoming assessment deadlines in Philippine time.
      </p>
    </header>
    {groups.size === 0 && overdue.length === 0 ? (
      <Empty className="w-full rounded-xl border border-[var(--ov-line)] bg-[var(--ov-card)]">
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
            className={canonPrimaryButtonClass}
          >
            Browse subjects
          </Button>
        </EmptyContent>
      </Empty>
    ) : null}
    {overdue.length > 0 ? (
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="text-xl font-extrabold tracking-tight">Overdue</h2>
          <span className="text-xs font-bold tabular-nums text-[var(--ov-amber-fg)]">
            {overdue.length} overdue
          </span>
        </div>
        <ul className="overflow-hidden rounded-xl border border-[var(--ov-line)] bg-[var(--ov-card)]">
          {overdue.map(renderItem)}
        </ul>
      </section>
    ) : null}
    {Array.from(groups, ([label, items]) => <section key={label} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-xl font-extrabold tracking-tight">
          {relativeLabel(label)}
        </h2>
        <span className="text-xs font-bold tabular-nums text-[var(--ov-muted)]">
          {items.length} due
        </span>
      </div>
      <ul className="overflow-hidden rounded-xl border border-[var(--ov-line)] bg-[var(--ov-card)]">
        {items.map(renderItem)}
      </ul>
    </section>)}
  </main>;
}
