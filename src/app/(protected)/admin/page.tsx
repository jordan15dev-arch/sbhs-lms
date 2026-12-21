import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { ArrowRight, Book, BookOpen, ClipboardCheck, UserPlus } from "lucide-react";

import { StatCard } from "@/components/dashboard/stat-card";
import { summarizeAuditChange } from "@/lib/lms/audit-display";
import { formatDateTime } from "@/lib/lms/format";
import { academicPageSession } from "@/lib/lms/access";
import {
  adminSubjects,
  auditHistory,
  enrollmentQueue,
  pendingCounts,
  teacherQueue,
} from "@/lib/lms/admin-queries";

export const metadata = { title: "Admin Dashboard" };

export const instant = false;

const timeZone = "Asia/Manila";
// Legacy Reviews URLs (/admin?queue=…&status=…&q=…&page=…) keep working:
// the queue moved to /admin/reviews on 2026-12-14 (ADR 0001 amendment).
const LEGACY_REVIEW_PARAMS = ["queue", "status", "q", "page"] as const;

const statLinkClass =
  "rounded-none hover:ring-1 hover:ring-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Admin Overview landing (ADR 0001 amendment, 2026-12-14): pending counts,
 * the oldest waiting requests, catalogue counts, and the most recent audit
 * activity — composed only from the existing authorized admin queries.
 * Decisions still happen one-by-one on the Reviews queue; nothing here
 * writes.
 */
export default async function AdminOverviewPage({
  searchParams,
}: PageProps<"/admin">) {
  await connection();
  const params = await searchParams;
  const legacy = new URLSearchParams();
  for (const key of LEGACY_REVIEW_PARAMS) {
    const value = params[key];
    const firstValue = Array.isArray(value) ? value[0] : value;
    if (firstValue !== undefined) legacy.set(key, firstValue);
  }
  if (legacy.size > 0) redirect(`/admin/reviews?${legacy.toString()}`);

  const { user } = await academicPageSession(["admin"]);
  const now = new Date();
  const [counts, subjects, teachers, enrollments, recent] = await Promise.all([
    pendingCounts(),
    adminSubjects(),
    teacherQueue({ page: 1, status: "PENDING", q: "" }),
    enrollmentQueue({ page: 1, status: "PENDING", q: "" }),
    auditHistory({ page: 1, q: "", action: null }),
  ]);
  const publishedCount = subjects.filter((subject) => subject.published).length;
  const draftCount = subjects.length - publishedCount;
  const oldestTeacher = teachers.rows[0];
  const oldestEnrollment = enrollments.rows[0];
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { hour: "numeric", timeZone }).format(now),
  );
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const firstName = user.name?.trim().split(/\s+/)[0];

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
          Here’s what’s waiting for the school today.
        </p>
      </header>
      {counts.sections > 0 && <Link className="mb-4 block text-sm font-medium underline" href="/admin/reviews?queue=sections">
        Review section requests ({counts.sections} pending)
      </Link>}

      <section
        aria-label="Summary"
        className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 xl:grid-cols-4"
      >
        <Link href="/admin/reviews?queue=teachers" className={statLinkClass}>
          <StatCard
            label="Pending teacher requests"
            value={counts.teachers}
            hint="Oldest first, decided one by one"
            icon={UserPlus}
          />
        </Link>
        <Link href="/admin/reviews?queue=enrollments" className={statLinkClass}>
          <StatCard
            label="Pending enrollments"
            value={counts.enrollments}
            hint="Oldest first, decided one by one"
            icon={ClipboardCheck}
          />
        </Link>
        <Link href="/admin/subjects" className={statLinkClass}>
          <StatCard
            label="Published subjects"
            value={publishedCount}
            hint="Open for enrollment requests"
            icon={BookOpen}
          />
        </Link>
        <Link href="/admin/subjects" className={statLinkClass}>
          <StatCard
            label="Draft subjects"
            value={draftCount}
            hint="Not yet in the catalogue"
            icon={Book}
          />
        </Link>
      </section>

      <section aria-label="Oldest waiting requests" className="border bg-card">
        <div className="flex items-end justify-between gap-4 px-5 pt-5">
          <h2 className="text-lg font-bold">Oldest waiting</h2>
          <Link
            href="/admin/reviews"
            className="flex shrink-0 items-center gap-2 text-sm font-semibold underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Review queue <ArrowRight size={16} aria-hidden />
          </Link>
        </div>
        <ul className="mt-3">
          <li className="flex flex-wrap items-center justify-between gap-3 border-t px-5 py-4">
            <div className="min-w-0">
              <p className="text-sm font-medium">Teacher requests</p>
              {oldestTeacher ? (
                <p className="text-sm text-muted-foreground">
                  Oldest: {oldestTeacher.name} ({oldestTeacher.email})
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">No pending teacher requests.</p>
              )}
              {oldestTeacher ? (
                <p className="text-xs text-muted-foreground tabular-nums">
                  Requested {formatDateTime(oldestTeacher.createdAt)}
                </p>
              ) : null}
            </div>
            {counts.teachers > 0 ? (
              <span className="text-sm tabular-nums text-muted-foreground">
                {counts.teachers} pending
              </span>
            ) : null}
          </li>
          <li className="flex flex-wrap items-center justify-between gap-3 border-t px-5 py-4">
            <div className="min-w-0">
              <p className="text-sm font-medium">Enrollments</p>
              {oldestEnrollment ? (
                <p className="text-sm text-muted-foreground">
                  Oldest: {oldestEnrollment.student.name} — {oldestEnrollment.subject.title}
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">No pending enrollments.</p>
              )}
              {oldestEnrollment ? (
                <p className="text-xs text-muted-foreground tabular-nums">
                  Requested {formatDateTime(oldestEnrollment.enrolledAt)}
                </p>
              ) : null}
            </div>
            {counts.enrollments > 0 ? (
              <span className="text-sm tabular-nums text-muted-foreground">
                {counts.enrollments} pending
              </span>
            ) : null}
          </li>
        </ul>
      </section>

      <section aria-label="Recent administrator activity" className="border bg-card">
        <div className="flex items-end justify-between gap-4 px-5 pt-5">
          <h2 className="text-lg font-bold">Recent activity</h2>
          <Link
            href="/admin/history"
            className="flex shrink-0 items-center gap-2 text-sm font-semibold underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            View history <ArrowRight size={16} aria-hidden />
          </Link>
        </div>
        {recent.rows.length ? (
          <ul className="mt-3">
            {recent.rows.slice(0, 5).map((row) => (
              <li key={row.id} className="border-t px-5 py-4">
                <p className="text-sm">
                  {summarizeAuditChange(row)}
                  {row.target ? (
                    <span className="text-muted-foreground"> — {row.target}</span>
                  ) : null}
                </p>
                <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                  {row.actor} · {formatDateTime(row.createdAt)}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="border-t mt-3 px-5 py-4 text-sm text-muted-foreground">
            No administrator actions yet — decisions and changes will appear here.
          </p>
        )}
      </section>
    </main>
  );
}
