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
  return <main id="main-content" className="space-y-6">
    <header className="mb-7">
      <time className="text-muted-foreground text-xs font-bold tracking-wide uppercase">
        {now.toLocaleDateString("en-PH", { weekday: "long", day: "numeric", month: "long", timeZone })}</time>
      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="text-lg font-medium">{greeting}{name && `, ${name}`}</h1>
        {data.stats.dueSoon > 0 && <Link href="/student/calendar" className="flex min-h-6 items-center gap-1.5 text-sm font-semibold underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Clock size={16} aria-hidden />{data.stats.dueSoon} due in the next 7 days</Link>}
      </div>
      <p className="mt-2 text-sm text-muted-foreground">Here’s what’s happening with your learning today.</p>
    </header>
    {data.continueItem ? <ContinueCard item={data.continueItem} /> : data.subjects.length > 0 ? <CaughtUpCard /> : null}
    <section aria-label="Summary" className="border bg-border">
      <ul className="grid grid-cols-2 gap-px lg:grid-cols-4">
        <li className="bg-card px-5 py-4">
          <p className="text-xs text-muted-foreground">Subjects enrolled</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{data.subjects.length}</p>
        </li>
        <li className="bg-card px-5 py-4">
          <p className="text-xs text-muted-foreground">Lessons completed</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{data.stats.lessonsCompleted}</p>
        </li>
        <li className="bg-card px-5 py-4">
          <p className="text-xs text-muted-foreground">Average progress</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{data.stats.averageCompletion}%</p>
        </li>
        <li>
          <Link href="/student/calendar" className="block h-full bg-card px-5 py-4 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
            <span className="block text-xs text-muted-foreground">Due soon</span>
            <span className="mt-1 block text-2xl font-bold tabular-nums">{data.stats.dueSoon}</span>
          </Link>
        </li>
      </ul>
    </section>
    {data.subjects.length === 0 ? <NoEnrollments /> : <section id="subjects" className="pt-3">
      <div className="mb-4 flex items-end justify-between gap-4">
        <div><h2 className="text-lg font-bold">Your subjects</h2><p className="mt-1 text-xs text-muted-foreground">
          {query ? `Results for “${query}”` : "Track progress across your enrolled subjects."}</p></div>
        <Link href={query ? "/student" : "/student/subjects"} className="flex shrink-0 items-center gap-2 rounded-none text-sm font-semibold underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {query ? "Clear search" : "View all"} <ArrowRight size={16} /></Link>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {data.subjects.map((subject, index) => subject.title.toLowerCase().includes(query.toLowerCase()) &&
          <SubjectCard key={subject.id} subject={subject} index={index} />)}
      </div>
      {!data.subjects.some(subject => subject.title.toLowerCase().includes(query.toLowerCase())) && <Empty role="status" className="mt-4 w-full">
        <EmptyHeader>
          <EmptyMedia variant="icon"><SearchX aria-hidden /></EmptyMedia>
          <EmptyTitle>No subjects match “{query}”</EmptyTitle>
          <EmptyDescription>Try a different search, or browse all your subjects.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button nativeButton={false} render={<Link href="/student" />}>Clear search</Button>
        </EmptyContent>
      </Empty>}
    </section>}
  </main>;
}
