import { connection } from "next/server";
import { BookOpen, CircleCheck, TrendingUp } from "lucide-react";
import { CaughtUpCard, ContinueCard } from "@/components/dashboard/continue-card";
import { DuePanel } from "@/components/dashboard/due-panel";
import { NoEnrollments } from "@/components/dashboard/no-enrollments";
import { SubjectExplorer } from "@/components/dashboard/subject-explorer";
import { getStudentDashboard } from "@/features/performance/student";
import { gradeColor } from "@/components/dashboard/grade-color";
import { subjectStatusLabel } from "@/components/dashboard/subject-status";
import { gradeLevelLabel } from "@/lib/lms/grade-level";
import { termLabel } from "@/lib/lms/terms";
import { academicPageSession } from "@/lib/lms/access";

export const metadata = { title: "Overview" };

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
  const uniformTerm = firstSubject
    ? data.subjects.every((subject) => subject.term === firstSubject.term)
    : false;
  const uniformTermAndGrade =
    uniformTerm &&
    firstSubject
      ? data.subjects.every((subject) => subject.gradeLevel === firstSubject.gradeLevel)
      : false;
  // Critique F11: tint chip at content width; when grades/terms mix, fall
  // back to the term alone (uniform) or the server's current term.
  const termChip = firstSubject
    ? uniformTermAndGrade
      ? `${termLabel(firstSubject.term)} · ${gradeLevelLabel(firstSubject.gradeLevel)}`
      : uniformTerm
        ? termLabel(firstSubject.term)
        : data.currentTerm
          ? `Current term: ${termLabel(data.currentTerm)}`
          : null
    : null;
  const termChipClass = firstSubject
    ? uniformTermAndGrade
      ? gradeColor(firstSubject.gradeLevel).bandClass
      : "bg-[var(--ov-tint)] text-[var(--ov-tint-fg)]"
    : "";

  const stats: { label: string; value: string; sub?: string; icon: typeof BookOpen }[] = [
    { label: "Subjects enrolled", value: String(data.subjects.length), icon: BookOpen },
    { label: "Lessons completed (all terms)", value: String(data.stats.lessonsCompleted), icon: CircleCheck },
    {
      label: "Average completion across subjects this term",
      value: `${data.stats.averageCompletion}%`,
      sub: subjectStatusLabel(data.stats.averageCompletion),
      icon: TrendingUp,
    },
  ];
  return (
    <main id="main-content">
      <header>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-[26px] font-extrabold leading-tight tracking-tight sm:text-3xl">
              {greeting}
              {name && `, ${name}`}
            </h1>
            <p className="mt-1 text-sm text-[var(--ov-muted)]">
              <time dateTime={now.toISOString()}>
                {now.toLocaleDateString("en-PH", { weekday: "long", day: "numeric", month: "long", timeZone })}
              </time>
            </p>
          </div>
          {termChip && (
            <span className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-extrabold ${termChipClass}`}>
              {termChip}
            </span>
          )}
        </div>
      </header>

      <div className="mt-5 flex flex-col gap-4">
        {data.continueItem ? (
          <ContinueCard item={data.continueItem} />
        ) : data.subjects.length > 0 ? (
          <CaughtUpCard />
        ) : null}

        {data.subjects.length > 0 && (
          <DuePanel
            overdueCount={data.stats.overdue}
            upcomingCount={data.stats.dueSoon}
            items={data.stats.dueItems}
            now={now}
          />
        )}

        {data.subjects.length > 0 && (
          <section aria-labelledby="summary-heading">
            <h2 id="summary-heading" className="sr-only">
              Your progress summary
            </h2>
            {/* Critique F8: one quiet line on phones so subjects stay near
                the first viewport; full tiles from `lg` up (F19 compact). */}
            <p className="rounded-xl border border-[var(--ov-line)] bg-[var(--ov-card)] px-4 py-3 text-sm font-semibold tabular-nums lg:hidden">
              {data.subjects.length} subjects enrolled · {data.stats.lessonsCompleted} lessons
              completed (all terms) · {data.stats.averageCompletion}% average completion this term
            </p>
            <div className="hidden grid-cols-3 gap-3 sm:gap-4 lg:grid lg:max-w-2xl">
              {stats.map((stat) => {
                const Icon = stat.icon;
                return (
                  <div
                    key={stat.label}
                    className="flex min-w-0 flex-col rounded-xl border border-[var(--ov-line)] bg-[var(--ov-card)] p-3.5 sm:p-4"
                  >
                    <span
                      aria-hidden
                      className="grid size-10 place-items-center rounded-[10px] bg-[var(--ov-tint)] text-[var(--ov-accent-text)]"
                    >
                      <Icon size={19} />
                    </span>
                    <p className="mt-3 text-[26px] font-extrabold leading-none tabular-nums text-[var(--ov-accent-text)] sm:text-3xl">
                      {stat.value}
                    </p>
                    <p className="mt-1.5 flex-1 text-xs font-semibold leading-snug text-[var(--ov-muted)]">
                      {stat.label}
                    </p>
                    <p className="mt-2 min-h-5">
                      {stat.sub && (
                        <span className="inline-block rounded-full bg-[var(--ov-tint)] px-2 py-0.5 text-xs font-bold text-[var(--ov-tint-fg)]">
                          {stat.sub}
                        </span>
                      )}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {data.subjects.length === 0 ? (
          <NoEnrollments pendingSection={data.pendingSection} />
        ) : (
          <section id="subjects" className="mt-4">
            <SubjectExplorer subjects={data.subjects} initialQuery={query} />
          </section>
        )}
      </div>
    </main>
  );
}
