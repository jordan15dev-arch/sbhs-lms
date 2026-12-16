"use client";

import { useActionState, useState } from "react";

import { signPrimaryButtonClass } from "@/components/sign/sign-classes";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import type { ActionResult, FormAction } from "@/lib/lms/action-result";

export function FinalizeForm({
  action,
  subjectTermId,
  pendingGrading,
  missingCategories,
  futureDueCount,
  finalized
}: {
  action: FormAction;
  subjectTermId: string;
  pendingGrading: number;
  missingCategories: string[];
  futureDueCount: number;
  finalized: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, {
    ok: true
  } satisfies ActionResult);
  const [confirm, setConfirm] = useState(false);

  if (finalized) {
    return (
      <p className="text-sm text-[var(--sign-muted)]">
        This term is finalized and read-only.
      </p>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="subjectTermId" value={subjectTermId} />

      {pendingGrading > 0 ? (
        <Alert variant="destructive">
          <AlertTitle>Grading incomplete</AlertTitle>
          <AlertDescription>
            {pendingGrading} submission{pendingGrading === 1 ? " is" : "s are"}{" "}
            still awaiting a grade. Grade them before finalizing.
          </AlertDescription>
        </Alert>
      ) : null}

      {missingCategories.length > 0 ? (
        <Alert variant="destructive">
          <AlertTitle>Missing assessments</AlertTitle>
          <AlertDescription>
            {missingCategories.join(", ")} {missingCategories.length === 1 ? "has" : "have"} a
            nonzero weight but no assessments. Add one or set the weight to 0.
          </AlertDescription>
        </Alert>
      ) : null}

      {futureDueCount > 0 ? (
        <div className="flex items-center gap-2">
          <Checkbox
            id="confirmFuture"
            checked={confirm}
            onCheckedChange={(value) => setConfirm(Boolean(value))}
          />
          <input
            type="hidden"
            name="confirmFuture"
            value={confirm ? "on" : ""}
          />
          <Label htmlFor="confirmFuture" className="text-xs">
            {futureDueCount} assessment{futureDueCount === 1 ? " is" : "s are"}{" "}
            still due in the future. Finalize anyway.
          </Label>
        </div>
      ) : null}

      {state.ok === false ? (
        <p className="text-xs font-bold text-destructive">{state.error}</p>
      ) : null}

      <Button
        type="submit"
        className={signPrimaryButtonClass}
        disabled={
          pending || pendingGrading > 0 || missingCategories.length > 0
        }
      >
        {pending ? "Finalizing…" : "Finalize term"}
      </Button>
    </form>
  );
}
