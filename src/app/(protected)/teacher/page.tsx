import Link from "next/link";
import { connection } from "next/server";
import { ArrowRight, ClipboardCheck } from "lucide-react";

import {
  signLinkClass,
  signPanelClass,
  signSectionDescClass,
  signSectionTitleClass,
} from "@/components/sign/sign-classes";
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
  "block h-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--sign-yellow)]";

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

  const stats: { label: string; value: number; hint: string; href?: string }[] = [
    {
      label: isAdmin ? "Subjects (all)" : "Subjects taught",
      value: subjects.length,
      hint: isAdmin ? "Every subject at the school" : "Subjects you manage",
      href: "#subjects",
    },
    {
      label: "Approved enrollments",
      value: totalEnrollments,
      hint: "Enrollments, not unique students",
    },
    {
      label: "Awaiting grading",
      value: totalPendingGrading,
      hint: "Submitted work waiting for a grade",
      href: "#awaiting-grading",
    },
    {
      label: "Terms finalized",
      value: totalFinalized,
      hint: isAdmin ? "All subjects (3 terms each)" : "Across your subjects (3 terms each)",
    },
  ];

  return (
    <main id="main-content" className="flex flex-col gap-5">
      <header>
        <h1 className="text-4xl font-extrabold leading-tight [font-family:var(--font-display)]">
          {greeting}
          {firstName && `, ${firstName}`}
        </h1>
        <p className="mt-1.5 text-sm text-[var(--sign-muted)]">
          <time dateTime={now.toISOString()}>
            {now.toLocaleDateString("en-PH", {
              weekday: "long",
              day: "numeric",
              month: "long",
              timeZone,
            })}
          </time>{" "}
          —{" "}
          {isAdmin
            ? "Here’s what’s happening across the school’s subjects today."
            : "Here’s what’s happening in your classroom today."}
        </p>
      </header>

      {totalPendingGrading > 0 ? (
        <Link
          href="#awaiting-grading"
          className="group flex min-h-14 items-stretch overflow-hidden bg-[var(--sign-yellow)] text-[var(--sign-black)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sign-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sign-ground)]"
        >
          <span className="flex flex-1 items-center gap-3 px-5 py-3.5 text-sm font-bold">
            <span
              aria-hidden
              className="flex size-9 shrink-0 items-center justify-center bg-[var(--sign-black)] text-[var(--sign-yellow)]"
            >
              <ClipboardCheck size={17} />
            </span>
            {totalPendingGrading} awaiting grading — oldest first
            <ArrowRight
              size={18}
              aria-hidden
              className="ml-auto shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
            />
          </span>
        </Link>
      ) : null}

      <section
        aria-label="Summary"
        className="grid grid-cols-2 gap-4 bg-[var(--sign-panel)] px-5 py-4 text-[var(--sign-paper)] xl:grid-cols-4"
      >
        {stats.map((stat) => {
          const body = (
            <>
              <p className="text-2xl font-extrabold tabular-nums [font-family:var(--font-display)] sm:text-3xl">
                {stat.value}
              </p>
              <p className="mt-1 text-xs font-bold uppercase tracking-wide text-[var(--sign-paper)]/70">
                {stat.label}
              </p>
              <p className="mt-1 text-xs text-[var(--sign-paper)]/70">{stat.hint}</p>
            </>
          );
          return stat.href ? (
            <Link key={stat.label} href={stat.href} className={statLinkClass}>
              {body}
            </Link>
          ) : (
            <div key={stat.label} className="min-w-0">
              {body}
            </div>
          );
        })}
      </section>

      <section id="awaiting-grading" aria-label="Awaiting grading" className={signPanelClass}>
        <div className="flex flex-col gap-1.5">
          <h2 className={signSectionTitleClass}>Awaiting grading</h2>
          <p className={signSectionDescClass}>
            Oldest submitted work first. Grading happens on each assessment page.
          </p>
        </div>
        {pending.length ? (
          <ul className="flex flex-col">
            {pending.map((row) => (
              <li
                key={row.submissionId}
                className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--sign-line)] py-3 first:border-t-0 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold">{row.studentName}</p>
                  <p className="text-sm text-[var(--sign-muted)]">
                    {row.assessmentTitle} — {row.subjectTitle} · {termLabel(row.term)}
                  </p>
                  <p className="text-xs tabular-nums text-[var(--sign-muted)]">
                    Submitted {formatDateTime(row.submittedAt)}
                  </p>
                </div>
                <Link
                  href={`/teacher/assessments/${row.assessmentId}`}
                  className={`${signLinkClass} shrink-0 gap-2`}
                >
                  Grade <ArrowRight size={16} aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="border-t border-[var(--sign-line)] pt-4 text-sm text-[var(--sign-muted)]">
            Nothing awaiting grading. New submissions will appear here.
          </p>
        )}
      </section>

      <section aria-label="Recent teaching activity" className={signPanelClass}>
        <h2 className={signSectionTitleClass}>Recent activity</h2>
        {activity.length ? (
          <ul className="flex flex-col">
            {activity.map((row, index) => (
              <li
                key={`${row.assessmentId}-${row.kind}-${index}`}
                className="border-t border-[var(--sign-line)] py-3 first:border-t-0 first:pt-0 last:pb-0"
              >
                <p className="text-sm">
                  {row.kind === "GRADED" ? "Graded" : "Submitted"} — {row.assessmentTitle}
                  <span className="text-[var(--sign-muted)]">
                    {" "}
                    · {row.studentName} · {row.subjectTitle}
                  </span>
                </p>
                <p className="mt-1 text-xs tabular-nums text-[var(--sign-muted)]">
                  {formatDateTime(row.at)}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="border-t border-[var(--sign-line)] pt-4 text-sm text-[var(--sign-muted)]">
            No recent submissions or grading yet.
          </p>
        )}
      </section>

      <section id="subjects" aria-label={isAdmin ? "All subjects" : "Your subjects"} className="pt-3">
        <div className="mb-4 flex items-end justify-between gap-4">
          <div>
            <h2 className={signSectionTitleClass}>{isAdmin ? "All subjects" : "Your subjects"}</h2>
            <p className={`${signSectionDescClass} mt-1`}>
              Open a subject to manage its modules, lessons, assessments and grades.
            </p>
          </div>
          <p className="shrink-0 text-xs tabular-nums text-[var(--sign-muted)]">
            {subjects.length} subject{subjects.length === 1 ? "" : "s"}
          </p>
        </div>
        {subjects.length === 0 ? (
          <Empty className="w-full border-2 border-[var(--sign-line)] bg-[var(--sign-card)]">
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
                <Link href="/admin/subjects" className={signLinkClass}>
                  Go to subject administration
                </Link>
              </EmptyContent>
            ) : null}
          </Empty>
        ) : (
          <div className="grid gap-3 xl:grid-cols-2">
            {subjects.map((subject) => (
              <TeacherSubjectCard key={subject.id} subject={subject} />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
