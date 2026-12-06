"use client";

import { useActionState, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ActionResult, FormAction } from "@/lib/lms/action-result";

/**
 * Save draft / submit share one visible answer box; each button posts its own
 * form so the two server actions keep separate error state.
 */
export function SubmissionForm({
  assessmentId,
  saveDraftAction,
  submitFormAction,
  initialContent,
  initialLink,
  allowDraft
}: {
  assessmentId: string;
  saveDraftAction: FormAction;
  submitFormAction: FormAction;
  initialContent: string;
  initialLink: string;
  allowDraft: boolean;
}) {
  const [draftState, draftAction, draftPending] = useActionState(
    saveDraftAction,
    { ok: true } satisfies ActionResult
  );
  const [submitState, submitAction, submitPending] = useActionState(
    submitFormAction,
    { ok: true } satisfies ActionResult
  );

  const [content, setContent] = useState(initialContent);
  const [link, setLink] = useState(initialLink);

  const state = submitState.ok === false ? submitState : draftState;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`content-${assessmentId}`}>Answer</Label>
        <Textarea
          id={`content-${assessmentId}`}
          value={content}
          onChange={(event) => setContent(event.target.value)}
          rows={8}
          placeholder="Type your answer here…"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`link-${assessmentId}`}>Link (optional)</Label>
        <Input
          id={`link-${assessmentId}`}
          type="url"
          value={link}
          onChange={(event) => setLink(event.target.value)}
          placeholder="https://…"
        />
      </div>

      {state.ok === false ? (
        <p className="text-destructive text-xs">{state.error}</p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {allowDraft ? (
          <form action={draftAction}>
            <input type="hidden" name="assessmentId" value={assessmentId} />
            <input type="hidden" name="content" value={content} />
            <input type="hidden" name="linkUrl" value={link} />
            <Button type="submit" variant="outline" disabled={draftPending}>
              {draftPending ? "Saving…" : "Save draft"}
            </Button>
          </form>
        ) : null}

        <form action={submitAction}>
          <input type="hidden" name="assessmentId" value={assessmentId} />
          <input type="hidden" name="content" value={content} />
          <input type="hidden" name="linkUrl" value={link} />
          <Button type="submit" disabled={submitPending}>
            {submitPending
              ? "Submitting…"
              : allowDraft
                ? "Submit"
                : "Update submission"}
          </Button>
        </form>
      </div>
    </div>
  );
}
