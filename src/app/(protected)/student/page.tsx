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

  const hasHero = Boolean(data.continueItem || data.subjects.length > 0);
  const firstSubject = data.subjects[0];
  const termChip = firstSubject
    ? `${termLabel(firstSubject.term)} · ${gradeLevelLabel(firstSubject.gradeLevel)}`
    : null;

  // Ring geometry (r=46 in a 110 viewBox): circumference ≈ 289.
  const RING_C = 289;
  const ringOffset = RING_C - (RING_C * data.stats.averageCompletion) / 100;

  const stats: { label: string; value: string }[] = [
    { label: "Subjects enrolled", value: String(data.subjects.length) },
    { label: "Lessons completed", value: String(data.stats.lessonsCompleted) },
    { label: "Average progress", value: `${data.stats.averageCompletion}%` },
  ];

  return (
    <main
      id="main-content"
      className="-mx-4 -my-6 bg-[var(--dp-canvas)] px-4 py-6 text-[var(--dp-ink)] [--dp-canvas:#FAF7F2] [--dp-card:#FFFFFF] [--dp-ink:#1A2332] [--dp-muted:#5B6B7F] [--dp-primary:#0E7C66] [--dp-primary-deep:#0A5F4F] [--dp-cta:#FFC24D] [--dp-on-cta:#3D2C00] [--dp-focus:#0E7C66] [--dp-shadow-hero:0_12px_26px_rgba(14,124,102,0.35)] [--dp-shadow-tile:0_3px_10px_rgba(26,35,50,0.07)] sm:-mx-8 sm:px-8 dark:[--dp-canvas:#0F1722] dark:[--dp-card:#1B2635] dark:[--dp-ink:#EDF2F7] dark:[--dp-muted:#9DB2C8] dark:[--dp-primary:#2FA88C] dark:[--dp-primary-deep:#14705A] dark:[--dp-focus:#7FD8BE] dark:[--dp-shadow-hero:0_12px_26px_rgba(0,0,0,0.45)] dark:[--dp-shadow-tile:0_3px_10px_rgba(0,0,0,0.35)]"
    >
      <header>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <time className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--dp-muted)]">
            {now.toLocaleDateString("en-PH", { weekday: "long", day: "numeric", month: "long", timeZone })}
          </time>
          {termChip && (
            <span className="rounded-full bg-[var(--dp-card)] px-3 py-1.5 text-xs font-bold text-[var(--dp-primary)] shadow-[var(--dp-shadow-tile)]">
              {termChip}
            </span>
          )}
        </div>
        <h1 className="mt-3 [font-family:var(--font-display)] text-3xl font-extrabold leading-tight sm:text-4xl">
          {greeting}
          {name && `, ${name}`}
        </h1>
        <p className="mt-2 text-sm text-[var(--dp-muted)]">
          Here’s what’s happening with your learning today.
        </p>
        {data.stats.dueSoon > 0 && (
          <Link
            href="/student/calendar"
            className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-[#FDEBEC] px-4 text-sm font-bold text-[#B4232A] shadow-[var(--dp-shadow-tile)] transition duration-200 hover:brightness-[0.98] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dp-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--dp-canvas)] dark:bg-[#3A1F24] dark:text-[#FFB3B8]"
          >
            <Clock size={16} aria-hidden />
            {data.stats.dueSoon} due in the next 7 days
          </Link>
        )}
      </header>

      {/*
        Layout: single column on phones (hero → summary → subjects).
        On lg the summary moves to a right rail beside the hero via
        explicit grid placement; the subjects column drops below the hero.
      */}
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
        {hasHero && (
          <div className="lg:col-start-1 lg:row-start-1">
            {data.continueItem ? (
              <ContinueCard item={data.continueItem} />
            ) : (
              <CaughtUpCard />
            )}
          </div>
        )}

        <section
          aria-label="Summary"
          className="rounded-[22px] bg-[var(--dp-card)] p-5 shadow-[var(--dp-shadow-tile)] lg:col-start-2 lg:row-start-1"
        >
          <div className="mb-4 hidden justify-center lg:flex">
            <svg
              width="132"
              height="132"
              viewBox="0 0 110 110"
              role="img"
              aria-label={`Average progress ${data.stats.averageCompletion}%`}
            >
              <circle cx="55" cy="55" r="46" fill="none" className="stroke-[var(--dp-canvas)]" strokeWidth="12" />
              <circle
                cx="55"
                cy="55"
                r="46"
                fill="none"
                className="stroke-[var(--dp-primary)]"
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray={RING_C}
                strokeDashoffset={ringOffset}
                transform="rotate(-90 55 55)"
              />
              <text
                x="55"
                y="62"
                textAnchor="middle"
                className="fill-[var(--dp-ink)] [font-family:var(--font-display)]"
                fontWeight="800"
                fontSize="24"
              >
                {data.stats.averageCompletion}%
              </text>
            </svg>
          </div>
          <ul className="grid grid-cols-3 gap-2 text-center">
            {stats.map((stat) => (
              <li key={stat.label}>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--dp-muted)]">
                  {stat.label}
                </p>
                <p className="mt-1 [font-family:var(--font-display)] text-2xl font-extrabold tabular-nums text-[var(--dp-ink)]">
                  {stat.value}
                </p>
              </li>
            ))}
          </ul>
        </section>

        <div className={`lg:col-start-1 ${hasHero ? "lg:row-start-2" : "lg:row-start-1"}`}>
          {data.subjects.length === 0 ? (
            <NoEnrollments />
          ) : (
            <section id="subjects">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="[font-family:var(--font-display)] text-xl font-extrabold">Your subjects</h2>
                  <p className="mt-1 text-sm text-[var(--dp-muted)]">
                    {query
                      ? `Results for “${query}”`
                      : "Track progress across your enrolled subjects."}
                  </p>
                </div>
                <Link
                  href={query ? "/student" : "/student/subjects"}
                  className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-[var(--dp-card)] px-4 text-sm font-bold text-[var(--dp-primary)] shadow-[var(--dp-shadow-tile)] transition duration-200 hover:brightness-[0.98] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dp-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--dp-canvas)]"
                >
                  {query ? "Clear search" : "View all"} <ArrowRight size={16} aria-hidden />
                </Link>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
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
                  className="mt-4 w-full rounded-[22px] bg-[var(--dp-card)] text-[var(--dp-ink)] shadow-[var(--dp-shadow-tile)]"
                >
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <SearchX aria-hidden />
                    </EmptyMedia>
                    <EmptyTitle className="[font-family:var(--font-display)] text-base font-bold">
                      No subjects match “{query}”
                    </EmptyTitle>
                    <EmptyDescription>
                      Try a different search, or browse all your subjects.
                    </EmptyDescription>
                  </EmptyHeader>
                  <EmptyContent>
                    <Button nativeButton={false} render={<Link href="/student" />}>
                      Clear search
                    </Button>
                  </EmptyContent>
                </Empty>
              )}
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
