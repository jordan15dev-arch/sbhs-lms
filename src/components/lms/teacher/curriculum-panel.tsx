import { prisma } from "@/server/db/prisma";
import { compatible, componentLabels, kinds, positions } from "@/lib/lms/curriculum";
import { configureCurriculum } from "@/lib/lms/curriculum-actions";
import { formatDateTime } from "@/lib/lms/format";
import type { TermValue } from "@/lib/lms/terms";
import { WorkflowForm } from "@/components/lms/workflow-form";
import { DateTimeInput } from "@/components/lms/date-time-input";

/**
 * The parent teacher term route has authorized the subject viewer. A legacy
 * subject may have no SubjectTerm row for this term: Administrator oversight
 * supplies a synthesized id ("") that must render read-only defaults from
 * `subjectId`/`termValue` without persisting a record (Phase 1A).
 */
export async function CurriculumPanel({ termId, readOnly = false, subjectId, termValue }: {
  termId: string;
  readOnly?: boolean;
  subjectId?: string;
  termValue?: TermValue;
}) {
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
    ? <p className="text-sm text-muted-foreground">This subject is not designated for the Junior High workflow.</p>
    : term.finalizedAt ? null :
    <WorkflowForm action={configureCurriculum} label="Designate subject for Junior High workflow" fields={{ ...fields, action: "designate" }}>
      Enable curriculum checks for this subject’s active and future term exams.
    </WorkflowForm>;
  const modules = await prisma.module.findMany({ where: { subjectId: term.subjectId, term: term.term },
    include: { components: true, lessons: { select: { id: true, title: true } },
      assessments: { where: { subjectTermId: termId }, select: { id: true, title: true, type: true } } } });
  const frozen = effectiveReadOnly || !!term.finalizedAt || !!term.examStartedAt ||
    !!await prisma.submission.count({ where: { assessment: { subjectTermId: termId, scope: "TERM" } } });
  return <section className="grid gap-3 rounded border p-4">
    <h3>Junior High curriculum · {term.curriculumReadyAt ? "Confirmed ready" : "Not confirmed"}</h3>
    <p className="text-sm">{frozen ? "Curriculum locked: the exam has started or the term is finalized." :
      "Map existing content to all six slots. Changes clear readiness. Starting the exam locks these settings for the class."}</p>
    {positions.map(position => {
      const m = modules.find(row => row.position === position);
      if (!m) return <p key={position}>Module {position} — missing</p>;
      return <details key={m.id}><summary>Module {position}: {m.title} · {m.components.length}/6 mapped</summary>
        {kinds.map(kind => {
          const slot = m.components.find(c => c.kind === kind);
          const options = [
            ...m.lessons.filter(() => compatible(kind, "LESSON")).map(l => ({ value: `lesson:${l.id}`, title: l.title })),
            ...m.assessments.filter(a => compatible(kind, a.type)).map(a => ({ value: `assessment:${a.id}`, title: a.title }))
          ];
          const current = slot ? (slot.lessonId ? `lesson:${slot.lessonId}` : `assessment:${slot.assessmentId}`) : "";
          return <div key={kind} className="border-t py-2"><strong>{componentLabels[kind]}</strong>
            {!slot && " — missing"}
            {frozen ? <p>{options.find(o => o.value === current)?.title} {slot?.published && "· published"} {slot?.required && "· required"}</p> :
              <WorkflowForm action={configureCurriculum} fields={{ ...fields, moduleId: m.id, kind, action: "map" }} label="Save slot">
                <select aria-label={componentLabels[kind]} name="target" defaultValue={current}>
                  <option value="">Not mapped</option>
                  {options.map(o => <option key={o.value} value={o.value}>{o.title}</option>)}
                </select>
                <label><input type="checkbox" name="published" defaultChecked={slot?.published} /> Published</label>
                <label><input type="checkbox" name="required" defaultChecked={slot?.required ?? true} /> Required</label>
              </WorkflowForm>}
          </div>;
        })}
      </details>;
    })}
    <p>Exam opens: {term.examOpensAt ? formatDateTime(term.examOpensAt) : "No scheduled opening"}</p>
    {!frozen && <>
      <WorkflowForm action={configureCurriculum} fields={{ ...fields, action: "schedule" }} label="Save opening time">
        <label>Exam opens (Philippine Standard Time, optional) <DateTimeInput name="opensAt" value={term.examOpensAt} /></label>
      </WorkflowForm>
      <WorkflowForm action={configureCurriculum} fields={{ ...fields, action: term.curriculumReadyAt ? "withdraw" : "confirm" }}
        label={term.curriculumReadyAt ? "Withdraw readiness" : "Confirm curriculum ready for examination"} />
    </>}
  </section>;
}
