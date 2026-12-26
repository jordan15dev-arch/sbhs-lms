import Link from "next/link";
import { connection } from "next/server";
import {
  BanIcon,
  CircleCheck,
  CircleXIcon,
  ClipboardCheck,
  Clock,
  Search,
  X,
  type LucideIcon
} from "lucide-react";

import {
  canonInputClass,
  canonLinkClass,
  canonPrimaryButtonClass
} from "@/components/sign/sign-classes";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle
} from "@/components/ui/empty";
import { academicPageSession } from "@/lib/lms/access";
import { parsePage } from "@/lib/lms/admin-queries";
import { reviewStatusLabel } from "@/lib/lms/format";
import { listGradeLevels } from "@/lib/lms/section-queries";
import { prisma } from "@/server/db/prisma";
import {
  UNASSIGNED_SECTION_FILTER,
  getTeacherStudents,
  type TeacherStudentsFilters
} from "@/lib/lms/teacher-students-queries";
import { hasAnyRole } from "@/lib/roles";
import type { ReviewStatus } from "@/generated/prisma/client";

export const metadata = { title: "Students" };

export const instant = false;

const chipBaseClass =
  "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm font-bold transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 motion-reduce:transition-none";

const searchFormClass =
  "flex min-h-11 w-full items-center gap-2 rounded-[10px] border border-[var(--ov-line)] bg-[var(--ov-card)] px-3 focus-within:outline-none focus-within:ring-2 focus-within:ring-[var(--ov-focus)] focus-within:ring-offset-2 focus-within:ring-offset-[var(--ov-card)]";

const searchInputClass =
  "h-11 w-full min-w-0 bg-transparent py-2 text-sm font-medium text-[var(--ov-fg)] outline-none placeholder:text-[var(--ov-muted)]";

const searchClearClass =
  "grid size-11 shrink-0 place-items-center rounded-[10px] text-[var(--ov-fg)] hover:bg-[var(--ov-tint)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)]";

const selectClass = `${canonInputClass} w-full min-w-0`;

const filterLabelClass =
  "flex min-w-0 flex-col gap-1.5 text-xs font-bold text-[var(--ov-muted)]";

/**
 * Enrollment status is carried by icon + text + colour together (never
 * colour alone): Approved (check, emerald), Pending (clock, amber wash),
 * Rejected (x, red), Revoked (ban, dashed neutral — lifecycle withdrawal,
 * visually and verbally distinct from an administrative rejection).
 */
const STATUS_META: Record<
  ReviewStatus,
  { icon: LucideIcon; className: string }
> = {
  APPROVED: {
    icon: CircleCheck,
    className: "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
  },
  PENDING: {
    icon: Clock,
    className: "bg-[var(--ov-amber-bg)] text-[var(--ov-amber-fg)]"
  },
  REJECTED: {
    icon: CircleXIcon,
    className: "bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200"
  },
  REVOKED: {
    icon: BanIcon,
    className:
      "border border-dashed border-zinc-400 text-zinc-600 dark:border-zinc-500 dark:text-zinc-300"
  }
};

const SORT_OPTIONS = [
  { value: "name", label: "Name (A–Z)" },
  { value: "email", label: "Email (A–Z)" },
  { value: "section", label: "Section" },
  { value: "recent", label: "Most recently enrolled" }
] as const;

const STATUS_VALUES: ReviewStatus[] = ["APPROVED", "PENDING", "REJECTED", "REVOKED"];

/**
 * Teacher Students roster (TST-01/02, Phase 2): one row per unique student
 * in the viewer's subjects (admins: all subjects, read-only Academic
 * Oversight). Section selection is the prominent chip row; search/filter/
 * sort are a server GET form preserving the section choice. Rows are
 * deliberately not links — the detail page is Phase 3, and grading stays on
 * the existing per-assessment pages (awaiting counts carry no link).
 */
export default async function TeacherStudentsPage({
  searchParams
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  await connection();
  const session = await academicPageSession(["teacher", "admin"]);
  const isAdmin = hasAnyRole(session.user.role, ["admin"]);
  const params = await searchParams;
  const str = (value: string | string[] | undefined) =>
    typeof value === "string" && value ? value : undefined;

  const scope = isAdmin ? {} : { teacherId: session.user.id };
  const [result, subjectOptions, grades] = await Promise.all([
    getTeacherStudents(session.user.id, isAdmin, {
      q: str(params.q),
      section: str(params.section),
      subjectId: str(params.subject),
      status: str(params.status) as TeacherStudentsFilters["status"],
      gradeLevelId: str(params.grade),
      sort: str(params.sort) as TeacherStudentsFilters["sort"],
      page: parsePage(str(params.page))
    }),
    prisma.subject.findMany({
      where: { ...scope, enrollments: { some: {} } },
      orderBy: [{ title: "asc" }, { id: "asc" }],
      select: {
        id: true,
        title: true,
        academicYear: true,
        sectionAssignments: {
          where: { endedAt: null },
          take: 1,
          select: { section: { select: { name: true } } }
        }
      }
    }),
    listGradeLevels(prisma)
  ]);
  const { rows, total, page, pageCount, sections, applied } = result;
  const hasFilters = Boolean(
    applied.q || applied.section || applied.subjectId || applied.gradeLevelId || applied.status
  );

  const hrefWith = (next: {
    q?: string;
    section?: string;
    subject?: string;
    status?: string;
    grade?: string;
    sort?: string;
    page?: number;
  }) => {
    const qs = new URLSearchParams();
    if (next.q) qs.set("q", next.q);
    if (next.section) qs.set("section", next.section);
    if (next.subject) qs.set("subject", next.subject);
    if (next.status) qs.set("status", next.status);
    if (next.grade) qs.set("grade", next.grade);
    if (next.sort && next.sort !== "name") qs.set("sort", next.sort);
    if (next.page) qs.set("page", String(next.page));
    const search = qs.toString();
    return search ? `/teacher/students?${search}` : "/teacher/students";
  };
  const sectionHref = (section: string | undefined) =>
    hrefWith({
      q: applied.q,
      section,
      subject: applied.subjectId,
      status: applied.status,
      grade: applied.gradeLevelId,
      sort: applied.sort
    });
  const pageHref = (target: number) =>
    hrefWith({
      q: applied.q,
      section: applied.section,
      subject: applied.subjectId,
      status: applied.status,
      grade: applied.gradeLevelId,
      sort: applied.sort,
      page: target
    });
  const pageWindow = [...new Set([1, page - 1, page, page + 1, pageCount])]
    .filter((n) => n >= 1 && n <= pageCount)
    .sort((a, b) => a - b);

  const sectionChips = [
    { value: undefined as string | undefined, label: "All sections" },
    ...sections.map((section) => ({
      value: section.id as string | undefined,
      label: `${section.name} · ${section.gradeLevel.name} · ${section.academicYear}`
    })),
    { value: UNASSIGNED_SECTION_FILTER as string | undefined, label: "Unassigned" }
  ];

  const pagerLinkClass =
    "inline-flex min-h-11 min-w-11 items-center justify-center rounded-[10px] border border-[var(--ov-line)] bg-[var(--ov-card)] px-3 text-sm font-bold text-[var(--ov-fg)] transition-colors duration-200 hover:border-[var(--ov-accent)] hover:text-[var(--ov-accent-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ov-ground)] motion-reduce:transition-none";

  return (
    <main id="main-content" className="flex min-w-0 flex-col gap-5 [overflow-wrap:anywhere]">
      <header className="flex flex-col gap-1.5">
        <h1 className="text-[26px] font-extrabold leading-tight tracking-tight sm:text-3xl">
          Students
        </h1>
        <p className="max-w-prose text-sm text-[var(--ov-muted)]">
          {isAdmin
            ? "Academic Oversight — a read-only view of students across all subjects."
            : "Students enrolled in the subjects you teach, grouped by section."}
        </p>
      </header>

      <section aria-label="Filter by section" className="flex flex-col gap-2.5">
        <h2 className="text-sm font-extrabold">Section</h2>
        <nav aria-label="Sections" className="flex flex-wrap gap-2">
          {sectionChips.map((chip) => {
            const active = applied.section === chip.value;
            return (
              <Link
                key={chip.label}
                href={sectionHref(chip.value)}
                aria-current={active || undefined}
                className={`${chipBaseClass} ${
                  active
                    ? "border-transparent bg-[var(--ov-accent)] text-[var(--ov-accent-fg)] focus-visible:ring-[var(--ov-accent-fg)]"
                    : "border-[var(--ov-line)] bg-[var(--ov-card)] text-[var(--ov-fg)] hover:border-[var(--ov-accent)] hover:text-[var(--ov-accent-text)] focus-visible:ring-[var(--ov-focus)]"
                } focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ov-ground)]`}
              >
                {chip.label}
              </Link>
            );
          })}
        </nav>
      </section>

      <form
        action="/teacher/students"
        method="get"
        role="search"
        aria-label="Search and filter students"
        className="flex flex-col gap-3"
      >
        {applied.section ? (
          <input type="hidden" name="section" value={applied.section} />
        ) : null}
        <div className={searchFormClass}>
          <Search size={18} aria-hidden className="shrink-0 text-[var(--ov-muted)]" />
          <input
            name="q"
            type="search"
            aria-label="Search students"
            placeholder="Name or email…"
            defaultValue={applied.q}
            className={searchInputClass}
          />
          {applied.q ? (
            <Link
              href={hrefWith({
                section: applied.section,
                subject: applied.subjectId,
                status: applied.status,
                grade: applied.gradeLevelId,
                sort: applied.sort
              })}
              aria-label="Clear search"
              className={searchClearClass}
            >
              <X size={16} aria-hidden />
            </Link>
          ) : null}
          <button type="submit" className={`${canonPrimaryButtonClass} shrink-0`}>
            Search
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <label className={filterLabelClass}>
            Subject
            <select
              name="subject"
              aria-label="Subject"
              defaultValue={applied.subjectId ?? ""}
              className={selectClass}
            >
              <option value="">All subjects</option>
              {subjectOptions.map((subject) => {
                const sectionName =
                  subject.sectionAssignments[0]?.section.name ?? null;
                const label = `${subject.title}${
                  sectionName ? ` · ${sectionName}` : ""
                }${subject.academicYear ? ` · ${subject.academicYear}` : ""}`;
                return (
                  <option key={subject.id} value={subject.id}>
                    {label}
                  </option>
                );
              })}
            </select>
          </label>
          <label className={filterLabelClass}>
            Grade level
            <select
              name="grade"
              aria-label="Grade level"
              defaultValue={applied.gradeLevelId ?? ""}
              className={selectClass}
            >
              <option value="">All grades</option>
              {grades.map((grade) => (
                <option key={grade.id} value={grade.id}>
                  {grade.name}
                </option>
              ))}
            </select>
          </label>
          <label className={filterLabelClass}>
            Enrollment status
            <select
              name="status"
              aria-label="Enrollment status"
              defaultValue={applied.status ?? ""}
              className={selectClass}
            >
              <option value="">All statuses</option>
              {STATUS_VALUES.map((status) => (
                <option key={status} value={status}>
                  {reviewStatusLabel(status)}
                </option>
              ))}
            </select>
          </label>
          <label className={filterLabelClass}>
            Sort by
            <select
              name="sort"
              aria-label="Sort by"
              defaultValue={applied.sort}
              className={selectClass}
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className={canonPrimaryButtonClass}>
            Apply filters
          </button>
          {hasFilters ? (
            <Link href="/teacher/students" className={canonLinkClass}>
              <X size={16} aria-hidden className="mr-1.5" />
              Clear all filters
            </Link>
          ) : null}
        </div>
      </form>

      <p aria-live="polite" className="text-sm text-[var(--ov-muted)]">
        {total} student{total === 1 ? "" : "s"} · Page {page} of {pageCount}
      </p>

      {total === 0 ? (
        <Empty className="w-full rounded-xl border border-[var(--ov-line)] bg-[var(--ov-card)]">
          <EmptyHeader>
            <EmptyTitle>
              {hasFilters ? "No students match these filters" : "No students yet"}
            </EmptyTitle>
            <EmptyDescription>
              {hasFilters
                ? "Try a different section, subject, status, or search."
                : "Students appear here once they enroll in your subjects."}
            </EmptyDescription>
          </EmptyHeader>
          {hasFilters ? (
            <EmptyContent>
              <Link href="/teacher/students" className={canonLinkClass}>
                Clear all filters
              </Link>
            </EmptyContent>
          ) : null}
        </Empty>
      ) : (
        <section aria-label="Students">
          <ul className="flex flex-col gap-3">
            {rows.map((row) => (
              <li
                key={row.student.id}
                className="flex flex-col gap-3 rounded-xl border border-[var(--ov-line)] bg-[var(--ov-card)] p-4 lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)_minmax(0,1.7fr)_auto] lg:items-start lg:gap-5"
              >
                <div className="min-w-0">
                  <h2 className="text-base font-bold leading-snug tracking-tight">
                    {row.student.name}
                  </h2>
                  <p className="mt-0.5 text-sm text-[var(--ov-muted)] [overflow-wrap:anywhere]">
                    {row.student.email}
                  </p>
                </div>

                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-wide text-[var(--ov-muted)]">
                    Section
                  </p>
                  {row.section ? (
                    <p className="mt-1 text-sm">
                      <span className="font-bold">{row.section.name}</span>{" "}
                      <span className="text-[var(--ov-muted)]">
                        · {row.section.gradeLevel.name} · {row.section.academicYear}
                      </span>
                    </p>
                  ) : (
                    <p className="mt-1 text-sm text-[var(--ov-muted)]">No section assigned</p>
                  )}
                </div>

                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-wide text-[var(--ov-muted)]">
                    Subjects
                  </p>
                  <ul className="mt-1.5 flex flex-wrap gap-1.5">
                    {row.subjects.map((subject) => {
                      const meta = STATUS_META[subject.status];
                      const Icon = meta.icon;
                      const context = [
                        subject.title,
                        subject.sectionName,
                        subject.published ? null : "Draft",
                        subject.academicYear
                      ]
                        .filter(Boolean)
                        .join(" · ");
                      return (
                        <li key={subject.subjectId}>
                          <span
                            className={`inline-flex min-h-7 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${meta.className}`}
                          >
                            <Icon size={13} aria-hidden className="shrink-0" />
                            {context} — {reviewStatusLabel(subject.status)}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                <div className="shrink-0">
                  <p className="text-xs font-bold uppercase tracking-wide text-[var(--ov-muted)]">
                    Awaiting grading
                  </p>
                  <p
                    className={`mt-1 flex items-center gap-1.5 text-base font-extrabold tabular-nums ${
                      row.awaitingGradingCount > 0
                        ? "text-[var(--ov-accent-text)]"
                        : "text-[var(--ov-muted)]"
                    }`}
                  >
                    <ClipboardCheck size={17} aria-hidden className="shrink-0" />
                    {row.awaitingGradingCount}
                    <span className="sr-only">submissions awaiting grading</span>
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {pageCount > 1 ? (
        <nav aria-label="Pagination" className="flex flex-wrap items-center gap-2">
          {page > 1 ? (
            <Link href={pageHref(page - 1)} aria-label="Previous page" className={pagerLinkClass}>
              Previous
            </Link>
          ) : (
            <span aria-disabled="true" className={`${pagerLinkClass} opacity-50`}>
              Previous
            </span>
          )}
          {pageWindow.map((target) => (
            <Link
              key={target}
              href={pageHref(target)}
              aria-current={target === page ? "page" : undefined}
              aria-label={`Page ${target}`}
              className={`${pagerLinkClass} ${
                target === page
                  ? "border-transparent bg-[var(--ov-accent)] text-[var(--ov-accent-fg)] hover:text-[var(--ov-accent-fg)]"
                  : ""
              }`}
            >
              {target}
            </Link>
          ))}
          {page < pageCount ? (
            <Link href={pageHref(page + 1)} aria-label="Next page" className={pagerLinkClass}>
              Next
            </Link>
          ) : (
            <span aria-disabled="true" className={`${pagerLinkClass} opacity-50`}>
              Next
            </span>
          )}
        </nav>
      ) : null}
    </main>
  );
}
