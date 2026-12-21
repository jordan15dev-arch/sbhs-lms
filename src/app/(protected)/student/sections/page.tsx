import Link from "next/link";
import { connection } from "next/server";
import { prisma } from "@/server/db/prisma";
import { academicPageSession, isImpersonatedSession } from "@/lib/lms/access";
import { getStudentSectionState, listAvailableSectionsForStudent } from "@/lib/lms/section-queries";
import { formatDateTime, reviewStatusLabel } from "@/lib/lms/format";
import { WorkflowForm } from "@/components/lms/workflow-form";
import { gradeColor } from "@/components/dashboard/grade-color";
import { requestSection } from "./actions";

export const metadata = { title: "Sections" };
export const instant = false;

export default async function StudentSections() {
  await connection();
  const session = await academicPageSession(["student"]);
  const [sections, { membership, requests }] = await Promise.all([
    listAvailableSectionsForStudent(prisma), getStudentSectionState(prisma, session.user.id)
  ]);
  const current = membership?.section;
  const pending = requests.find(r => r.reviewStatus === "PENDING");
  const readOnly = isImpersonatedSession(session);
  return <main id="main-content" className="flex min-w-0 flex-col gap-5 [overflow-wrap:anywhere]">
    <header className="flex flex-col gap-2">
      <h1 className="text-3xl font-extrabold [font-family:var(--font-display)]">Sections</h1>
      <p className="font-bold">{current ? `Current section: ${current.name} · ${current.gradeLevel.name} · ${current.academicYear}` : "No section assigned"}</p>
      <p className="max-w-prose text-sm text-[var(--sign-muted)]">
        Choose your school year and section. An administrator reviews your request before you can open its published subjects.
        {" "}<Link className="font-bold underline" href="/student">View my subjects</Link>
      </p>
      {current && <p className="max-w-prose text-sm">If a transfer is approved, access granted by your previous section ends. Your grades and work stay with the original subjects.</p>}
    </header>
    {pending && <p role="status" className="border-2 border-[var(--sign-line)] p-4 font-bold">
      Waiting for approval: {pending.section.name}. You can send another request after a decision.
    </p>}
    {readOnly && <p>Section requests are unavailable during impersonation.</p>}
    {requests.length > 0 && <details className="text-sm">
      <summary className="cursor-pointer font-bold">Recent requests</summary>
      <ul>{requests.map(r => <li key={r.id} className="py-1">{r.section.name} · {r.section.academicYear} · {reviewStatusLabel(r.reviewStatus)} · {formatDateTime(r.requestedAt)}</li>)}</ul>
    </details>}
    {!sections.length && <p>No sections are available yet. Contact your school administrator.</p>}
    {sections.map((section, index) => {
      const previous = sections[index - 1];
      const showGroup = previous?.academicYear !== section.academicYear || previous?.gradeLevelId !== section.gradeLevelId;
      const last = requests.find(r => r.sectionId === section.id);
      const retry = last?.reviewStatus === "REJECTED";
      return <div key={section.id}>
        {showGroup && <h2 className="mb-2 flex items-center gap-3 text-lg font-extrabold">
          <span aria-hidden className={`size-4 ${gradeColor(section.gradeLevel.code).swatchClass}`} />
          {section.academicYear} · {section.gradeLevel.name}
        </h2>}
        <article className="flex flex-wrap items-center justify-between gap-4 border-2 border-[var(--sign-line)] bg-[var(--sign-card)] p-4">
          <div className="flex flex-col gap-1">
            <h3 className="text-xl font-bold">{section.name}</h3>
            {section.assignments.length ? <ul className="text-sm">{section.assignments.map(({ subject }) =>
              <li key={subject.id}>{subject.title} · {subject.teacher?.name ?? "Unassigned"}</li>)}</ul> : <p className="text-sm">No published subjects yet.</p>}
            {retry && <p className="text-sm font-bold">Previous request rejected</p>}
          </div>
          {section.id === current?.id ? <strong>Current section</strong>
            : section.id === pending?.sectionId ? <strong>Pending</strong>
            : !pending && !readOnly && <WorkflowForm action={requestSection} fields={{ sectionId: section.id }}
              label={retry ? "Request again" : current ? "Request transfer" : "Request section"}
              confirmation={current ? `Request a transfer from ${current.name} to ${section.name}? Access changes only after approval.` : undefined}
              buttonClassName="min-h-11" />}
        </article>
      </div>;
    })}
  </main>;
}
