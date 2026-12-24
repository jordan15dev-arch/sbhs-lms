import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { AttachmentManager } from "@/components/lms/teacher/attachment-manager";
import { attachmentsEnabled } from "@/lib/lms/attachment-provider";
import { AssessmentForm } from "@/components/lms/teacher/assessment-form";
import { SubmissionsTable } from "@/components/lms/teacher/submissions-table";
import { gradeThemeTokensClass } from "@/components/dashboard/grade-color";
import { GradeBand } from "@/components/lms/student/grade-band";
import {
  canonChipOutlineClass,
  canonChipSolidClass,
  canonLinkClass,
  canonPanelClass,
  canonSectionDescClass,
  canonSectionTitleClass,
} from "@/components/sign/sign-classes";
import { hasAnyRole } from "@/lib/roles";
import { allowsDemoDownloads, requireSubjectManager } from "@/lib/lms/access";
import { listManagerAttachments } from "@/lib/lms/attachment-queries";
import {
  assessmentScopeLabel,
  assessmentTypeLabel,
  formatDateTime
} from "@/lib/lms/format";
import { gradeLevelLabel } from "@/lib/lms/grade-level";
import { getTeacherAssessmentPage } from "@/lib/lms/teacher-queries";
import { termLabel } from "@/lib/lms/terms";

import { gradeSubmission, updateAssessment } from "./actions";

export const metadata = { title: "Assessment" };

export const instant = false;

/** One assessment: edit its details and grade the submissions. */
export default async function TeacherAssessmentPage({
  params
}: {
  params: Promise<{ assessmentId: string }>;
}) {
  await connection();

  const { assessmentId } = await params;
  const data = await getTeacherAssessmentPage(assessmentId);

  if (!data) {
    notFound();
  }

  const access = await requireSubjectManager(data.subject.id);

  if (!access.ok) {
    if (access.reason === "UNAUTHENTICATED") {
      redirect(`/auth/sign-in?redirectTo=/teacher/assessments/${assessmentId}`);
    }
    notFound();
  }

  const { assessment, subjectTerm, finalized, counts } = data;
  const isAdminViewer = hasAnyRole(access.data.session.user.role, ["admin"]);
  const readOnly = finalized || isAdminViewer;
  const locked = data.submissions.length > 0;

  const overviewStats = [
    { label: "Enrolled", value: counts.enrolled },
    { label: "Awaiting grading", value: counts.pending },
    { label: "Graded", value: counts.graded },
    { label: "Not started", value: counts.notStarted },
  ];

  return (
    <main
      id="main-content"
      className={`flex flex-col gap-5 ${gradeThemeTokensClass(data.subject.gradeLevel)}`}
    >
      <header className="flex flex-col gap-4">
        <section className="overflow-hidden rounded-xl border border-[var(--ov-line)] bg-[var(--ov-card)]">
          <GradeBand
            gradeLevel={data.subject.gradeLevel}
            label={`${gradeLevelLabel(data.subject.gradeLevel)} · ${termLabel(data.term)}`}
          />
          <div className="flex flex-col gap-2 p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
                {assessment.title}
              </h1>
              <span className={canonChipOutlineClass}>
                {assessmentTypeLabel(assessment.type)}
              </span>
              <span className={canonChipOutlineClass}>
                {assessmentScopeLabel(assessment.scope)}
              </span>
              {finalized ? <span className={canonChipSolidClass}>finalized</span> : null}
            </div>
            <p className="text-sm text-[var(--ov-muted)]">
              <Link
                className={canonLinkClass}
                href={`/teacher/subjects/${data.subject.id}/terms/${data.term}`}
              >
                {data.subject.title} · {gradeLevelLabel(data.subject.gradeLevel)} ·{" "}
                {termLabel(data.term)}
              </Link>
              {assessment.module ? (
                <>
                  {" · "}
                  <Link
                    className={canonLinkClass}
                    href={`/teacher/modules/${assessment.module.id}`}
                  >
                    {assessment.module.title}
                  </Link>
                </>
              ) : null}
              {assessment.lesson ? <> · {assessment.lesson.title}</> : null}
            </p>
          </div>
        </section>
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className={canonPanelClass} aria-label="Details">
          <div className="flex flex-col gap-1.5">
            <h2 className={canonSectionTitleClass}>Details</h2>
            <p className={canonSectionDescClass}>
              Due {formatDateTime(assessment.dueAt)}
              {assessment.acceptUntil
                ? ` · accepting until ${formatDateTime(assessment.acceptUntil)}`
                : ""}{" "}
              · max {assessment.maxScore} points
            </p>
          </div>
          {!readOnly ? (
            <AssessmentForm
              action={updateAssessment}
              subjectTermId={subjectTerm.id}
              term={data.term}
              scope={assessment.scope}
              moduleId={assessment.module?.id ?? undefined}
              lessonId={assessment.lesson?.id ?? undefined}
              assessmentId={assessment.id}
              defaults={{
                title: assessment.title,
                instructions: assessment.instructions,
                dueAt: assessment.dueAt,
                acceptUntil: assessment.acceptUntil,
                maxScore: assessment.maxScore,
                type: assessment.type
              }}
              locked={locked}
              updatedAt={assessment.updatedAt}
              submitLabel="Save assessment"
            />
          ) : (
            <p className="text-sm text-[var(--ov-muted)]">
              {finalized
                ? "This term is finalized; the assessment is read-only."
                : "This assessment is read-only in Academic Oversight."}
            </p>
          )}
        </section>

        <section
          aria-label="Overview"
          className="grid grid-cols-2 gap-3 self-start sm:grid-cols-4 sm:gap-4 lg:grid-cols-2 xl:grid-cols-4"
        >
          {overviewStats.map((stat) => (
            <div
              key={stat.label}
              className="min-w-0 rounded-xl border border-[var(--ov-line)] bg-[var(--ov-card)] p-3.5 sm:p-4"
            >
              <p className="text-2xl font-extrabold tabular-nums text-[var(--ov-accent-text)] sm:text-3xl">
                {stat.value}
              </p>
              <p className="mt-1.5 text-xs font-semibold text-[var(--ov-muted)]">
                {stat.label}
              </p>
            </div>
          ))}
        </section>
      </div>

      <section className={canonPanelClass} aria-label="Attachments">
        <div className="flex flex-col gap-1.5">
          <h2 className={canonSectionTitleClass}>Attachments</h2>
          <p className={canonSectionDescClass}>
            Reference files for these instructions, downloadable by students
            after a malware scan.
          </p>
        </div>
        <AttachmentManager
          ownerKind="assessment"
          ownerId={assessment.id}
          attachments={await listManagerAttachments({ kind: "assessment", id: assessmentId }, allowsDemoDownloads(access.data.session))}
          canMutate={attachmentsEnabled() && !readOnly}
        />
      </section>

      <section className={canonPanelClass} aria-label="Submissions">
        <div className="flex flex-col gap-1.5">
          <h2 className={canonSectionTitleClass}>Submissions</h2>
          <p className={canonSectionDescClass}>
            {isAdminViewer
              ? "Grades recorded by the assigned teacher."
              : "Grade and re-grade until the term is finalized."}
          </p>
        </div>
        <SubmissionsTable
          submissions={data.submissions}
          maxScore={assessment.maxScore}
          action={gradeSubmission}
          finalized={finalized}
          readOnly={isAdminViewer}
        />
      </section>
    </main>
  );
}
