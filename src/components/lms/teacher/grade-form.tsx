"use client";

import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ActionResult, FormAction } from "@/lib/lms/action-result";

export function GradeForm({
  action,
  submissionId,
  score,
  feedback,
  maxScore
}: {
  action: FormAction;
  submissionId: string;
  score: number | null;
  feedback: string | null;
  maxScore: number;
}) {
  const [state, formAction, pending] = useActionState(action, {
    ok: true
  } satisfies ActionResult);

  return (
    <form action={formAction} className="flex flex-col gap-2">
      <input type="hidden" name="submissionId" value={submissionId} />

      <Label htmlFor={`score-${submissionId}`}>Score (0–{maxScore})</Label>
      <Input
        id={`score-${submissionId}`}
        name="score"
        type="number"
        min={0}
        max={maxScore}
        step={0.01}
        defaultValue={score ?? ""}
        required
      />

      <Label htmlFor={`feedback-${submissionId}`}>Feedback</Label>
      <Textarea
        id={`feedback-${submissionId}`}
        name="feedback"
        defaultValue={feedback ?? ""}
        rows={2}
      />

      {state.ok === false ? (
        <p className="text-destructive text-xs">{state.error}</p>
      ) : null}

      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save grade"}
      </Button>
    </form>
  );
}
