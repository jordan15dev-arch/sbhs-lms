"use client";

import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ActionResult, FormAction } from "@/lib/lms/action-result";

export function LessonForm({
  action,
  moduleId,
  lessonId,
  defaultTitle = "",
  defaultContent = "",
  submitLabel = "Save"
}: {
  action: FormAction;
  moduleId?: string;
  lessonId?: string;
  defaultTitle?: string;
  defaultContent?: string;
  submitLabel?: string;
}) {
  const [state, formAction, pending] = useActionState(action, {
    ok: true
  } satisfies ActionResult);

  return (
    <form action={formAction} className="flex flex-col gap-2">
      {moduleId ? <input type="hidden" name="moduleId" value={moduleId} /> : null}
      {lessonId ? <input type="hidden" name="lessonId" value={lessonId} /> : null}

      <Label htmlFor={`lesson-title-${lessonId ?? "new"}`}>Title</Label>
      <Input
        id={`lesson-title-${lessonId ?? "new"}`}
        name="title"
        defaultValue={defaultTitle}
        required
      />

      <Label htmlFor={`lesson-content-${lessonId ?? "new"}`}>
        Content (Markdown)
      </Label>
      <Textarea
        id={`lesson-content-${lessonId ?? "new"}`}
        name="content"
        defaultValue={defaultContent}
        rows={8}
      />

      {state.ok === false ? (
        <p className="text-destructive text-xs">{state.error}</p>
      ) : null}

      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : submitLabel}
      </Button>
    </form>
  );
}
