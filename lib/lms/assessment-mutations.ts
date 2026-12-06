import { revalidatePath } from "next/cache";

import { OK, failure, type ActionResult } from "./action-result";
import {
  accessErrorMessage,
  requireSubjectManager
} from "./access";
import { withWritableTerm } from "./term-write";
import { isTermValue } from "./terms";
import { prisma } from "@/lib/prisma";
import type {
  AssessmentScope,
  AssessmentType
} from "@/src/generated/prisma/client";

const SCOPES: AssessmentScope[] = ["LESSON", "MODULE", "TERM"];
const TYPES: AssessmentType[] = ["ACTIVITY", "QUIZ", "ASSIGNMENT", "EXAM"];

/** Re-render the whole dashboard tree; a superset of the per-action paths. */
export function revalidateDashboard(): void {
  revalidatePath("/dashboard", "layout");
}

function parseMaxScore(raw: string | null): number | null {
  if (!raw || !/^\d+(\.\d{1,2})?$/.test(raw.trim())) {
    return null;
  }

  const value = Number(raw.trim());

  if (!Number.isFinite(value) || value <= 0 || value > 9999.99) {
    return null;
  }

  return value;
}

function parseDueAt(raw: string | null): Date | null {
  const trimmed = raw?.trim();

  if (!trimmed) {
    return null;
  }

  const date = new Date(trimmed);
  return Number.isNaN(date.getTime()) ? null : date;
}

export type AssessmentFormData = {
  scope: AssessmentScope;
  moduleId: string | null;
  lessonId: string | null;
  type: AssessmentType;
  title: string;
  instructions: string | null;
  dueAt: Date | null;
  maxScore: number;
};

/** Read + validate shared create/update fields. Returns an error string. */
function readAssessmentFields(
  formData: FormData
): { ok: true; fields: AssessmentFormData } | { ok: false; error: string } {
  const scopeRaw = formData.get("scope");
  const typeRaw = formData.get("type");
  const titleRaw = formData.get("title");
  const dueRaw = formData.get("dueAt");
  const maxRaw = formData.get("maxScore");

  const scope =
    typeof scopeRaw === "string" && (SCOPES as string[]).includes(scopeRaw)
      ? (scopeRaw as AssessmentScope)
      : null;
  const type =
    typeof typeRaw === "string" && (TYPES as string[]).includes(typeRaw)
      ? (typeRaw as AssessmentType)
      : null;

  if (!scope) {
    return { ok: false, error: "Choose a valid assessment scope." };
  }

  if (!type) {
    return { ok: false, error: "Choose a valid assessment type." };
  }

  if (scope === "TERM" && type !== "EXAM") {
    return { ok: false, error: "A term assessment must be an exam." };
  }

  if (
    (scope === "LESSON" || scope === "MODULE") &&
    type === "EXAM"
  ) {
    return {
      ok: false,
      error: "Exams are only allowed as term assessments."
    };
  }

  const title =
    typeof titleRaw === "string" ? titleRaw.trim() : "";

  if (!title) {
    return { ok: false, error: "Add a title." };
  }

  const maxScore = parseMaxScore(typeof maxRaw === "string" ? maxRaw : null);

  if (maxScore === null) {
    return {
      ok: false,
      error: "Max score must be a positive number with at most 2 decimals."
    };
  }

  const dueAt = parseDueAt(typeof dueRaw === "string" ? dueRaw : null);

  if (dueRaw && dueAt === null) {
    return { ok: false, error: "Enter a valid due date." };
  }

  const moduleIdRaw = formData.get("moduleId");
  const lessonIdRaw = formData.get("lessonId");
  const instructionsRaw = formData.get("instructions");

  return {
    ok: true,
    fields: {
      scope,
      moduleId:
        typeof moduleIdRaw === "string" && moduleIdRaw
          ? moduleIdRaw
          : null,
      lessonId:
        typeof lessonIdRaw === "string" && lessonIdRaw
          ? lessonIdRaw
          : null,
      type,
      title,
      instructions:
        typeof instructionsRaw === "string" ? instructionsRaw : null,
      dueAt,
      maxScore
    }
  };
}

export async function createAssessmentAction(
  _prevState: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const subjectTermId = formData.get("subjectTermId");
  const termRaw = formData.get("term");

  if (typeof subjectTermId !== "string" || !subjectTermId) {
    return failure("Missing subject term.");
  }

  if (
    typeof termRaw !== "string" ||
    !isTermValue(termRaw)
  ) {
    return failure("Missing or invalid term.");
  }

  const parsed = readAssessmentFields(formData);
  if (!parsed.ok) {
    return failure(parsed.error);
  }
  const fields = parsed.fields;

  const subjectTerm = await prisma.subjectTerm.findUnique({
    where: { id: subjectTermId }
  });

  if (!subjectTerm) {
    return failure("That subject term could not be found.");
  }

  const access = await requireSubjectManager(subjectTerm.subjectId);
  if (!access.ok) {
    return failure(accessErrorMessage(access.reason));
  }

  // Ownership of the parent module/lesson, checked before the transaction.
  if (fields.scope !== "TERM") {
    const parentModule = fields.moduleId
      ? await prisma.module.findUnique({ where: { id: fields.moduleId } })
      : null;

    if (
      !parentModule ||
      parentModule.subjectId !== subjectTerm.subjectId ||
      parentModule.term !== subjectTerm.term
    ) {
      return failure("That module does not belong to this subject term.");
    }

    if (fields.scope === "LESSON") {
      if (!fields.lessonId) {
        return failure("Choose a lesson.");
      }

      const lesson = await prisma.lesson.findUnique({
        where: { id: fields.lessonId }
      });

      if (!lesson || lesson.moduleId !== parentModule.id) {
        return failure("That lesson does not belong to this module.");
      }
    }
  } else if (fields.moduleId || fields.lessonId) {
    return failure("A term exam cannot be attached to a module or lesson.");
  }

  try {
    await withWritableTerm(subjectTermId, async (tx) => {
      if (fields.scope === "TERM") {
        const existing = await tx.assessment.findFirst({
          where: { subjectTermId, scope: "TERM" }
        });

        if (existing) {
          throw new Error("This subject term already has an exam.");
        }
      }

      const last = await tx.assessment.findFirst({
        where: {
          subjectTermId,
          scope: fields.scope,
          ...(fields.moduleId ? { moduleId: fields.moduleId } : {}),
          ...(fields.lessonId ? { lessonId: fields.lessonId } : {})
        },
        orderBy: { position: "desc" },
        select: { position: true }
      });

      await tx.assessment.create({
        data: {
          subjectTermId,
          moduleId: fields.scope === "TERM" ? null : fields.moduleId,
          lessonId: fields.scope === "LESSON" ? fields.lessonId : null,
          scope: fields.scope,
          type: fields.type,
          title: fields.title,
          instructions: fields.instructions,
          dueAt: fields.dueAt,
          maxScore: fields.maxScore,
          position: (last?.position ?? 0) + 1
        }
      });
    });
  } catch (error) {
    return failure(
      error instanceof Error ? error.message : "Could not create the assessment."
    );
  }

  revalidateDashboard();
  return OK;
}

export async function updateAssessmentAction(
  _prevState: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const assessmentId = formData.get("assessmentId");

  if (typeof assessmentId !== "string" || !assessmentId) {
    return failure("Missing assessment.");
  }

  const parsed = readAssessmentFields(formData);
  if (!parsed.ok) {
    return failure(parsed.error);
  }
  const fields = parsed.fields;

  const assessment = await prisma.assessment.findUnique({
    where: { id: assessmentId },
    select: { id: true, subjectTermId: true }
  });

  if (!assessment) {
    return failure("That assessment could not be found.");
  }

  const subjectTerm = await prisma.subjectTerm.findUnique({
    where: { id: assessment.subjectTermId }
  });

  if (!subjectTerm) {
    return failure("That subject term could not be found.");
  }

  const access = await requireSubjectManager(subjectTerm.subjectId);
  if (!access.ok) {
    return failure(accessErrorMessage(access.reason));
  }

  try {
    await withWritableTerm(assessment.subjectTermId, async (tx) => {
      const current = await tx.assessment.findUnique({
        where: { id: assessmentId },
        select: { type: true, maxScore: true, scope: true, moduleId: true, lessonId: true }
      });

      if (!current) {
        throw new Error("That assessment could not be found.");
      }

      if (current.scope === "TERM" && fields.type !== "EXAM") {
        throw new Error("A term assessment must be an exam.");
      }

      if (current.scope !== "TERM" && fields.type === "EXAM") {
        throw new Error("Exams are only allowed as term assessments.");
      }

      const submissionCount = await tx.submission.count({
        where: { assessmentId }
      });

      const typeChanged = current.type !== fields.type;
      const maxScoreChanged = Number(current.maxScore) !== fields.maxScore;

      if (submissionCount > 0 && (typeChanged || maxScoreChanged)) {
        throw new Error(
          "Type and max score are locked because submissions already exist."
        );
      }

      await tx.assessment.update({
        where: { id: assessmentId },
        data: {
          title: fields.title,
          instructions: fields.instructions,
          dueAt: fields.dueAt,
          ...(submissionCount === 0
            ? { type: fields.type, maxScore: fields.maxScore }
            : {})
        }
      });
    });
  } catch (error) {
    return failure(
      error instanceof Error ? error.message : "Could not update the assessment."
    );
  }

  revalidateDashboard();
  return OK;
}
