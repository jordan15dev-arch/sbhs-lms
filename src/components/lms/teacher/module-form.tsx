"use client";

import { useActionState } from "react";

import { canonInputClass, canonPrimaryButtonClass } from "@/components/sign/sign-classes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ActionResult, FormAction } from "@/lib/lms/action-result";

export function ModuleForm({
  action,
  subjectId,
  term,
  moduleId,
  defaultTitle = "",
  submitLabel = "Save"
}: {
  action: FormAction;
  subjectId?: string;
  term?: string;
  moduleId?: string;
  defaultTitle?: string;
  submitLabel?: string;
}) {
  const [state, formAction, pending] = useActionState(action, {
    ok: true
  } satisfies ActionResult);

  return (
    <form action={formAction} className="flex flex-col gap-2">
      {subjectId ? <input type="hidden" name="subjectId" value={subjectId} /> : null}
      {term ? <input type="hidden" name="term" value={term} /> : null}
      {moduleId ? <input type="hidden" name="moduleId" value={moduleId} /> : null}

      <Label className="text-sm font-bold" htmlFor={`module-title-${moduleId ?? "new"}`}>Title</Label>
      <Input
        id={`module-title-${moduleId ?? "new"}`}
        name="title"
        className={canonInputClass}
        defaultValue={defaultTitle}
        required
      />

      {state.ok === false ? (
        <p className="text-xs font-bold text-destructive">{state.error}</p>
      ) : null}

      <Button type="submit" disabled={pending} className={canonPrimaryButtonClass}>
        {pending ? "Saving…" : submitLabel}
      </Button>
    </form>
  );
}
