import Link from "next/link";
import { connection } from "next/server";

import { academicPageSession } from "@/lib/lms/access";
import {
  NoticeBanner,
  unavailableNotice
} from "@/components/lms/student/notice-banner";
import { GRADE_LEVELS, gradeLevelLabel, isGradeLevelValue } from "@/lib/lms/grade-level";
import { gradeColor } from "@/components/dashboard/grade-color";

import { effectiveRole } from "@/components/layouts/workspace-config";
import { signTokensClass } from "@/components/sign/sign-classes";
import { EnrollButton } from "@/components/lms/student/enroll-button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { prisma } from "@/server/db/prisma";
import { parseRoles } from "@/lib/roles";

import { enrollInSubject } from "./actions";

export const metadata = { title: "Browse Subjects" };

// Reads the session cookie, so this route can't be prerendered into the
// static shell — let it block and render per request instead.
export const instant = false;

/** Enrollment status as a sign chip (text always carries the state). */
function StatusChip({ kind }: { kind: "enrolled" | "awaiting" | "rejected" }) {
  const labels = {
    enrolled: "Enrolled",
    awaiting: "Awaiting approval",
    rejected: "Request rejected",
  } as const;
  const styles = {
    enrolled: "bg-[var(--sign-panel)] text-[var(--sign-paper)]",
    awaiting: "border-2 border-[var(--sign-line)] text-[var(--sign-fg)]",
    rejected:
      "border-2 border-[#B91C1C] text-[#B91C1C] dark:border-[#FF9AA0] dark:text-[#FF9AA0]",
  } as const;
  return (
    <span
      className={`inline-flex min-h-7 items-center px-2.5 text-xs font-extrabold uppercase tracking-wide ${styles[kind]}`}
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
  const grade = isGradeLevelValue(gradeParam) ? gradeParam : null;

  const roles = parseRoles(session.user.role);
  const isStudent = roles.includes("student");
  // Non-student viewers render in their own workspace shell (see
  // student/layout.tsx). The Admin shell is the Register rendering and
  // does not define --sign-* tokens, so declare them on <main> for
  // admin viewers; student/teacher shells already provide them.
  const needsPageSignTokens = effectiveRole(roles) === "admin";

  const subjects = await prisma.subject.findMany({
    where: { published: true, ...(grade ? { gradeLevel: grade } : {}) },
    orderBy: [{ gradeLevel: "asc" }, { createdAt: "asc" }],
    include: {
      teacher: { select: { name: true } },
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
      className={needsPageSignTokens ? `flex flex-col gap-5 ${signTokensClass}` : "flex flex-col gap-5"}
    >
      <header className="flex flex-col gap-1.5">
        <h1 className="text-3xl font-extrabold leading-tight [font-family:var(--font-display)] sm:text-4xl">
          Browse subjects
        </h1>
        <p className="text-sm text-[var(--sign-muted)]">
          {isStudent
            ? "Request enrollment. An administrator verifies access to each subject."
            : "Published subjects across Grades 7–10."}
        </p>
      </header>

      {notice === "unavailable" ? (
        <NoticeBanner message={unavailableNotice} />
      ) : null}

      <nav aria-label="Filter by grade level" className="flex flex-wrap gap-2">
        {[{ value: null, label: "All grades" }, ...GRADE_LEVELS.map(value => ({ value, label: gradeLevelLabel(value) }))].map(({ value, label }) => {
          const active = grade === value;
          const colors = value ? gradeColor(value) : null;
          return (
            <Link
              key={label}
              href={value ? `/student/subjects?grade=${value}` : "/student/subjects"}
              aria-current={active || undefined}
              className={`inline-flex min-h-11 items-center gap-1.5 border-2 px-3.5 text-sm font-bold transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset motion-reduce:transition-none ${
                active && colors
                  ? `border-transparent ${colors.tileClass} ${colors.focusRingClass}`
                  : active
                    ? "border-transparent bg-[var(--sign-panel)] text-[var(--sign-paper)] focus-visible:ring-[var(--sign-paper)]"
                    : "border-[var(--sign-line)] bg-[var(--sign-card)] text-[var(--sign-fg)] hover:bg-[var(--sign-ground)] focus-visible:ring-[var(--sign-focus)]"
              }`}
            >
              {colors && !active ? (
                <span aria-hidden className={`size-2.5 shrink-0 ${colors.swatchClass}`} />
              ) : null}
              {label}
            </Link>
          );
        })}
      </nav>

      {subjects.length === 0 ? (
        <Empty className="w-full border-2 border-solid border-[var(--sign-line)] bg-[var(--sign-card)]">
          <EmptyHeader>
            <EmptyTitle>{grade ? `No ${gradeLevelLabel(grade)} subjects published yet` : "No subjects published yet"}</EmptyTitle>
            <EmptyDescription>
              Check back soon — teachers are still writing material.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {subjects.map((subject) => {
            const lessonCount = subject.modules.reduce(
              (total, module) => total + module.lessons.length,
              0
            );
            const status = subject.enrollments[0]?.reviewStatus;

            return (
              <article
                key={subject.id}
                className="flex overflow-hidden border-2 border-[var(--sign-line)] bg-[var(--sign-card)]"
              >
                <div
                  aria-hidden
                  className={`flex w-16 shrink-0 flex-col items-center justify-center gap-0.5 sm:w-20 ${gradeColor(subject.gradeLevel).tileClass}`}
                >
                  <span className="text-xs font-extrabold uppercase tracking-wide opacity-80">
                    Grade
                  </span>
                  <span className="text-3xl font-black leading-none [font-family:var(--font-display)]">
                    {subject.gradeLevel.slice("GRADE_".length)}
                  </span>
                </div>

                <div className="flex min-w-0 flex-1 flex-col gap-3 p-4 sm:p-5">
                  <div>
                    <h2 className="text-lg font-extrabold leading-tight [font-family:var(--font-display)]">
                      {subject.title}
                    </h2>
                    <p className="mt-1 text-xs text-[var(--sign-muted)]">
                      {gradeLevelLabel(subject.gradeLevel)} · {subject.teacher.name} · {lessonCount} lessons
                    </p>
                  </div>

                  {subject.description ? (
                    <p className="text-sm text-[var(--sign-muted)]">{subject.description}</p>
                  ) : null}

                  <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-1">
                    {status === "REJECTED" ? (
                      <>
                        <StatusChip kind="rejected" />
                        <form action={enrollInSubject}>
                          <input type="hidden" name="subjectId" value={subject.id} />
                          <EnrollButton label="Request again" />
                        </form>
                      </>
                    ) : status ? (
                      <StatusChip kind={status === "APPROVED" ? "enrolled" : "awaiting"} />
                    ) : isStudent ? (
                      <form action={enrollInSubject} className="ml-auto">
                        <input type="hidden" name="subjectId" value={subject.id} />
                        <EnrollButton />
                      </form>
                    ) : (
                      <span className="text-xs font-bold text-[var(--sign-muted)]">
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
