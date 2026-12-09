"use client";

import { useActionState, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ActionResult, FormAction } from "@/lib/lms/action-result";
import type { Weights } from "@/lib/lms/grades";

const FIELDS: { key: keyof Weights; name: string; label: string }[] = [
  { key: "activities", name: "activitiesWeight", label: "Activities" },
  { key: "quizzes", name: "quizzesWeight", label: "Quizzes" },
  { key: "assignments", name: "assignmentsWeight", label: "Assignments" },
  { key: "exam", name: "examWeight", label: "Exam" }
];

export function WeightsForm({
  action,
  subjectTermId,
  weights,
  disabled = false
}: {
  action: FormAction;
  subjectTermId: string;
  weights: Weights;
  disabled?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, {
    ok: true
  } satisfies ActionResult);

  const [values, setValues] = useState<Weights>(weights);
  const sum =
    values.activities + values.quizzes + values.assignments + values.exam;

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="subjectTermId" value={subjectTermId} />

      <div className="grid gap-3 sm:grid-cols-2">
        {FIELDS.map((field) => (
          <div key={field.key} className="flex flex-col gap-1.5">
            <Label htmlFor={`weight-${field.name}`}>{field.label}</Label>
            <Input
              id={`weight-${field.name}`}
              name={field.name}
              type="number"
              min={0}
              step={1}
              value={values[field.key]}
              disabled={disabled}
              onChange={(event) =>
                setValues((current) => ({
                  ...current,
                  [field.key]: Math.max(0, Number(event.target.value) || 0)
                }))
              }
            />
          </div>
        ))}
      </div>

      <p
        className={
          sum === 100
            ? "text-muted-foreground text-xs"
            : "text-destructive text-xs"
        }
      >
        Total: {sum}% {sum === 100 ? "" : "(must equal 100)"}
      </p>

      {state.ok === false ? (
        <p className="text-destructive text-xs">{state.error}</p>
      ) : null}

      <Button type="submit" disabled={disabled || pending}>
        {pending ? "Saving…" : "Save weights"}
      </Button>
    </form>
  );
}
