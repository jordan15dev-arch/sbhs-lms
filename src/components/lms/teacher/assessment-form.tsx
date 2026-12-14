"use client";

import { useActionState } from "react";

import { DateTimeInput } from "@/components/lms/date-time-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ActionResult, FormAction } from "@/lib/lms/action-result";
import type {
  AssessmentScope,
  AssessmentType
} from "@/generated/prisma/client";

const SCOPE_TYPE_OPTIONS: AssessmentType[] = [
  "ACTIVITY",
  "QUIZ",
  "ASSIGNMENT"
];

const TYPE_LABELS: Record<AssessmentType, string> = {
  ACTIVITY: "Activity",
  QUIZ: "Quiz",
  ASSIGNMENT: "Assignment",
  EXAM: "Exam"
};

export function AssessmentForm({
  action,
  subjectTermId,
  term,
  scope,
  moduleId,
  lessonId,
  assessmentId,
  defaults,
  locked = false,
  updatedAt,
  submitLabel = "Save"
}: {
  action: FormAction;
  subjectTermId: string;
  term: string;
  scope: AssessmentScope;
  moduleId?: string;
  lessonId?: string;
  assessmentId?: string;
  defaults?: {
    title?: string;
    instructions?: string | null;
    dueAt?: Date | null;
    acceptUntil?: Date | null;
    maxScore?: number;
    type?: AssessmentType;
  };
  locked?: boolean;
  /** When set, an update is refused if the row changed since this form was rendered. */
  updatedAt?: Date | null;
  submitLabel?: string;
}) {
  const [state, formAction, pending] = useActionState(action, {
    ok: true
  } satisfies ActionResult);

  const isTerm = scope === "TERM";
  const type = isTerm ? "EXAM" : (defaults?.type ?? "ACTIVITY");

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="subjectTermId" value={subjectTermId} />
      <input type="hidden" name="term" value={term} />
      <input type="hidden" name="scope" value={scope} />
      {moduleId ? <input type="hidden" name="moduleId" value={moduleId} /> : null}
      {lessonId ? <input type="hidden" name="lessonId" value={lessonId} /> : null}
      {assessmentId ? (
        <input type="hidden" name="assessmentId" value={assessmentId} />
      ) : null}
      {updatedAt ? (
        <input
          type="hidden"
          name="expectedUpdatedAt"
          value={String(updatedAt.getTime())}
        />
      ) : null}

      <div className="grid gap-2 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`assessment-title-${assessmentId ?? "new"}`}>
            Title
          </Label>
          <Input
            id={`assessment-title-${assessmentId ?? "new"}`}
            name="title"
            defaultValue={defaults?.title ?? ""}
            required
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`assessment-type-${assessmentId ?? "new"}`}>
            Type
          </Label>
          {isTerm ? (
            <Input id={`assessment-type-${assessmentId ?? "new"}`} value="Exam" readOnly disabled />
          ) : (
            <select
              id={`assessment-type-${assessmentId ?? "new"}`}
              name="type"
              defaultValue={type}
              disabled={locked}
              className="h-8 w-full min-w-0 rounded-none border border-input bg-transparent px-2.5 py-1 text-xs outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {SCOPE_TYPE_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {TYPE_LABELS[option]}
                </option>
              ))}
            </select>
          )}
          {isTerm ? <input type="hidden" name="type" value="EXAM" /> : null}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`assessment-instructions-${assessmentId ?? "new"}`}>
          Instructions (Markdown, optional)
        </Label>
        <Textarea
          id={`assessment-instructions-${assessmentId ?? "new"}`}
          name="instructions"
          defaultValue={defaults?.instructions ?? ""}
          rows={4}
        />
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`assessment-due-${assessmentId ?? "new"}`}>
            Due date (Philippine Standard Time, optional)
          </Label>
          <DateTimeInput
            id={`assessment-due-${assessmentId ?? "new"}`}
            name="dueAt"
            value={defaults?.dueAt ?? null}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`assessment-max-${assessmentId ?? "new"}`}>
            Max score
          </Label>
          <Input
            id={`assessment-max-${assessmentId ?? "new"}`}
            name="maxScore"
            type="number"
            min={0.01}
            step={0.01}
            defaultValue={defaults?.maxScore ?? 100}
            disabled={locked}
            required
          />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`assessment-accept-${assessmentId ?? "new"}`}>
          Accept until (Philippine Standard Time, optional hard cutoff)
        </Label>
        <DateTimeInput
          id={`assessment-accept-${assessmentId ?? "new"}`}
          name="acceptUntil"
          value={defaults?.acceptUntil ?? null}
        />
        <p className="text-muted-foreground text-xs">
          Leave blank to keep accepting late work until the term is finalized.
          Set it equal to the due date for a strict deadline, or later for a
          grace period.
        </p>
      </div>

      {locked ? (
        <p className="text-muted-foreground text-xs">
          Type and max score are locked because submissions already exist.
        </p>
      ) : null}

      {state.ok === false ? (
        <p className="text-destructive text-xs">{state.error}</p>
      ) : null}

      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : submitLabel}
      </Button>
    </form>
  );
}
