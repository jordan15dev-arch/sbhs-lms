import Link from "next/link";
import { connection } from "next/server";
import { Search, X } from "lucide-react";

import { gradeColor } from "@/components/dashboard/grade-color";
import { NoticeBanner } from "@/components/lms/student/notice-banner";
import { WorkflowForm } from "@/components/lms/workflow-form";
import { signPrimaryButtonClass } from "@/components/sign/sign-classes";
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

/** Section state as a sign chip (text always carries the state; Browse Subjects pattern). */
function SectionStateChip({ kind }: { kind: "current" | "awaiting" }) {
  const labels = { current: "Current section", awaiting: "Pending" } as const;
  const styles = {
    current: "bg-[var(--sign-panel)] text-[var(--sign-paper)]",
    awaiting: "border-2 border-[var(--sign-line)] text-[var(--sign-fg)]",
  } as const;
  return (
    <span
      className={`inline-flex min-h-7 items-center px-2.5 text-xs font-extrabold uppercase tracking-wide ${styles[kind]}`}
    >
      {labels[kind]}
    </span>
  );
}

const chipBaseClass =
  "inline-flex min-h-11 items-center gap-1.5 border-2 px-3.5 text-sm font-bold transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset motion-reduce:transition-none";

const searchFormClass =
  "flex min-h-11 w-full items-center gap-2 border-2 border-[var(--sign-line)] bg-[var(--sign-card)] px-3 focus-within:outline-none focus-within:ring-2 focus-within:ring-[var(--sign-focus)] focus-within:ring-offset-2 focus-within:ring-offset-[var(--sign-ground)] sm:w-96";
const searchInputClass =
  "h-11 w-full min-w-0 bg-transparent py-2 text-sm font-medium text-[var(--sign-fg)] outline-none placeholder:text-[var(--sign-muted)]";
const searchClearClass =
  "grid size-11 shrink-0 place-items-center text-[var(--sign-fg)] hover:bg-[var(--sign-ground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sign-focus)]";

/**
 * Student section browser (Yellow Signs, mirroring Browse Subjects):
 * year/grade chip filters + search drive a server-paged, numerically
 * ordered card grid. Requesting stays the existing admin-approved flow
 * (`requestSection`); filters never affect authorization.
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
        <h1 className="text-3xl font-extrabold leading-tight [font-family:var(--font-display)] sm:text-4xl">
          Sections
        </h1>
        <p className="font-bold">
          {current
            ? `Current section: ${current.name} · ${current.gradeLevel.name} · ${current.academicYear}`
            : "No section assigned"}
        </p>
        <p className="max-w-prose text-sm text-[var(--sign-muted)]">
          Choose your school year and section. An administrator reviews your request before you can open its published subjects.
          {" "}<Link className="font-bold underline" href="/student">View my subjects</Link>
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
          <Search size={18} aria-hidden className="shrink-0 text-[var(--sign-muted)]" />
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
            className={`${signPrimaryButtonClass} shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sign-focus)]`}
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
                    ? "border-transparent bg-[var(--sign-panel)] text-[var(--sign-paper)] focus-visible:ring-[var(--sign-paper)]"
                    : "border-[var(--sign-line)] bg-[var(--sign-card)] text-[var(--sign-fg)] hover:bg-[var(--sign-ground)] focus-visible:ring-[var(--sign-focus)]"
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
      </section>

      <p aria-live="polite" className="text-sm text-[var(--sign-muted)]">
        {total} section{total === 1 ? "" : "s"} · Page {page} of {pageCount}
      </p>

      {requests.length > 0 && (
        <details className="border-2 border-[var(--sign-line)] bg-[var(--sign-card)] p-4 text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center font-bold">Recent requests</summary>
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
        <Empty className="w-full border-2 border-solid border-[var(--sign-line)] bg-[var(--sign-card)]">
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
                className={`${chipBaseClass} border-[var(--sign-line)] bg-[var(--sign-card)] text-[var(--sign-fg)] hover:bg-[var(--sign-ground)] focus-visible:ring-[var(--sign-focus)]`}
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
                className="flex overflow-hidden border-2 border-[var(--sign-line)] bg-[var(--sign-card)]"
              >
                <div
                  aria-hidden
                  className={`flex w-16 shrink-0 flex-col items-center justify-center gap-0.5 sm:w-20 ${gradeColor(section.gradeLevel.code).tileClass}`}
                >
                  <span className="text-xs font-extrabold uppercase tracking-wide opacity-80">Grade</span>
                  <span className="text-3xl font-black leading-none [font-family:var(--font-display)]">
                    {section.gradeLevel.code.replace(/^GRADE_/, "")}
                  </span>
                </div>

                <div className="flex min-w-0 flex-1 flex-col gap-3 p-4 sm:p-5">
                  <div>
                    <h2 className="text-lg font-extrabold leading-tight [font-family:var(--font-display)]">
                      {section.name}
                    </h2>
                    <p className="mt-1 text-xs text-[var(--sign-muted)]">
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
                        <summary className="flex min-h-11 cursor-pointer items-center gap-1.5 text-sm font-bold tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--sign-focus)]">
                          {publishedCount} published subject{publishedCount === 1 ? "" : "s"}
                        </summary>
                        <ul className="mt-1 text-sm text-[var(--sign-muted)]">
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
                      <SectionStateChip kind="current" />
                    ) : isPending ? (
                      <SectionStateChip kind="awaiting" />
                    ) : !pending && !readOnly ? (
                      <WorkflowForm
                        action={requestSection}
                        fields={{ sectionId: section.id }}
                        label={retry ? "Request again" : current ? "Request transfer" : "Request section"}
                        confirmation={confirmation}
                        buttonClassName={`${signPrimaryButtonClass} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sign-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sign-card)]`}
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
              className={`${chipBaseClass} border-[var(--sign-line)] bg-[var(--sign-card)] text-[var(--sign-fg)] hover:bg-[var(--sign-ground)] focus-visible:ring-[var(--sign-focus)]`}
            >
              Previous
            </Link>
          ) : (
            <span aria-disabled="true" className="inline-flex min-h-11 items-center px-3.5 text-[var(--sign-muted)]">
              Previous
            </span>
          )}
          {pageWindow.map((n, i) => (
            <span key={n} className="inline-flex items-center gap-2">
              {i > 0 && pageWindow[i - 1] < n - 1 && (
                <span aria-hidden="true" className="text-[var(--sign-muted)]">…</span>
              )}
              {n === page ? (
                <span
                  aria-current="page"
                  className="inline-flex min-h-11 items-center border-2 border-transparent bg-[var(--sign-panel)] px-3.5 font-extrabold text-[var(--sign-paper)]"
                >
                  {n}
                </span>
              ) : (
                <Link
                  href={pageHref(n)}
                  aria-label={`Page ${n}`}
                  className={`${chipBaseClass} border-[var(--sign-line)] bg-[var(--sign-card)] text-[var(--sign-fg)] hover:bg-[var(--sign-ground)] focus-visible:ring-[var(--sign-focus)]`}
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
              className={`${chipBaseClass} border-[var(--sign-line)] bg-[var(--sign-card)] text-[var(--sign-fg)] hover:bg-[var(--sign-ground)] focus-visible:ring-[var(--sign-focus)]`}
            >
              Next
            </Link>
          ) : (
            <span aria-disabled="true" className="inline-flex min-h-11 items-center px-3.5 text-[var(--sign-muted)]">
              Next
            </span>
          )}
        </nav>
      )}
    </main>
  );
}
