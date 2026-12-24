import { prisma } from "@/server/db/prisma";
import { compatible, componentLabels, kinds, positions } from "@/lib/lms/curriculum";
import { configureCurriculum } from "@/lib/lms/curriculum-actions";
import { formatDateTime } from "@/lib/lms/format";
import type { TermValue } from "@/lib/lms/terms";
import { DateTimeInput } from "@/components/lms/date-time-input";
import { ChevronDown } from "lucide-react";

import { canonInputClass, canonPanelClass, canonPrimaryButtonClass, canonSectionDescClass, canonSectionTitleClass } from "@/components/sign/sign-classes";
import { WorkflowForm } from "@/components/lms/workflow-form";

/**
 * The parent teacher term route has authorized the subject viewer. A legacy
 * subject may have no SubjectTerm row for this term: Administrator oversight
 * supplies a synthesized id ("") that must render read-only defaults from
 * `subjectId`/`termValue` without persisting a record (Phase 1A).
 */
export async function CurriculumPanel({ termId, readOnly = false, subjectId, termValue }: { termId: string; readOnly?: boolean; subjectId?: string; termValue?: TermValue }) {
  const persisted = termId
    ? await prisma.subjectTerm.findUniqueOrThrow({ where: { id: termId },
      include: { subject: { select: { juniorHighWorkflow: true } } } })
    : null;
  const term = persisted ?? {
    id: "",
    subjectId: subjectId ?? "",
    term: termValue ?? "PRELIM",
    curriculumRevision: 0,
    curriculumReadyAt: null,
    examStartedAt: null,
    examOpensAt: null,
    finalizedAt: null,
    subject: await prisma.subject.findUniqueOrThrow({
      where: { id: subjectId ?? "" }, select: { juniorHighWorkflow: true },
    }),
  };
  // A non-persisted term is never mutable, whatever the caller asked for.
  const effectiveReadOnly = readOnly || !persisted;
  const fields = { termId, revision: String(term.curriculumRevision) };
  if (!term.subject.juniorHighWorkflow) return effectiveReadOnly
    ? <p className="text-sm text-[var(--ov-muted)]">This subject is not designated for the Junior High workflow.</p>
    : term.finalizedAt ? null :
    <WorkflowForm action={configureCurriculum} buttonClassName={canonPrimaryButtonClass} label="Designate subject for Junior High workflow" fields={{ ...fields, action: "designate" }}>
      Enable curriculum checks for this subject’s active and future term exams.
    </WorkflowForm>;
  const modules = await prisma.module.findMany({ where: { subjectId: term.subjectId, term: term.term },
    include: { components: true, lessons: { select: { id: true, title: true } },
      assessments: { where: { subjectTermId: termId }, select: { id: true, title: true, type: true } } } });
  const frozen = effectiveReadOnly || !!term.finalizedAt || !!term.examStartedAt ||
    !!await prisma.submission.count({ where: { assessment: { subjectTermId: termId, scope: "TERM" } } });
  return <section aria-label="Junior High curriculum" className={canonPanelClass}>
    <div className="flex flex-col gap-1.5">
      <h2 className={canonSectionTitleClass}>Junior High curriculum · {term.curriculumReadyAt ? "Confirmed ready" : "Not confirmed"}</h2>
      <p className={canonSectionDescClass}>{frozen ? "Curriculum locked: the exam has started or the term is finalized." :
        "Map existing content to all six slots. Changes clear readiness. Starting the exam locks these settings for the class."}</p>
    </div>
    {positions.map(position => {
      const m = modules.find(row => row.position === position);
      if (!m) return <p key={position} className="text-sm text-[var(--ov-muted)]">Module {position} — missing</p>;
      return <details key={m.id} className="border-b border-[var(--ov-line)] pb-3 last:border-b-0"><summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-2 rounded-[8px] text-sm font-bold list-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ov-ground)] [&::-webkit-details-marker]:hidden">Module {position}: {m.title} · {m.components.length}/6 mapped <ChevronDown size={16} aria-hidden className="shrink-0" /></summary>
        {kinds.map(kind => {
          const slot = m.components.find(c => c.kind === kind);
          const options = [
            ...m.lessons.filter(() => compatible(kind, "LESSON")).map(l => ({ value: `lesson:${l.id}`, title: l.title })),
            ...m.assessments.filter(a => compatible(kind, a.type)).map(a => ({ value: `assessment:${a.id}`, title: a.title }))
          ];
          const current = slot ? (slot.lessonId ? `lesson:${slot.lessonId}` : `assessment:${slot.assessmentId}`) : "";
          return <div key={kind} className="flex flex-col gap-2 border-t border-[var(--ov-line)] py-3"><strong className="text-sm">{componentLabels[kind]}</strong>
            {!slot && " — missing"}
            {frozen ? <p className="text-sm">{options.find(o => o.value === current)?.title} {slot?.published && "· published"} {slot?.required && "· required"}</p> :
              <WorkflowForm action={configureCurriculum} buttonClassName={canonPrimaryButtonClass} fields={{ ...fields, moduleId: m.id, kind, action: "map" }} label="Save slot">
                <select aria-label={componentLabels[kind]} name="target" defaultValue={current} className={canonInputClass}>
                  <option value="">Not mapped</option>
                  {options.map(o => <option key={o.value} value={o.value}>{o.title}</option>)}
                </select>
                <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="published" defaultChecked={slot?.published} className="size-4 shrink-0 accent-[var(--ov-accent)]" /> Published</label>
                <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="required" defaultChecked={slot?.required ?? true} className="size-4 shrink-0 accent-[var(--ov-accent)]" /> Required</label>
              </WorkflowForm>}
          </div>;
        })}
      </details>;
    })}
    <p className="text-sm text-[var(--ov-muted)]">Exam opens: {term.examOpensAt ? formatDateTime(term.examOpensAt) : "No scheduled opening"}</p>
    {!frozen && <>
      <WorkflowForm action={configureCurriculum} buttonClassName={canonPrimaryButtonClass} fields={{ ...fields, action: "schedule" }} label="Save opening time">
        <label className="flex flex-col gap-1.5 text-sm font-bold">Exam opens (Philippine Standard Time, optional) <DateTimeInput name="opensAt" className={canonInputClass} value={term.examOpensAt} /></label>
      </WorkflowForm>
      <WorkflowForm action={configureCurriculum} buttonClassName={canonPrimaryButtonClass} fields={{ ...fields, action: term.curriculumReadyAt ? "withdraw" : "confirm" }}
        label={term.curriculumReadyAt ? "Withdraw readiness" : "Confirm curriculum ready for examination"} />
    </>}
  </section>;
}
