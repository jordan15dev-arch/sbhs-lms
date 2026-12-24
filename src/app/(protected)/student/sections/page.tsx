import Link from "next/link";
import { connection } from "next/server";
import { ChevronDown, Search, X } from "lucide-react";

import { gradeColor } from "@/components/dashboard/grade-color";
import { NoticeBanner } from "@/components/lms/student/notice-banner";
import { WorkflowForm } from "@/components/lms/workflow-form";
import {
  canonChipOutlineClass,
  canonChipSolidClass,
  canonPrimaryButtonClass,
} from "@/components/sign/sign-classes";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { academicPageSession, isImpersonatedSession } from "@/lib/lms/access";
import { parsePage } from "@/lib/lms/admin-queries";
import { formatDateTime, reviewStatusLabel } from "@/lib/lms/format";
import {
  getStudentSectionState,
  listGradeLevels,
  listStudentSectionsPage
} from "@/lib/lms/section-queries";
import { prisma } from "@/server/db/prisma";
import { requestSection } from "./actions";

export const metadata = { title: "Sections" };
export const instant = false;

const chipBaseClass =
  "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm font-bold transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 motion-reduce:transition-none";

const searchFormClass =
  "flex min-h-11 w-full items-center gap-2 rounded-[10px] border border-[var(--ov-line)] bg-[var(--ov-card)] px-3 focus-within:outline-none focus-within:ring-2 focus-within:ring-[var(--ov-focus)] focus-within:ring-offset-2 focus-within:ring-offset-[var(--ov-card)] sm:w-96";
const searchInputClass =
  "h-11 w-full min-w-0 bg-transparent py-2 text-sm font-medium text-[var(--ov-fg)] outline-none placeholder:text-[var(--ov-muted)]";
const searchClearClass =
  "grid size-11 shrink-0 place-items-center rounded-[10px] text-[var(--ov-fg)] hover:bg-[var(--ov-tint)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)]";

/**
 * Student section browser (canon LMS pattern, mirroring Browse Subjects):
 * year/grade chip filters + search drive a server-paged, numerically
 * ordered card grid with expandable published-subject lists. Requesting
 * stays the existing admin-approved flow (`requestSection`); filters
 * never affect authorization. The `--ov-*` tokens come from the student
 * shell root (this page is student-only).
 */
export default async function StudentSections({ searchParams }: PageProps<"/student/sections">) {
  await connection();
  const session = await academicPageSession(["student"]);
  const params = await searchParams;
  const str = (value: string | string[] | undefined) => (typeof value === "string" && value ? value : undefined);
  const yearParam = str(params.year);
  const gradeParam = str(params.grade);
  const query = (str(params.q) ?? "").trim();

  const [grades, { membership, requests }] = await Promise.all([
    listGradeLevels(prisma),
    getStudentSectionState(prisma, session.user.id)
  ]);
  const selectedGrade = grades.find(g => g.code === gradeParam) ?? null;
  const { rows: sections, total, page, pageCount, years, academicYear: selectedYear } =
    await listStudentSectionsPage(prisma, {
      academicYear: yearParam,
      gradeLevelId: selectedGrade?.id,
      q: query,
      page: parsePage(str(params.page))
    });

  const current = membership?.section;
  const pending = requests.find(r => r.reviewStatus === "PENDING");
  const readOnly = isImpersonatedSession(session);
  const hasFilters = Boolean(selectedYear || selectedGrade || query);

  /** Filter href that resets to page 1; pass null to clear a filter. */
  const filterHref = (patch: { year?: string | null; grade?: string | null; q?: string | null }) => {
    const qs = new URLSearchParams();
    const year = patch.year !== undefined ? patch.year : selectedYear;
    if (year) qs.set("year", year);
    const grade = patch.grade !== undefined ? patch.grade : selectedGrade?.code;
    if (grade) qs.set("grade", grade);
    const q = patch.q !== undefined ? patch.q : query || null;
    if (q) qs.set("q", q);
    const search = qs.toString();
    return search ? `/student/sections?${search}` : "/student/sections";
  };
  const pageHref = (target: number) => {
    const qs = new URLSearchParams();
    if (selectedYear) qs.set("year", selectedYear);
    if (selectedGrade) qs.set("grade", selectedGrade.code);
    if (query) qs.set("q", query);
    qs.set("page", String(target));
    return `/student/sections?${qs.toString()}`;
  };
  const pageWindow = [...new Set([1, page - 1, page, page + 1, pageCount])]
    .filter(n => n >= 1 && n <= pageCount)
    .sort((a, b) => a - b);

  return (
    <main id="main-content" className="flex min-w-0 flex-col gap-5 [overflow-wrap:anywhere]">
      <header className="flex flex-col gap-1.5">
        <h1 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
          Sections
        </h1>
        <p className="font-bold">
          {current
            ? `Current section: ${current.name} · ${current.gradeLevel.name} · ${current.academicYear}`
            : "No section assigned"}
        </p>
        <p className="max-w-prose text-sm text-[var(--ov-muted)]">
          Choose your school year and section. An administrator reviews your request before you can open its published subjects.
        </p>
        <p>
          <Link className="inline-flex min-h-11 items-center font-bold text-[var(--ov-accent-text)] underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ov-ground)]" href="/student">View my subjects</Link>
        </p>
        {current && (
          <p className="max-w-prose text-sm">
            If a transfer is approved, access granted by your previous section ends. Your grades and work stay with the original subjects.
          </p>
        )}
      </header>

      {pending && (
        <NoticeBanner
          message={`Waiting for approval: ${pending.section.name}. You can send another request after a decision.`}
        />
      )}
      {readOnly && <p>Section requests are unavailable during impersonation.</p>}

      <section aria-label="Filter sections" className="flex flex-col gap-3">
        <form action="/student/sections" method="get" role="search" className={searchFormClass}>
          {selectedYear && <input type="hidden" name="year" value={selectedYear} />}
          {selectedGrade && <input type="hidden" name="grade" value={selectedGrade.code} />}
          <Search size={18} aria-hidden className="shrink-0 text-[var(--ov-muted)]" />
          <input
            name="q"
            type="search"
            aria-label="Search sections"
            placeholder="Name, number, or adviser…"
            defaultValue={query}
            className={searchInputClass}
          />
          {query ? (
            <Link href={filterHref({ q: null })} aria-label="Clear search" className={searchClearClass}>
              <X size={16} aria-hidden />
            </Link>
          ) : null}
          <button
            type="submit"
            className={`${canonPrimaryButtonClass} shrink-0`}
          >
            Search
          </button>
        </form>

        <nav aria-label="Filter by academic year" className="flex flex-wrap gap-2">
          {[{ value: null, label: "All years" }, ...years.map(y => ({ value: y as string | null, label: y }))].map(({ value, label }) => {
            const active = selectedYear === value;
            return (
              <Link
                key={value ?? "all"}
                href={filterHref({ year: value })}
                aria-current={active || undefined}
                className={`${chipBaseClass} ${
                  active
                    ? "border-transparent bg-[var(--ov-accent)] text-[var(--ov-accent-fg)] focus-visible:ring-[var(--ov-accent-fg)]"
                    : "border-[var(--ov-line)] bg-[var(--ov-card)] text-[var(--ov-fg)] hover:border-[var(--ov-accent)] hover:text-[var(--ov-accent-text)] focus-visible:ring-[var(--ov-focus)]"
                }`}
              >
                {label}
              </Link>
            );
          })}
        </nav>

        <nav aria-label="Filter by grade level" className="flex flex-wrap gap-2">
          {[{ value: null, label: "All grades" }, ...grades.map(g => ({ value: g.code as string | null, label: g.name }))].map(({ value, label }) => {
            const active = selectedGrade?.code === value;
            const colors = value ? gradeColor(value) : null;
            return (
              <Link
                key={value ?? "all"}
                href={filterHref({ grade: value })}
                aria-current={active || undefined}
                className={`${chipBaseClass} ${
                  active && colors
                    ? `border-transparent ${colors.tileClass} ${colors.focusRingClass}`
                    : active
                      ? "border-transparent bg-[var(--ov-accent)] text-[var(--ov-accent-fg)] focus-visible:ring-[var(--ov-accent-fg)]"
                      : "border-[var(--ov-line)] bg-[var(--ov-card)] text-[var(--ov-fg)] hover:border-[var(--ov-accent)] hover:text-[var(--ov-accent-text)] focus-visible:ring-[var(--ov-focus)]"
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
      </section>

      <p aria-live="polite" className="text-sm text-[var(--ov-muted)]">
        {total} section{total === 1 ? "" : "s"} · Page {page} of {pageCount}
      </p>

      {requests.length > 0 && (
        <details className="rounded-xl border border-[var(--ov-line)] bg-[var(--ov-card)] p-4 text-sm">
          <summary className="flex min-h-11 cursor-pointer list-none items-center rounded-[8px] font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ov-ground)] [&::-webkit-details-marker]:hidden">
            Recent requests
            <ChevronDown size={16} aria-hidden className="ml-1 shrink-0" />
          </summary>
          <ul>
            {requests.map(r => (
              <li key={r.id} className="py-1">
                {r.section.name} · {r.section.academicYear} · {reviewStatusLabel(r.reviewStatus)} · {formatDateTime(r.requestedAt)}
              </li>
            ))}
          </ul>
        </details>
      )}

      {total === 0 ? (
        <Empty className="w-full rounded-xl border border-[var(--ov-line)] bg-[var(--ov-card)]">
          <EmptyHeader>
            <EmptyTitle>
              {years.length === 0 ? "No sections are available yet" : "No sections match your filters"}
            </EmptyTitle>
            <EmptyDescription>
              {years.length === 0
                ? "Contact your school administrator."
                : "Try a different year, grade level, or search."}
            </EmptyDescription>
          </EmptyHeader>
          {hasFilters && (
            <EmptyContent>
              <Link
                href="/student/sections"
                className={`${chipBaseClass} border-[var(--ov-line)] bg-[var(--ov-card)] text-[var(--ov-fg)] hover:border-[var(--ov-accent)] hover:text-[var(--ov-accent-text)] focus-visible:ring-[var(--ov-focus)]`}
              >
                Clear filters
              </Link>
            </EmptyContent>
          )}
        </Empty>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {sections.map(section => {
            const last = requests.find(r => r.sectionId === section.id);
            const retry = last?.reviewStatus === "REJECTED";
            const isCurrent = section.id === current?.id;
            const isPending = section.id === pending?.sectionId;
            const publishedCount = section.assignments.length;
            const confirmation = isCurrent
              ? undefined
              : current
                ? `Request a transfer from ${current.name} to ${section.name}? Access changes only after approval.`
                : retry
                  ? `Send another request for ${section.name}? An administrator must approve it before you can open its published subjects.`
                  : `Request ${section.name}? An administrator must approve your request before you can open its published subjects.`;
            return (
              <article
                key={section.id}
                className="flex overflow-hidden rounded-xl border border-[var(--ov-line)] bg-[var(--ov-card)]"
              >
                <div
                  aria-hidden
                  className={`flex w-16 shrink-0 flex-col items-center justify-center gap-0.5 sm:w-20 ${gradeColor(section.gradeLevel.code).tileClass}`}
                >
                  <span className="text-xs font-extrabold uppercase tracking-wide opacity-80">Grade</span>
                  <span className="text-3xl font-black leading-none">
                    {section.gradeLevel.code.replace(/^GRADE_/, "")}
                  </span>
                </div>

                <div className="flex min-w-0 flex-1 flex-col gap-3 p-4 sm:p-5">
                  <div>
                    <h2 className="text-lg font-extrabold leading-tight tracking-tight">
                      {section.name}
                    </h2>
                    <p className="mt-1 text-xs text-[var(--ov-muted)]">
                      {section.gradeLevel.name} · {section.academicYear}
                    </p>
                    {section.adviser && (
                      <p className="mt-1 text-sm">Adviser: {section.adviser.name}</p>
                    )}
                  </div>

                  <div>
                    {publishedCount === 0 ? (
                      <p className="text-sm font-bold tabular-nums">No published subjects yet.</p>
                    ) : (
                      <details>
                        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-[8px] text-sm font-bold tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ov-ground)] [&::-webkit-details-marker]:hidden">
                          {publishedCount} published subject{publishedCount === 1 ? "" : "s"}
                          <ChevronDown size={16} aria-hidden className="shrink-0" />
                        </summary>
                        <ul className="mt-1 text-sm text-[var(--ov-muted)]">
                          {section.assignments.map(({ subject }) => (
                            <li key={subject.id}>
                              {subject.title} · {subject.teacher?.name ?? "Unassigned"}
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                    {retry && <p className="mt-1 text-sm font-bold">Previous request rejected</p>}
                  </div>

                  <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-1">
                    {isCurrent ? (
                      <span className={canonChipSolidClass}>Current section</span>
                    ) : isPending ? (
                      <span className={canonChipOutlineClass}>Pending</span>
                    ) : !pending && !readOnly ? (
                      <WorkflowForm
                        action={requestSection}
                        fields={{ sectionId: section.id }}
                        label={retry ? "Request again" : current ? "Request transfer" : "Request section"}
                        confirmation={confirmation}
                        buttonClassName={canonPrimaryButtonClass}
                      />
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {pageCount > 1 && (
        <nav aria-label="Sections pagination" className="flex flex-wrap items-center gap-2 text-sm">
          {page > 1 ? (
            <Link
              href={pageHref(page - 1)}
              aria-label="Previous page"
              className={`${chipBaseClass} border-[var(--ov-line)] bg-[var(--ov-card)] text-[var(--ov-fg)] hover:border-[var(--ov-accent)] hover:text-[var(--ov-accent-text)] focus-visible:ring-[var(--ov-focus)]`}
            >
              Previous
            </Link>
          ) : (
            <span aria-disabled="true" className="inline-flex min-h-11 items-center px-3.5 text-[var(--ov-muted)]">
              Previous
            </span>
          )}
          {pageWindow.map((n, i) => (
            <span key={n} className="inline-flex items-center gap-2">
              {i > 0 && pageWindow[i - 1] < n - 1 && (
                <span aria-hidden="true" className="text-[var(--ov-muted)]">…</span>
              )}
              {n === page ? (
                <span
                  aria-current="page"
                  className="inline-flex min-h-11 items-center rounded-full border border-transparent bg-[var(--ov-accent)] px-3.5 font-extrabold text-[var(--ov-accent-fg)]"
                >
                  {n}
                </span>
              ) : (
                <Link
                  href={pageHref(n)}
                  aria-label={`Page ${n}`}
                  className={`${chipBaseClass} border-[var(--ov-line)] bg-[var(--ov-card)] text-[var(--ov-fg)] hover:border-[var(--ov-accent)] hover:text-[var(--ov-accent-text)] focus-visible:ring-[var(--ov-focus)]`}
                >
                  {n}
                </Link>
              )}
            </span>
          ))}
          {page < pageCount ? (
            <Link
              href={pageHref(page + 1)}
              aria-label="Next page"
              className={`${chipBaseClass} border-[var(--ov-line)] bg-[var(--ov-card)] text-[var(--ov-fg)] hover:border-[var(--ov-accent)] hover:text-[var(--ov-accent-text)] focus-visible:ring-[var(--ov-focus)]`}
            >
              Next
            </Link>
          ) : (
            <span aria-disabled="true" className="inline-flex min-h-11 items-center px-3.5 text-[var(--ov-muted)]">
              Next
            </span>
          )}
        </nav>
      )}
    </main>
  );
}
