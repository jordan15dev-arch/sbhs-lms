import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ArrowLeft, ArrowRight, CircleCheck } from "lucide-react";

import {
  EnrollmentStatusChip,
  subjectChipLabel
} from "@/components/lms/teacher/enrollment-status-chip";
import {
  canonChipOutlineClass,
  canonChipSolidClass,
  canonLinkClass,
  canonPanelClass,
  canonSectionDescClass,
  canonSectionTitleClass
} from "@/components/sign/sign-classes";
import { academicPageSession } from "@/lib/lms/access";
import { DISPLAY_STATUS_LABELS } from "@/lib/lms/assessment-status";
import {
  assessmentTypeLabel,
  categoryLabel,
  formatDateTime,
  formatScore,
  reviewStatusLabel
} from "@/lib/lms/format";
import type { Category } from "@/lib/lms/grades";
import type { TermGradeView } from "@/lib/lms/student-queries";
import {
  getTeacherStudentDetail,
  type TeacherStudentDetailSubject
} from "@/lib/lms/teacher-students-queries";
import { currentTerm, isTermValue, TERM_ORDER, termLabel, type TermValue } from "@/lib/lms/terms";
import { hasAnyRole } from "@/lib/roles";
import type { ReviewStatus } from "@/generated/prisma/client";

export const metadata = { title: "Student Detail" };

export const instant = false;

const HISTORICAL_COPY: Record<Exclude<ReviewStatus, "APPROVED">, string> = {
  PENDING: "This enrollment is waiting for an administrator decision. Performance appears here only after approval.",
  REJECTED: "This enrollment request was rejected by an administrator, so no performance is shown for it.",
  REVOKED:
    "Access to this subject ended when the student's section membership changed. Past submissions and grades remain with this subject's records."
};

const CATEGORY_ORDER: Category[] = ["activities", "quizzes", "assignments", "exam"];

function gradePercent(value: number | null) {
  return value === null ? "No graded work yet" : `${value}%`;
}

function finalPercent(final: TermGradeView, category: Category): number | null {
  switch (category) {
    case "activities":
      return final.activitiesPct;
    case "quizzes":
      return final.quizzesPct;
    case "assignments":
      return final.assignmentsPct;
    case "exam":
      return final.examPct;
  }
}

/**
 * Teacher Students detail (TST-03/04, Phase 3): student identity, current
 * section, and viewer-authorized subjects only. Performance is organized by
 * Preliminary/Midterm/Finals tabs (server links, ?term=); completion,
 * eligibility, and grades reuse the Phase 1 query primitives verbatim.
 * Provisional grades and finalized snapshots are labelled distinctly and
 * never conflated; non-APPROVED enrollments show status/history copy only.
 * Grading is linked to the existing per-assessment pages — never duplicated
 * here. Out-of-scope students return NOT_FOUND (OD-TST-2a).
 */
export default async function TeacherStudentDetailPage({
  params,
  searchParams
}: {
  params: Promise<{ studentId: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  await connection();
  const session = await academicPageSession(["teacher", "admin"]);
  const isAdmin = hasAnyRole(session.user.role, ["admin"]);
  const { studentId } = await params;
  const query = await searchParams;
  const termParam = typeof query.term === "string" ? query.term : undefined;

  const detail = await getTeacherStudentDetail(session.user.id, isAdmin, studentId);
  if (!detail) notFound();

  const approved = detail.subjects.filter(subject => subject.enrollment.status === "APPROVED");
  const subjects = [...approved, ...detail.subjects.filter(subject => subject.enrollment.status !== "APPROVED")];
  const firstApproved = approved[0];
  const defaultTerm: TermValue = firstApproved
    ? currentTerm(
        firstApproved.terms.map((term) => ({
          term: term.term,
          finalizedAt: term.finalizedAt
        }))
      )
    : "PRELIM";
  const selectedTerm: TermValue =
    termParam && isTermValue(termParam) ? termParam : defaultTerm;

  const tabClass = (active: boolean) =>
    `inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-bold transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset motion-reduce:transition-none ${
      active
        ? "border border-transparent bg-[var(--ov-accent)] text-[var(--ov-accent-fg)] focus-visible:ring-[var(--ov-accent-fg)]"
        : "border border-[var(--ov-line)] bg-[var(--ov-card)] text-[var(--ov-fg)] hover:border-[var(--ov-accent)] hover:text-[var(--ov-accent-text)] focus-visible:ring-[var(--ov-focus)]"
    }`;

  const subheadingClass = "text-sm font-extrabold";

  return (
    <main id="main-content" className="flex min-w-0 flex-col gap-5 [overflow-wrap:anywhere]">
      <Link href="/teacher/students" className={canonLinkClass}>
        <ArrowLeft size={16} aria-hidden className="mr-1.5" />
        Back to students
      </Link>

      <header className="flex flex-col gap-1.5">
        <h1 className="text-[26px] font-extrabold leading-tight tracking-tight sm:text-3xl">
          {detail.student.name}
        </h1>
        <p className="text-sm text-[var(--ov-muted)] [overflow-wrap:anywhere]">
          {detail.student.email}
        </p>
        <p className="text-sm">
          <span className="font-bold">Section:</span>{" "}
          {detail.section ? (
            <>
              <span className="font-bold">{detail.section.name}</span>{" "}
              <span className="text-[var(--ov-muted)]">
                · {detail.section.gradeLevel.name} · {detail.section.academicYear}
              </span>
            </>
          ) : (
            <span className="text-[var(--ov-muted)]">No section assigned</span>
          )}
        </p>
        {isAdmin ? (
          <p className="mt-1">
            <span className={canonChipOutlineClass}>
              Academic Oversight — read-only
            </span>
          </p>
        ) : null}
      </header>

      <section aria-label="Subjects" className="flex flex-col gap-2.5">
        <h2 className={canonSectionTitleClass}>Subjects</h2>
        <p className={canonSectionDescClass}>
          Showing only subjects in your scope
          {isAdmin ? " (all subjects, as administrator)" : ""}.
        </p>
        <ul className="flex flex-wrap gap-1.5">
          {subjects.map((subject) => (
            <li key={subject.subjectId}>
              <EnrollmentStatusChip status={subject.enrollment.status}>
                {subjectChipLabel(subject)} — {reviewStatusLabel(subject.enrollment.status)}
              </EnrollmentStatusChip>
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Academic performance" className="flex flex-col gap-4">
        <div className="flex flex-col gap-2.5">
          <h2 className={canonSectionTitleClass}>Academic performance</h2>
          <nav aria-label="Terms" className="flex flex-wrap gap-2">
            {TERM_ORDER.map((term) => (
              <Link
                key={term}
                href={`/teacher/students/${studentId}?term=${term}`}
                aria-current={term === selectedTerm ? "page" : undefined}
                className={tabClass(term === selectedTerm)}
              >
                {termLabel(term)}
              </Link>
            ))}
          </nav>
        </div>

        {subjects.map((subject: TeacherStudentDetailSubject) => {
          const status = subject.enrollment.status;
          const term = subject.terms.find((row) => row.term === selectedTerm) ?? null;
          const finalSnapshot = term?.final ?? null;
          const termSubmissions = subject.submissions.filter(
            (submission) => submission.term === selectedTerm
          );
          const completionPct =
            term?.curriculum && term.curriculum.required > 0
              ? Math.round((term.curriculum.completed / term.curriculum.required) * 100)
              : null;

          return (
            <section key={subject.subjectId} aria-label={subject.title} className={canonPanelClass}>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg font-extrabold tracking-tight">{subject.title}</h3>
                <span className="text-sm text-[var(--ov-muted)]">
                  {subject.gradeLevel.name}
                  {subject.sectionName ? ` · ${subject.sectionName}` : ""}
                  {subject.academicYear ? ` · ${subject.academicYear}` : ""}
                </span>
                {!subject.published ? (
                  <span className={canonChipOutlineClass}>Draft</span>
                ) : null}
                <span className="ml-auto">
                  <EnrollmentStatusChip status={status}>
                    {reviewStatusLabel(status)}
                  </EnrollmentStatusChip>
                </span>
              </div>
              <p className="text-xs text-[var(--ov-muted)]">
                {status === "APPROVED" ? "Enrolled since" : "Enrollment recorded"}{" "}
                {formatDateTime(subject.enrollment.enrolledAt)}
              </p>

              {status !== "APPROVED" ? (
                <div className="rounded-[10px] border border-dashed border-[var(--ov-line)] bg-[var(--ov-ground)] p-4">
                  <p className="text-sm font-bold">
                    {reviewStatusLabel(status)} enrollment
                    {status !== "PENDING" ? " — historical record" : ""}
                  </p>
                  <p className="mt-1 text-sm text-[var(--ov-muted)]">
                    {HISTORICAL_COPY[status]}
                  </p>
                </div>
              ) : term ? (
                <>
                  <div className="grid gap-5 lg:grid-cols-2">
                    <section aria-label={`Grade for ${subject.title}, ${termLabel(selectedTerm)}`}>
                      <h4 className={subheadingClass}>Grade — {termLabel(selectedTerm)}</h4>
                      {finalSnapshot ? (
                        <div className="mt-2 flex flex-col gap-2">
                          <p className="flex flex-wrap items-center gap-2">
                            <span className={canonChipSolidClass}>Finalized</span>
                            <span className="text-2xl font-extrabold tabular-nums">
                              {finalSnapshot.finalGrade}%
                            </span>
                          </p>
                          <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-1">
                            {CATEGORY_ORDER.map((category) => (
                              <div key={category} className="flex justify-between gap-2">
                                <dt className="text-[var(--ov-muted)]">
                                  {categoryLabel(category)}
                                </dt>
                                <dd className="font-bold tabular-nums">
                                  {gradePercent(finalPercent(finalSnapshot, category))}
                                </dd>
                              </div>
                            ))}
                          </dl>
                          <p className="text-xs text-[var(--ov-muted)]">
                            Finalized {formatDateTime(finalSnapshot.finalizedAt)}. This snapshot is
                            frozen and cannot change.
                          </p>
                        </div>
                      ) : term.finalizedAt ? (
                        <p className="mt-2 text-sm">
                          Term finalized. No final grade was recorded for this student.
                        </p>
                      ) : !term.id ? (
                        <p className="mt-2 text-sm">This term has not been set up yet.</p>
                      ) : (
                        <div className="mt-2 flex flex-col gap-2">
                          <p className="flex flex-wrap items-center gap-2">
                            <span className={canonChipOutlineClass}>Provisional</span>
                            <span className="text-2xl font-extrabold tabular-nums">
                              {term.provisional.grade === null
                                ? "—"
                                : `${term.provisional.grade}%`}
                            </span>
                          </p>
                          <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-1">
                            {CATEGORY_ORDER.map((category) => (
                              <div key={category} className="flex justify-between gap-2">
                                <dt className="text-[var(--ov-muted)]">
                                  {categoryLabel(category)}
                                </dt>
                                <dd className="font-bold tabular-nums">
                                  {gradePercent(term.provisional.categories[category].percent)}
                                </dd>
                              </div>
                            ))}
                          </dl>
                          <p className="text-xs text-[var(--ov-muted)]">
                            Provisional grade from graded work so far. Completion is tracked
                            separately.
                          </p>
                        </div>
                      )}
                    </section>

                    <section aria-label={`Module completion for ${subject.title}, ${termLabel(selectedTerm)}`}>
                      <h4 className={subheadingClass}>
                        Module completion — {termLabel(selectedTerm)}
                      </h4>
                      {term.curriculum ? (
                        <div className="mt-2 flex flex-col gap-2.5">
                          <p className="text-sm">
                            <strong className="tabular-nums">
                              {term.curriculum.completed} of {term.curriculum.required}
                            </strong>{" "}
                            required components complete
                            {completionPct !== null ? (
                              <span className="text-[var(--ov-muted)]"> ({completionPct}%)</span>
                            ) : null}
                            {!term.curriculum.configured ? (
                              <span className="text-[var(--ov-muted)]">
                                {" "}
                                · Curriculum is not fully set up yet.
                              </span>
                            ) : null}
                          </p>
                          <ul className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2">
                            {term.curriculum.modules.map((module) => {
                              const done = module.components.filter((c) => c.complete).length;
                              const total = module.components.length;
                              const pct = total > 0 ? Math.round((done / total) * 100) : 0;
                              return (
                                <li key={module.id} className="flex flex-col gap-1">
                                  <span className="flex items-baseline justify-between gap-2 text-xs">
                                    <span className="min-w-0">
                                      Module {module.position} · {module.title}
                                    </span>
                                    <span className="shrink-0 font-bold tabular-nums">
                                      {done}/{total}
                                    </span>
                                  </span>
                                  <span
                                    className="block h-1.5 w-full rounded-full bg-[var(--ov-line)]"
                                    role="progressbar"
                                    aria-label={`Module ${module.position} ${module.title}: ${done} of ${total} components complete`}
                                    aria-valuemin={0}
                                    aria-valuemax={total}
                                    aria-valuenow={done}
                                  >
                                    <span
                                      className="block h-full rounded-full bg-[var(--ov-accent)]"
                                      style={{ width: `${pct}%` }}
                                    />
                                  </span>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      ) : (
                        <p className="mt-2 text-sm text-[var(--ov-muted)]">
                          {subject.juniorHighWorkflow
                            ? "Module completion is unavailable for this term."
                            : "No Junior High curriculum completion is tracked for this subject."}
                        </p>
                      )}

                      <h4 className={`${subheadingClass} mt-4`}>Exam eligibility</h4>
                      {term.examEligibility ? (
                        <p className="mt-1.5 text-sm">
                          <span className="inline-flex items-center gap-1.5 font-bold">
                            {!term.examEligibility.reason && (
                              <CircleCheck size={16} aria-hidden className="shrink-0 text-[var(--ov-accent-text)]" />
                            )}
                            {term.examEligibility.statusLabel}
                          </span>
                          {term.examEligibility.reason ? (
                            <span className="block text-[var(--ov-muted)]">
                              {term.examEligibility.reason}
                            </span>
                          ) : null}
                        </p>
                      ) : (
                        <p className="mt-1.5 text-sm text-[var(--ov-muted)]">
                          {subject.juniorHighWorkflow
                            ? "Exam eligibility is unavailable for this term."
                            : "No Junior High eligibility gate for this subject."}
                        </p>
                      )}
                    </section>
                  </div>

                  <section
                    aria-label={`Submissions for ${subject.title}, ${termLabel(selectedTerm)}`}
                    className="border-t border-[var(--ov-line)] pt-4"
                  >
                    <h4 className={subheadingClass}>
                      Submissions — {termLabel(selectedTerm)}
                    </h4>
                    {termSubmissions.length ? (
                      <ul className="mt-1 flex flex-col">
                        {termSubmissions.map((submission) => (
                          <li
                            key={submission.assessmentId}
                            className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ov-line)] py-3 first:border-t-0 first:pt-2 last:pb-0"
                          >
                            <div className="min-w-0 grow basis-80">
                              <p className="text-sm font-bold">
                                {submission.assessmentTitle}
                                <span className="ml-2 text-xs font-semibold text-[var(--ov-muted)]">
                                  {assessmentTypeLabel(submission.type)} ·{" "}
                                  {DISPLAY_STATUS_LABELS[submission.displayStatus]}
                                </span>
                              </p>
                              <p className="mt-0.5 text-xs tabular-nums text-[var(--ov-muted)]">
                                {submission.score !== null
                                  ? `Score ${formatScore(submission.score, submission.maxScore)}`
                                  : "Not graded yet"}
                                {submission.submittedAt
                                  ? ` · Submitted ${formatDateTime(submission.submittedAt)}`
                                  : ""}
                                {submission.gradedAt
                                  ? ` · Graded ${formatDateTime(submission.gradedAt)}`
                                  : ""}
                              </p>
                              {submission.feedback ? (
                                <p className="mt-1 max-w-prose text-sm">
                                  <span className="font-bold">Feedback:</span> {submission.feedback}
                                </p>
                              ) : null}
                            </div>
                            <Link
                              href={`/teacher/assessments/${submission.assessmentId}`}
                              aria-label={`View grading for ${submission.assessmentTitle}`}
                              className={`${canonLinkClass} shrink-0 gap-2`}
                            >
                              View grading <ArrowRight size={16} aria-hidden />
                            </Link>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-1.5 text-sm text-[var(--ov-muted)]">
                        No submissions in {termLabel(selectedTerm)} yet.
                      </p>
                    )}
                  </section>
                </>
              ) : null}
            </section>
          );
        })}
      </section>
    </main>
  );
}
