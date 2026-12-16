import Link from "next/link";
import { connection } from "next/server";
import { ArrowRight, Book, Check, ClipboardCheck, Users } from "lucide-react";

import { StatCard } from "@/components/dashboard/stat-card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { TeacherSubjectCard } from "@/components/lms/teacher/subject-card";
import { academicPageSession } from "@/lib/lms/access";
import { formatDateTime } from "@/lib/lms/format";
import { termLabel } from "@/lib/lms/terms";
import {
  getTeacherDashboard,
  pendingGradingQueue,
  recentTeachingActivity,
} from "@/lib/lms/teacher-queries";
import { hasAnyRole } from "@/lib/roles";

export const metadata = { title: "Teacher Dashboard" };

export const instant = false;

const timeZone = "Asia/Manila";
const statLinkClass =
  "rounded-none hover:ring-1 hover:ring-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Teacher home (shared DashboardShell): greeting, authorized totals
 * (subjects, approved enrollments — rows, not unique students — awaiting
 * grading, finalized terms), the oldest ungraded submissions, recent
 * teaching activity, and the managed-subjects grid. Every figure comes
 * from the existing authorized teacher queries; admins see all subjects,
 * exactly as the previous dashboard behaved. Grading itself stays on the
 * per-assessment pages.
 */
export default async function TeacherDashboardPage() {
  await connection();

  const session = await academicPageSession(["teacher", "admin"]);
  const isAdmin = hasAnyRole(session.user.role, ["admin"]);
  const [dashboard, pending, activity] = await Promise.all([
    getTeacherDashboard(session.user.id, isAdmin),
    pendingGradingQueue(session.user.id, isAdmin),
    recentTeachingActivity(session.user.id, isAdmin),
  ]);
  const { subjects } = dashboard;

  const now = new Date();
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { hour: "numeric", timeZone }).format(now),
  );
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const firstName = session.user.name?.trim().split(/\s+/)[0];

  const totalEnrollments = subjects.reduce((sum, subject) => sum + subject.studentCount, 0);
  const totalPendingGrading = subjects.reduce((sum, subject) => sum + subject.pendingGrading, 0);
  const totalFinalized = subjects.reduce((sum, subject) => sum + subject.finalizedCount, 0);

  return (
    <main id="main-content" className="space-y-6">
      <header className="mb-7">
        <time className="text-muted-foreground text-xs font-bold tracking-wide uppercase">
          {now.toLocaleDateString("en-PH", {
            weekday: "long",
            day: "numeric",
            month: "long",
            timeZone,
          })}
        </time>
        <h1 className="mt-1 text-lg font-medium">
          {greeting}
          {firstName && `, ${firstName}`}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {isAdmin
            ? "Here’s what’s happening across the school’s subjects today."
            : "Here’s what’s happening in your classroom today."}
        </p>
      </header>

      <section
        aria-label="Summary"
        className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 xl:grid-cols-4"
      >
        <Link href="#subjects" className={statLinkClass}>
          <StatCard
            label={isAdmin ? "Subjects (all)" : "Subjects taught"}
            value={subjects.length}
            hint={isAdmin ? "Every subject at the school" : "Subjects you manage"}
            icon={Book}
          />
        </Link>
        <StatCard
          label="Approved enrollments"
          value={totalEnrollments}
          hint="Enrollments, not unique students"
          icon={Users}
        />
        <Link href="#awaiting-grading" className={statLinkClass}>
          <StatCard
            label="Awaiting grading"
            value={totalPendingGrading}
            hint="Submitted work waiting for a grade"
            icon={ClipboardCheck}
          />
        </Link>
        <StatCard
          label="Terms finalized"
          value={totalFinalized}
          hint={isAdmin ? "All subjects (3 terms each)" : "Across your subjects (3 terms each)"}
          icon={Check}
        />
      </section>

      <section id="awaiting-grading" aria-label="Awaiting grading" className="border bg-card">
        <div className="px-5 pt-5">
          <h2 className="text-lg font-bold">Awaiting grading</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Oldest submitted work first. Grading happens on each assessment page.
          </p>
        </div>
        {pending.length ? (
          <ul className="mt-3">
            {pending.map((row) => (
              <li
                key={row.submissionId}
                className="flex flex-wrap items-center justify-between gap-3 border-t px-5 py-4"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium">{row.studentName}</p>
                  <p className="text-sm text-muted-foreground">
                    {row.assessmentTitle} — {row.subjectTitle} · {termLabel(row.term)}
                  </p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    Submitted {formatDateTime(row.submittedAt)}
                  </p>
                </div>
                <Link
                  href={`/teacher/assessments/${row.assessmentId}`}
                  className="flex shrink-0 items-center gap-2 text-sm font-semibold underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Grade <ArrowRight size={16} aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 border-t px-5 py-4 text-sm text-muted-foreground">
            Nothing awaiting grading. New submissions will appear here.
          </p>
        )}
      </section>

      <section aria-label="Recent teaching activity" className="border bg-card">
        <div className="px-5 pt-5">
          <h2 className="text-lg font-bold">Recent activity</h2>
        </div>
        {activity.length ? (
          <ul className="mt-3">
            {activity.map((row, index) => (
              <li key={`${row.assessmentId}-${row.kind}-${index}`} className="border-t px-5 py-4">
                <p className="text-sm">
                  {row.kind === "GRADED" ? "Graded" : "Submitted"} — {row.assessmentTitle}
                  <span className="text-muted-foreground">
                    {" "}
                    · {row.studentName} · {row.subjectTitle}
                  </span>
                </p>
                <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                  {formatDateTime(row.at)}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 border-t px-5 py-4 text-sm text-muted-foreground">
            No recent submissions or grading yet.
          </p>
        )}
      </section>

      <section id="subjects" aria-label={isAdmin ? "All subjects" : "Your subjects"} className="pt-3">
        <div className="mb-4 flex items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold">{isAdmin ? "All subjects" : "Your subjects"}</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Open a subject to manage its modules, lessons, assessments and grades.
            </p>
          </div>
          <p className="shrink-0 text-xs text-muted-foreground tabular-nums">
            {subjects.length} subject{subjects.length === 1 ? "" : "s"}
          </p>
        </div>
        {subjects.length === 0 ? (
          <Empty className="w-full">
            <EmptyHeader>
              <EmptyTitle>No subjects yet</EmptyTitle>
              <EmptyDescription>
                {isAdmin
                  ? "Create the first subject from Administration and assign its teacher."
                  : "Subjects are created from the admin panel."}
              </EmptyDescription>
            </EmptyHeader>
            {isAdmin ? (
              <EmptyContent>
                <Link
                  href="/admin/subjects"
                  className="text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
                >
                  Go to subject administration
                </Link>
              </EmptyContent>
            ) : null}
          </Empty>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {subjects.map((subject) => (
              <TeacherSubjectCard key={subject.id} subject={subject} />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
