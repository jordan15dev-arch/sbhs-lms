import Link from "next/link";
import { connection } from "next/server";
import { ArrowRight, Book, ChartColumn, Check, Clock } from "lucide-react";
import { ContinueCard } from "@/components/dashboard/continue-card";
import { NoEnrollments } from "@/components/dashboard/no-enrollments";
import { StatCard } from "@/components/dashboard/stat-card";
import { SubjectCard } from "@/components/dashboard/subject-card";
import { getStudentDashboard } from "@/features/performance/student";
import { academicPageSession } from "@/lib/lms/access";

export const metadata = { title: "Student Dashboard" };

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
      <h1 className="mt-1 text-lg font-medium">{greeting}{name && `, ${name}`}</h1>
      <p className="mt-2 text-sm text-muted-foreground">Here’s what’s happening with your learning today.</p>
    </header>
    {data.continueItem && <ContinueCard item={data.continueItem} />}
    <section aria-label="Summary" className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 xl:grid-cols-4">
      <StatCard label="Subjects enrolled" value={data.subjects.length} hint="Approved enrollments" icon={Book} />
      <StatCard label="Lessons completed" value={data.stats.lessonsCompleted} hint="Across your subjects" icon={Check} />
      <StatCard label="Average progress" value={`${data.stats.averageCompletion}%`} hint="Across current terms" icon={ChartColumn} />
      <Link href="/student/calendar" className="rounded-none hover:ring-1 hover:ring-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><StatCard label="Due soon" value={data.stats.dueSoon} hint="Within the next 7 days" icon={Clock} /></Link>
    </section>
    {data.subjects.length === 0 ? <NoEnrollments /> : <section className="pt-3">
      <div className="mb-4 flex items-end justify-between gap-4">
        <div><h2 className="text-lg font-bold">Your subjects</h2><p className="mt-1 text-xs text-muted-foreground">
          {query ? `Results for “${query}”` : "Track progress across your enrolled subjects."}</p></div>
        <Link href={query ? "/student" : "/student/subjects"} className="flex shrink-0 items-center gap-2 rounded-none text-sm font-semibold underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {query ? "Clear search" : "View all"} <ArrowRight size={16} /></Link>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {data.subjects.map((subject) => subject.title.toLowerCase().includes(query.toLowerCase()) &&
          <SubjectCard key={subject.id} subject={subject} />)}
      </div>
      {!data.subjects.some(subject => subject.title.toLowerCase().includes(query.toLowerCase())) && <p className="mt-4 text-sm text-muted-foreground" role="status">No enrolled subjects match your search.</p>}
    </section>}
  </main>;
}
