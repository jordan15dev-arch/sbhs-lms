import type { AssessmentType, ComponentKind, Prisma } from "@/generated/prisma/client";
import { formatDateTime } from "./format";
import { isSubmissionWindowClosed } from "./deadline";
import { withWritableTerm } from "./term-write";

type Tx = Prisma.TransactionClient;
export const componentLabels: Record<ComponentKind, string> = {
  TERM_ACTIVITY: "Term Activity", LEARNING_MATERIAL: "Learning Material",
  ANALYSIS_APPLICATION: "Analysis & Application", GENERALIZATION: "Generalization",
  EVALUATION: "Evaluation", ASSIGNMENT: "Assignment"
};
export const kinds = Object.keys(componentLabels) as ComponentKind[];
export const positions = Array.from({ length: 18 }, (_, i) => i + 1);

export function compatible(kind: ComponentKind, type: AssessmentType | "LESSON") {
  switch (kind) {
    case "LEARNING_MATERIAL": return type === "LESSON";
    case "TERM_ACTIVITY": return type === "ACTIVITY";
    case "EVALUATION": return type === "QUIZ";
    case "ASSIGNMENT": return type === "ASSIGNMENT";
    case "GENERALIZATION":
    case "ANALYSIS_APPLICATION": return type === "LESSON" || type === "ACTIVITY";
  }
}

export class CurriculumError extends Error {}

/** Freeze the shared curriculum (and exam schedule) as soon as any student starts.
 * The marker survives a removed draft; legacy starts are inferred from rows. */
export async function assertNotStarted(tx: Tx, termId: string) {
  const term = await tx.subjectTerm.findUnique({ where: { id: termId }, select: { examStartedAt: true } });
  if (term?.examStartedAt) throw new CurriculumError("A student has started this exam. Its curriculum and schedule are locked.");
  const started = await tx.submission.findFirst({
    where: { assessment: { subjectTermId: termId, scope: "TERM" } }, select: { id: true }
  });
  if (started) throw new CurriculumError("A student has started this exam. Its curriculum and schedule are locked.");
}

export async function invalidateReadiness(tx: Tx, termId: string) {
  await tx.subjectTerm.update({ where: { id: termId }, data: {
    curriculumReadyAt: null, curriculumRevision: { increment: 1 }
  } });
}

export async function curriculumProgress(tx: Tx, termId: string, enrollment?: { id: string; studentId: string }) {
  const term = await tx.subjectTerm.findUniqueOrThrow({ where: { id: termId } });
  const modules = await tx.module.findMany({
    where: { subjectId: term.subjectId, term: term.term }, orderBy: { position: "asc" },
    select: { id: true, title: true, position: true, components: { select: {
      kind: true, published: true, required: true, lessonId: true, assessmentId: true,
      lesson: { select: { id: true, title: true } },
      assessment: { select: { id: true, title: true } }
    } } }
  });
  const required = modules.flatMap(m => m.components.filter(c => c.published && c.required));
  const configured = modules.length === 18 && modules.every((m, i) =>
    m.position === i + 1 && m.components.length === kinds.length && m.components.some(c => c.published && c.required));
  const done = new Set<string>();
  if (enrollment && required.length) {
    const lessons = required.flatMap(c => c.lessonId ? [c.lessonId] : []);
    const assessments = required.flatMap(c => c.assessmentId ? [c.assessmentId] : []);
    const reads = await tx.lessonProgress.findMany({ where: { enrollmentId: enrollment.id, lessonId: { in: lessons } }, select: { lessonId: true } });
    const submissions = await tx.submission.findMany({ where: {
        assessmentId: { in: assessments }, studentId: enrollment.studentId, status: { in: ["SUBMITTED", "GRADED"] }
      }, select: { assessmentId: true } });
    for (const row of reads) done.add(`lesson:${row.lessonId}`);
    for (const row of submissions) done.add(`assessment:${row.assessmentId}`);
  }
  return { configured, completed: done.size, required: required.length,
    opensAt: term.examOpensAt, curriculumReadyAt: term.curriculumReadyAt,
    modules: modules.map(m => ({
      id: m.id, title: m.title, position: m.position,
      components: m.components.filter(c => c.published && c.required).map(c => ({
        kind: c.kind, complete: done.has(c.lessonId ? `lesson:${c.lessonId}` : `assessment:${c.assessmentId}`),
        lessonId: c.lessonId, assessmentId: c.assessmentId,
        lessonTitle: c.lesson?.title ?? null, assessmentTitle: c.assessment?.title ?? null
      }))
    })) };
}

type Exam = { subjectTermId: string; scope: string; dueAt: Date | null; acceptUntil: Date | null };

/** Called under the term, subject, actor and approved enrollment locks. */
export async function examEligibility(tx: Tx, exam: Exam, enrollment: { id: string; studentId: string },
  confirmed: boolean, now: Date) {
  const result = await curriculumAndExamEligibility(tx, exam, enrollment, confirmed, now);
  return result?.eligibility ?? null;
}

/** Return the precise progress used by the gate for read-only performance views.
 * The gate always calculates fresh progress with the supplied transaction. */
export async function curriculumAndExamEligibility(tx: Tx, exam: Exam, enrollment: { id: string; studentId: string },
  confirmed: boolean, now: Date) {
  if (exam.scope !== "TERM") return null;
  const term = await tx.subjectTerm.findUniqueOrThrow({
    where: { id: exam.subjectTermId }, include: { subject: { select: { juniorHighWorkflow: true } } }
  });
  if (!term.subject.juniorHighWorkflow) return null;
  const opensAt = term.examOpensAt;
  const progress = await curriculumProgress(tx, term.id, enrollment);
  const { configured, completed, required } = progress;
  let reason: string | null = null;
  let statusLabel = "Ready to start";
  if (confirmed) { reason = "Your confirmed attempt has been used."; statusLabel = "Exam turned in"; }
  else if (term.finalizedAt) { reason = "This term has been finalized."; statusLabel = "Term finalized"; }
  else if (isSubmissionWindowClosed(exam, now)) { reason = "The exam submission window has closed."; statusLabel = "Exam window closed"; }
  else if (opensAt && now < opensAt) { reason = `The exam opens ${formatDateTime(opensAt)}.`; statusLabel = "Exam not open yet"; }
  else if (!term.curriculumReadyAt) { reason = "The teacher has not confirmed the exam curriculum."; statusLabel = "Exam not confirmed"; }
  else if (!configured) { reason = "The exam curriculum is incomplete."; statusLabel = "Exam not set up"; }
  else if (completed !== required) { reason = `Complete the required components (${completed}/${required} completed).`; statusLabel = "Not ready yet"; }
  const incompleteModules = progress.modules.map(m => ({
    id: m.id, title: m.title, position: m.position,
    completed: m.components.filter(c => c.complete).length,
    total: m.components.length,
    components: m.components.filter(c => !c.complete)
  })).filter(m => m.components.length > 0);
  return { progress, eligibility: { reason, opensAt, statusLabel, configured, completed, required, incompleteModules } };
}

export type CurriculumChange =
  | { action: "designate" | "confirm" | "withdraw" }
  | { action: "schedule"; opensAt: Date | null }
  | { action: "map"; moduleId: string; kind: ComponentKind; target: string; required: boolean; published: boolean };

export async function changeCurriculum(termId: string, managerId: string, revision: number, change: CurriculumChange, impersonated = false) {
  return withWritableTerm(termId, managerId, async tx => {
    const term = await tx.subjectTerm.findUniqueOrThrow({ where: { id: termId }, include: { subject: true } });
    if (change.action === "designate") {
      if (term.subject.juniorHighWorkflow) return;
      // Upgrade the subject lock before checking other active terms.
      await tx.subject.update({ where: { id: term.subjectId }, data: { juniorHighWorkflow: true } });
      const started = await tx.submission.findFirst({ where: { assessment: {
        scope: "TERM", subjectTerm: { subjectId: term.subjectId, finalizedAt: null }
      } }, select: { id: true } });
      if (started) throw new CurriculumError("An active term already has exam work. Designation would change its eligibility.");
      return;
    }
    if (!term.subject.juniorHighWorkflow) throw new CurriculumError("Designate this subject for the Junior High workflow first.");
    if (term.curriculumRevision !== revision) throw new CurriculumError("The curriculum changed. Refresh before continuing.");
    await assertNotStarted(tx, termId);
    if (change.action === "confirm") {
      if (!(await curriculumProgress(tx, termId)).configured) {
        throw new CurriculumError("Map all six slots in modules 1–18, with at least one published required slot per module.");
      }
      if (!await tx.assessment.count({ where: { subjectTermId: termId, scope: "TERM" } })) {
        throw new CurriculumError("Create the term exam first.");
      }
      await tx.subjectTerm.update({ where: { id: termId }, data: {
        curriculumReadyAt: new Date(), curriculumRevision: { increment: 1 }
      } });
      return;
    }
    if (change.action === "map") {
      const { moduleId, kind, target, published, required } = change;
      const parent = await tx.module.findUnique({ where: { id: moduleId, subjectId: term.subjectId, term: term.term } });
      if (!parent || !positions.includes(parent.position) || !kinds.includes(kind)) throw new CurriculumError("Invalid module or slot.");
      const key = { moduleId, kind };
      if (!target) {
        await tx.curriculumSlot.deleteMany({ where: key });
      } else {
        const lesson = target.startsWith("lesson:") && await tx.lesson.findUnique({
          where: { id: target.slice(7), moduleId }
        });
        const assessment = target.startsWith("assessment:") && await tx.assessment.findUnique({
          where: { id: target.slice(11), moduleId, subjectTermId: termId }
        });
        if ((!lesson && !assessment) || !compatible(kind, assessment ? assessment.type : "LESSON")) {
          throw new CurriculumError("Choose compatible content from this module.");
        }
        const data = { published, required, lessonId: lesson ? lesson.id : null,
          assessmentId: assessment ? assessment.id : null, assessmentType: assessment ? assessment.type : null };
        await tx.curriculumSlot.upsert({ where: { moduleId_kind: key }, create: { ...key, ...data }, update: data });
      }
    } else if (change.action === "schedule") {
      const exam = await tx.assessment.findFirst({ where: { subjectTermId: termId, scope: "TERM" } });
      if (change.opensAt && (!Number.isFinite(change.opensAt.getTime()) || (exam?.dueAt && change.opensAt > exam.dueAt))) {
        throw new CurriculumError("Enter an opening time no later than the due date.");
      }
      await tx.subjectTerm.update({ where: { id: termId }, data: { examOpensAt: change.opensAt } });
    }
    await invalidateReadiness(tx, termId);
  }, impersonated);
}
