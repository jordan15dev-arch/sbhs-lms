import Link from "next/link";
import { connection } from "next/server";
import { ArrowRight, Clock, SearchX } from "lucide-react";
import { CaughtUpCard, ContinueCard } from "@/components/dashboard/continue-card";
import { NoEnrollments } from "@/components/dashboard/no-enrollments";
import { SubjectCard } from "@/components/dashboard/subject-card";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { getStudentDashboard } from "@/features/performance/student";
import { subjectStatusLabel } from "@/components/dashboard/subject-status";
import { gradeLevelLabel } from "@/lib/lms/grade-level";
import { termLabel } from "@/lib/lms/terms";
import { academicPageSession } from "@/lib/lms/access";

export const instant = false;
const timeZone = "Asia/Manila";

export default async function StudentDashboardPage({ searchParams }: PageProps<"/student">) {
  await connection();
  const { user } = await academicPageSession(["student"]);
  const now = new Date();
  const [data, params] = await Promise.all([getStudentDashboard(user.id, now), searchParams]);
  const query = typeof params.q === "string" ? params.q.trim() : "";
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", timeZone }).format(now));
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const name = user.name?.trim().split(/\s+/)[0];

  const firstSubject = data.subjects[0];
  const uniformTermAndGrade = firstSubject
    ? data.subjects.every(
        (subject) =>
          subject.term === firstSubject.term && subject.gradeLevel === firstSubject.gradeLevel,
      )
    : false;
  const termChip = firstSubject && uniformTermAndGrade
    ? `${termLabel(firstSubject.term)} · ${gradeLevelLabel(firstSubject.gradeLevel)}`
    : null;

  const stats: { label: string; value: string; sub?: string }[] = [
    { label: "Subjects enrolled", value: String(data.subjects.length) },
    { label: "Lessons completed", value: String(data.stats.lessonsCompleted) },
    {
      label: "Average progress",
      value: `${data.stats.averageCompletion}%`,
      sub: subjectStatusLabel(data.stats.averageCompletion),
    },
  ];

  return (
    <main
      id="main-content"
      className="-mx-4 -my-6 bg-[var(--sign-ground)] px-4 py-6 text-[var(--sign-fg)] [--sign-yellow:#FFCC00] [--sign-black:#0B0B0B] [--sign-paper:#FFFFFF] [--sign-fg:#141414] [--sign-ground:#EDEDE8] [--sign-card:#FFFFFF] [--sign-muted:#5F5F58] [--sign-focus:#0B0B0B] [--sign-panel:#0B0B0B] [--sign-line:#0B0B0B] sm:-mx-8 sm:px-8 dark:[--sign-fg:#F5F2E8] dark:[--sign-ground:#121212] dark:[--sign-card:#1E1E1E] dark:[--sign-muted:#A8A29E] dark:[--sign-focus:#FFCC00] dark:[--sign-panel:#2B2B27] dark:[--sign-line:#7A7668]"
    >
      <header>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-4xl font-extrabold leading-tight [font-family:var(--font-display)]">
              {greeting}
              {name && `, ${name}`}
            </h1>
            <p className="mt-1.5 text-sm text-[var(--sign-muted)]">
          <time dateTime={now.toISOString()}>
            {now.toLocaleDateString("en-PH", { weekday: "long", day: "numeric", month: "long", timeZone })}
          </time>{" "}
              — Here’s what’s happening with your learning today.
            </p>
          </div>
          {termChip && (
            <span className="shrink-0 bg-[var(--sign-panel)] px-3 py-1.5 text-xs font-bold text-[var(--sign-paper)]">
              {termChip}
            </span>
          )}
        </div>
      </header>

      <div className="mt-6 flex flex-col gap-4">
        {data.continueItem ? (
          <ContinueCard item={data.continueItem} />
        ) : data.subjects.length > 0 ? (
          <CaughtUpCard />
        ) : null}

        {data.stats.dueSoon > 0 && (
          <Link
            href="/student/calendar"
            className="group flex min-h-14 items-stretch overflow-hidden bg-[var(--sign-yellow)] text-[var(--sign-black)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sign-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sign-ground)]"
          >
            <span className="flex flex-1 items-center gap-3 px-5 py-3.5 text-sm font-bold">
              <span
                aria-hidden
                className="flex size-9 shrink-0 items-center justify-center bg-[var(--sign-black)] text-[var(--sign-yellow)]"
              >
                <Clock size={17} />
              </span>
              {data.stats.dueSoon} due in the next 7 days
              <ArrowRight
                size={18}
                aria-hidden
                className="ml-auto shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
              />
            </span>
          </Link>
        )}

        <section
          aria-label="Summary"
          className="grid grid-cols-3 gap-2 bg-[var(--sign-panel)] px-5 py-4 text-[var(--sign-paper)]"
        >
          {stats.map((stat) => (
            <div key={stat.label} className="min-w-0">
              <p className="text-2xl font-extrabold tabular-nums text-[var(--sign-paper)] [font-family:var(--font-display)]">
                {stat.value}
              </p>
              <p className="mt-1 min-h-5 text-sm font-extrabold uppercase tracking-wide text-[var(--sign-paper)]">
                {stat.sub ?? ""}
              </p>
              <p className="mt-1 text-xs font-bold uppercase tracking-wide text-[var(--sign-paper)]/70">
                {stat.label}
              </p>
            </div>
          ))}
        </section>

        {data.subjects.length === 0 ? (
          <NoEnrollments />
        ) : (
          <section id="subjects" className="pt-2">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-xl font-extrabold [font-family:var(--font-display)]">
                  Your subjects
                </h2>
                <p className="mt-1 text-sm text-[var(--sign-muted)]">
                  {query
                    ? `Results for “${query}”`
                    : "Track progress across your enrolled subjects."}
                </p>
              </div>
              <Link
                href={query ? "/student" : "/student/subjects"}
                className="inline-flex min-h-11 shrink-0 items-center gap-2 border-2 border-[var(--sign-line)] bg-[var(--sign-card)] px-4 text-sm font-bold text-[var(--sign-fg)] transition-colors duration-200 hover:bg-[var(--sign-ground)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sign-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sign-ground)]"
              >
                {query ? "Clear search" : "View all"} <ArrowRight size={16} aria-hidden />
              </Link>
            </div>
            <div className="grid gap-3 xl:grid-cols-2">
              {data.subjects.map(
                (subject, index) =>
                  subject.title.toLowerCase().includes(query.toLowerCase()) && (
                    <SubjectCard key={subject.id} subject={subject} index={index} />
                  ),
              )}
            </div>
            {!data.subjects.some((subject) =>
              subject.title.toLowerCase().includes(query.toLowerCase()),
            ) && (
              <Empty
                role="status"
                className="mt-4 w-full border-2 border-[var(--sign-line)] bg-[var(--sign-card)] text-[var(--sign-fg)]"
              >
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <SearchX aria-hidden />
                  </EmptyMedia>
                  <EmptyTitle className="text-base font-extrabold [font-family:var(--font-display)]">
                    No subjects match “{query}”
                  </EmptyTitle>
                  <EmptyDescription>
                    Try a different search, or browse all your subjects.
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button
                    nativeButton={false}
                    className="min-h-11 bg-[var(--sign-panel)] text-[var(--sign-paper)] hover:bg-[var(--sign-panel)]/85"
                    render={<Link href="/student" />}
                  >
                    Clear search
                  </Button>
                </EmptyContent>
              </Empty>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
