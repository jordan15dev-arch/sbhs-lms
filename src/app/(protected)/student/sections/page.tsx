import Link from "next/link";
import { connection } from "next/server";
import { ChevronDown } from "lucide-react";
import { prisma } from "@/server/db/prisma";
import { academicPageSession, isImpersonatedSession } from "@/lib/lms/access";
import { getStudentSectionState, listAvailableSectionsForStudent } from "@/lib/lms/section-queries";
import { formatDateTime, reviewStatusLabel } from "@/lib/lms/format";
import { WorkflowForm } from "@/components/lms/workflow-form";
import { gradeColor } from "@/components/dashboard/grade-color";
import {
  canonChipOutlineClass,
  canonChipSolidClass,
  canonPrimaryButtonClass,
} from "@/components/sign/sign-classes";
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
      <h1 className="text-3xl font-extrabold tracking-tight">Sections</h1>
      <p className="font-bold">{current ? `Current section: ${current.name} · ${current.gradeLevel.name} · ${current.academicYear}` : "No section assigned"}</p>
      <p className="max-w-prose text-sm text-[var(--ov-muted)]">
        Choose your school year and section. An administrator reviews your request before you can open its published subjects.
      </p>
      <p>
        <Link className="inline-flex min-h-11 items-center font-bold text-[var(--ov-accent-text)] underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ov-ground)]" href="/student">View my subjects</Link>
      </p>
      {current && <p className="max-w-prose text-sm">If a transfer is approved, access granted by your previous section ends. Your grades and work stay with the original subjects.</p>}
    </header>
    {pending && <p role="status" className="rounded-xl border border-[var(--ov-line)] bg-[var(--ov-tint)] p-4 font-bold text-[var(--ov-tint-fg)]">
      Waiting for approval: {pending.section.name}. You can send another request after a decision.
    </p>}
    {readOnly && <p>Section requests are unavailable during impersonation.</p>}
    {requests.length > 0 && <details className="text-sm">
      <summary className="flex min-h-11 cursor-pointer list-none items-center rounded-[8px] font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ov-ground)] [&::-webkit-details-marker]:hidden">
        Recent requests
        <ChevronDown size={16} aria-hidden className="ml-1 shrink-0" />
      </summary>
      <ul>{requests.map(r => <li key={r.id} className="py-1">{r.section.name} · {r.section.academicYear} · {reviewStatusLabel(r.reviewStatus)} · {formatDateTime(r.requestedAt)}</li>)}</ul>
    </details>}
    {!sections.length && <p>No sections are available yet. Contact your school administrator.</p>}
    {sections.map((section, index) => {
      const previous = sections[index - 1];
      const showGroup = previous?.academicYear !== section.academicYear || previous?.gradeLevelId !== section.gradeLevelId;
      const last = requests.find(r => r.sectionId === section.id);
      const retry = last?.reviewStatus === "REJECTED";
      return <div key={section.id}>
        {showGroup && <h2 className="mb-2 flex items-center gap-3 text-lg font-extrabold tracking-tight">
          <span aria-hidden className={`size-3 rounded-full ${gradeColor(section.gradeLevel.code).progressClass}`} />
          {section.academicYear} · {section.gradeLevel.name}
        </h2>}
        <article className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--ov-line)] bg-[var(--ov-card)] p-4">
          <div className="flex flex-col gap-1">
            <h3 className="text-xl font-bold">{section.name}</h3>
            {section.assignments.length ? <ul className="text-sm">{section.assignments.map(({ subject }) =>
              <li key={subject.id}>{subject.title} · {subject.teacher?.name ?? "Unassigned"}</li>)}</ul> : <p className="text-sm">No published subjects yet.</p>}
            {retry && <p className="text-sm font-bold">Previous request rejected</p>}
          </div>
          {section.id === current?.id ? <span className={canonChipSolidClass}>Current section</span>
            : section.id === pending?.sectionId ? <span className={canonChipOutlineClass}>Pending</span>
            : !pending && !readOnly && <WorkflowForm action={requestSection} fields={{ sectionId: section.id }}
              label={retry ? "Request again" : current ? "Request transfer" : "Request section"}
              confirmation={current ? `Request a transfer from ${current.name} to ${section.name}? Access changes only after approval.` : undefined}
              buttonClassName={canonPrimaryButtonClass} />}
        </article>
      </div>;
    })}
  </main>;
}
