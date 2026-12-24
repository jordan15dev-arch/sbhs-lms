import Link from "next/link";
import { connection } from "next/server";

import { academicPageSession } from "@/lib/lms/access";
import {
  NoticeBanner,
  unavailableNotice
} from "@/components/lms/student/notice-banner";
import { listGradeLevels } from "@/lib/lms/section-queries";
import { gradeColor } from "@/components/dashboard/grade-color";

import { effectiveRole } from "@/components/layouts/workspace-config";
import { gradeThemeTokensClass } from "@/components/dashboard/grade-color";
import { GradeBand } from "@/components/lms/student/grade-band";
import { studentOverhaulBaseTokensClass } from "@/components/sign/sign-classes";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { prisma } from "@/server/db/prisma";
import { parseRoles } from "@/lib/roles";


export const metadata = { title: "Browse Subjects" };

// Reads the session cookie, so this route can't be prerendered into the
// static shell — let it block and render per request instead.
export const instant = false;

/** Enrollment status as a canon chip (text always carries the state). */
function StatusChip({ kind }: { kind: "enrolled" | "awaiting" | "rejected" | "revoked" }) {
  const labels = {
    enrolled: "Enrolled",
    awaiting: "Awaiting approval",
    rejected: "Request rejected",
    revoked: "Access ended",
  } as const;
  const styles = {
    enrolled: "bg-[var(--ov-accent)] text-[var(--ov-accent-fg)]",
    awaiting: "border border-[var(--ov-line)] text-[var(--ov-fg)]",
    revoked: "border border-[var(--ov-line)] text-[var(--ov-muted)]",
    rejected:
      "border border-[#B91C1C] text-[#B91C1C] dark:border-[#FF9AA0] dark:text-[#FF9AA0]",
  } as const;
  return (
    <span
      className={`inline-flex min-h-7 items-center rounded-full px-2.5 text-xs font-bold ${styles[kind]}`}
    >
      {labels[kind]}
    </span>
  );
}

/** Subject catalogue for students: published subjects only. */
export default async function BrowseSubjectsPage({ searchParams }: PageProps<"/student/subjects">) {
  // The session check reads the clock (token expiry), which is unstable
  // during prerendering — stop the static shell here.
  await connection();

  const session = await academicPageSession();
  const params = await searchParams;
  const gradeParam = typeof params.grade === "string" ? params.grade : "";
  const notice = typeof params.notice === "string" ? params.notice : "";
  const grades = await listGradeLevels(prisma);
  const selected = grades.find(g => g.code === gradeParam);
  const grade = selected?.code ?? null;

  const roles = parseRoles(session.user.role);
  const isStudent = roles.includes("student");
  // Non-student viewers render in their own workspace shell (see
  // student/layout.tsx), which defines no --ov-* tokens, so declare the
  // base tokens plus the blue default theme on <main> for them; the
  // student shell already provides the viewer's grade theme.
  const needsPageOverhaulTokens = effectiveRole(roles) !== "student";

  const subjects = await prisma.subject.findMany({
    where: { published: true, ...(grade ? { subjectDefinition: { gradeLevel: { code: grade } } } : {}) },
    orderBy: [{ subjectDefinition: { gradeLevel: { sortOrder: "asc" } } }, { createdAt: "asc" }],
    include: {
      teacher: { select: { name: true } },
      subjectDefinition: { select: { gradeLevel: { select: { code: true, name: true } } } },
      sectionAssignments: { where: { endedAt: null }, select: { section: { select: { name: true, academicYear: true } } } },
      modules: { include: { lessons: { select: { id: true } } } },
      // Which of these is the student already in (empty array for
      // non-students — they see the catalogue read-only).
      enrollments: {
        where: { studentId: session.user.id },
        select: { reviewStatus: true }
      }
    }
  });

  return (
    <main
      id="main-content"
      className={needsPageOverhaulTokens ? `flex flex-col gap-5 ${studentOverhaulBaseTokensClass} ${gradeThemeTokensClass(null)}` : "flex flex-col gap-5"}
    >
      <header className="flex flex-col gap-1.5">
        <h1 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
          Browse subjects
        </h1>
        <p className="text-sm text-[var(--ov-muted)]">
          {isStudent
            ? "When an administrator approves your section, you get access to its published subjects."
            : "Published subjects across all grades."}
        </p>
        {isStudent && (
          <p>
            <Link href="/student/sections" className="inline-flex min-h-11 items-center font-bold text-[var(--ov-accent-text)] underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ov-ground)]">Choose a section</Link>
          </p>
        )}
      </header>

      {notice === "unavailable" ? (
        <NoticeBanner message={unavailableNotice} />
      ) : null}

      <nav aria-label="Filter by grade level" className="flex flex-wrap gap-2">
        {[{ value: null, label: "All grades" }, ...grades.map(g => ({ value: g.code, label: g.name }))].map(({ value, label }) => {
          const active = grade === value;
          const colors = value ? gradeColor(value) : null;
          return (
            <Link
              key={value ?? "all"}
              href={value ? `/student/subjects?grade=${value}` : "/student/subjects"}
              aria-current={active || undefined}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-bold transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset motion-reduce:transition-none ${
                active && colors
                  ? `border border-transparent ${colors.tileClass} ${colors.focusRingClass}`
                  : active
                    ? "border border-transparent bg-[var(--ov-accent)] text-[var(--ov-accent-fg)] focus-visible:ring-[var(--ov-accent-fg)]"
                    : "border border-[var(--ov-line)] bg-[var(--ov-card)] text-[var(--ov-fg)] hover:border-[var(--ov-accent)] hover:text-[var(--ov-accent-text)] focus-visible:ring-[var(--ov-focus)]"
              }`}
            >
              {colors && !active ? (
                <span aria-hidden className={`size-2.5 shrink-0 rounded-full ${colors.progressClass}`} />
              ) : null}
              {label}
            </Link>
          );
        })}
      </nav>

      {subjects.length === 0 ? (
        <Empty className="w-full rounded-xl border border-[var(--ov-line)] bg-[var(--ov-card)]">
          <EmptyHeader>
            <EmptyTitle>{selected ? `No ${selected.name} subjects published yet` : "No subjects published yet"}</EmptyTitle>
            <EmptyDescription>
              Check back soon — teachers are still writing material.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {subjects.map((subject) => {
            const lessonCount = subject.modules.reduce(
              (total, module) => total + module.lessons.length,
              0
            );
            const status = subject.enrollments[0]?.reviewStatus;

            return (
              <article
                key={subject.id}
                className="flex flex-col overflow-hidden rounded-xl border border-[var(--ov-line)] bg-[var(--ov-card)]"
              >
                <GradeBand
                  gradeLevel={subject.subjectDefinition.gradeLevel.code}
                  label={subject.subjectDefinition.gradeLevel.name}
                />

                <div className="flex min-w-0 flex-1 flex-col gap-3 p-4 sm:p-5">
                  <div>
                    <h2 className="text-lg font-extrabold leading-tight tracking-tight">
                      {subject.title}
                    </h2>
                    <p className="mt-1 text-xs text-[var(--ov-muted)]">
                      {subject.teacher?.name ?? "Unassigned"} · {lessonCount} lessons
                    </p>
                    {subject.sectionAssignments.map(({ section }) => <p key={section.name} className="text-sm">{section.name} · {section.academicYear}</p>)}
                  </div>

                  {subject.description ? (
                    <p className="text-sm text-[var(--ov-muted)]">{subject.description}</p>
                  ) : null}

                  <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-1">
                    {status === "REJECTED" ? (
                      <StatusChip kind="rejected" />
                    ) : status === "REVOKED" ? (
                      <StatusChip kind="revoked" />
                    ) : status ? (
                      <StatusChip kind={status === "APPROVED" ? "enrolled" : "awaiting"} />
                    ) : (
                      <span className="text-xs font-bold text-[var(--ov-muted)]">
                        Read-only catalogue
                      </span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
