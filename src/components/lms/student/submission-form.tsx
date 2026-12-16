"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ActionResult, FormAction } from "@/lib/lms/action-result";

type FieldName = "content" | "link";

const signFieldClass =
  "border-2 border-[var(--sign-line)] bg-[var(--sign-card)] text-sm text-[var(--sign-fg)] focus-visible:border-[var(--sign-line)] focus-visible:ring-2 focus-visible:ring-[var(--sign-focus)]";
const signPrimaryButtonClass =
  "min-h-11 bg-[var(--sign-panel)] px-4 text-sm font-bold text-[var(--sign-paper)] hover:bg-[var(--sign-panel)]/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sign-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sign-card)]";
// No "outline" variant on these buttons: its dark: input tokens outrank the
// sign tokens in dark mode; the sign class supplies border and background.
const signOutlineButtonClass =
  "min-h-11 border-2 border-[var(--sign-line)] bg-[var(--sign-card)] px-4 text-sm font-bold text-[var(--sign-fg)] hover:bg-[var(--sign-ground)] hover:text-[var(--sign-fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sign-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sign-card)]";

/** Which fields a server error refers to, so alerts can be tied to them. */
function errorTargets(error: string): FieldName[] {
  const message = error.toLowerCase();
  const mentionsAnswer = message.includes("answer");
  const mentionsLink = message.includes("link");
  if (mentionsAnswer && mentionsLink) return ["content", "link"];
  if (mentionsLink) return ["link"];
  if (mentionsAnswer) return ["content"];
  return ["content", "link"];
}

function formatSavedTime(date: Date): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit"
  }).format(date);
}

/**
 * Save draft / submit share one visible answer box; each button posts its own
 * form so the two server actions keep separate error state. Submitting first
 * opens a review step: turning work in is final, so the student confirms the
 * exact answer/link before anything is sent.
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
  const [confirming, setConfirming] = useState(false);
  const [errorDismissed, setErrorDismissed] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const reviewRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  const prevErrorText = useRef<string | null>(null);

  const state = submitState.ok === false ? submitState : draftState;

  // Adjust notices from the previous action snapshot during render (React's
  // "adjust state when a value changes" pattern) instead of effects: a fresh
  // server error re-announces, a settled draft save timestamps its notice,
  // and any completed submit ends the review step, locking the form on ok.
  const [prevActionState, setPrevActionState] = useState(state);
  if (state !== prevActionState) {
    setPrevActionState(state);
    if (state.ok === false) {
      setErrorDismissed(false);
    }
  }

  const [prevDraft, setPrevDraft] = useState({
    pending: draftPending,
    state: draftState
  });
  if (prevDraft.pending !== draftPending || prevDraft.state !== draftState) {
    setPrevDraft({ pending: draftPending, state: draftState });
    if (prevDraft.pending && !draftPending && draftState.ok) {
      setDraftSavedAt(formatSavedTime(new Date()));
    }
  }

  const [prevSubmit, setPrevSubmit] = useState({
    pending: submitPending,
    state: submitState
  });
  if (
    prevSubmit.pending !== submitPending ||
    prevSubmit.state !== submitState
  ) {
    setPrevSubmit({ pending: submitPending, state: submitState });
    if (prevSubmit.pending && !submitPending) {
      setConfirming(false);
      if (submitState.ok) {
        setSubmitted(true);
      }
    }
  }

  useEffect(() => {
    if (confirming) {
      reviewRef.current?.focus();
    }
  }, [confirming]);

  const errorId = `submission-error-${assessmentId}`;
  const contentHintId = `content-hint-${assessmentId}`;
  const linkHintId = `link-hint-${assessmentId}`;
  const reviewTitleId = `submission-review-${assessmentId}`;
  const errorText =
    state.ok === false && !errorDismissed ? state.error : null;
  const stateField =
    errorText && state.ok === false ? state.field : undefined;
  const targets = useMemo(
    () =>
      errorText
        ? stateField
          ? [stateField]
          : errorTargets(errorText)
        : [],
    [errorText, stateField]
  );
  const contentInvalid = targets.includes("content");
  const linkInvalid = targets.includes("link");
  const showDraftSaved =
    !submitted &&
    !errorText &&
    draftSavedAt !== null &&
    draftState.ok;
  const isEmpty = content.trim().length === 0 && link.trim().length === 0;

  // Land focus on the outcome after async attempts settle: the success
  // status on submit, the first invalid field on a fresh server error.
  useEffect(() => {
    if (submitted) {
      statusRef.current?.focus();
    }
  }, [submitted]);

  useEffect(() => {
    if (errorText && errorText !== prevErrorText.current) {
      const fieldId = targets.includes("content")
        ? `content-${assessmentId}`
        : `link-${assessmentId}`;
      document.getElementById(fieldId)?.focus();
    }
    prevErrorText.current = errorText;
  }, [errorText, targets, assessmentId]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <Label
          htmlFor={`content-${assessmentId}`}
          className="text-sm font-bold text-[var(--sign-fg)]"
        >
          Answer
        </Label>
        <Textarea
          className={signFieldClass}
          id={`content-${assessmentId}`}
          value={content}
          disabled={submitted}
          aria-invalid={contentInvalid ? true : undefined}
          aria-describedby={[
            contentHintId,
            contentInvalid ? errorId : null
          ]
            .filter(Boolean)
            .join(" ")}
          onChange={(event) => {
            setContent(event.target.value);
            if (contentInvalid) {
              setErrorDismissed(true);
            }
            setDraftSavedAt(null);
          }}
          rows={8}
          placeholder="Type your answer here…"
        />
        <p id={contentHintId} className="text-xs text-[var(--sign-muted)]">
          Write your answer here. Save a draft to come back later.
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label
          htmlFor={`link-${assessmentId}`}
          className="text-sm font-bold text-[var(--sign-fg)]"
        >
          Link (optional)
        </Label>
        <Input
          className={`min-h-11 px-3 ${signFieldClass}`}
          id={`link-${assessmentId}`}
          type="url"
          value={link}
          disabled={submitted}
          aria-invalid={linkInvalid ? true : undefined}
          aria-describedby={[linkHintId, linkInvalid ? errorId : null]
            .filter(Boolean)
            .join(" ")}
          onChange={(event) => {
            setLink(event.target.value);
            if (linkInvalid) {
              setErrorDismissed(true);
            }
            setDraftSavedAt(null);
          }}
          placeholder="https://…"
        />
        <p id={linkHintId} className="text-xs text-[var(--sign-muted)]">
          Paste a link to your document or file, for example https://…
        </p>
      </div>

      {errorText ? (
        <Alert variant="destructive">
          <AlertDescription id={errorId}>{errorText}</AlertDescription>
        </Alert>
      ) : null}

      {submitted ? (
        <div
          ref={statusRef}
          tabIndex={-1}
          role="status"
          className="border-2 border-[var(--sign-line)] bg-[var(--sign-card)] px-3 py-2.5 text-sm outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sign-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sign-card)]"
        >
          Submitted — turning in is final. Your answers are saved as turned
          in.
        </div>
      ) : showDraftSaved ? (
        <div
          role="status"
          className="border-2 border-[var(--sign-line)] bg-[var(--sign-card)] px-3 py-2.5 text-sm"
        >
          Draft saved · {draftSavedAt}
        </div>
      ) : null}

      {!submitted ? (
        <>
          <div className="flex flex-wrap gap-2">
            {allowDraft ? (
              <form action={draftAction}>
                <input
                  type="hidden"
                  name="assessmentId"
                  value={assessmentId}
                />
                <input type="hidden" name="content" value={content} />
                <input type="hidden" name="linkUrl" value={link} />
                <Button
                  type="submit"
                  className={signOutlineButtonClass}
                  disabled={draftPending || submitPending}
                >
                  {draftPending ? "Saving…" : "Save draft"}
                </Button>
              </form>
            ) : null}

            {confirming ? null : (
              <Button
                type="button"
                className={signPrimaryButtonClass}
                disabled={submitPending || draftPending}
                onClick={() => setConfirming(true)}
              >
                {allowDraft ? "Submit" : "Update submission"}
              </Button>
            )}
          </div>

          {confirming ? (
            <div
              ref={reviewRef}
              tabIndex={-1}
              role="group"
              aria-labelledby={reviewTitleId}
              className="flex flex-col gap-3 border-2 border-[var(--sign-line)] bg-[var(--sign-ground)] p-3 outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sign-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sign-card)]"
            >
              <p id={reviewTitleId} className="text-sm font-bold">
                Review your submission
              </p>

              {content.trim().length > 0 ? (
                <div className="flex flex-col gap-1">
                  <span className="text-xs text-[var(--sign-muted)]">Answer</span>
                  <p className="max-h-40 overflow-y-auto whitespace-pre-wrap text-sm">
                    {content}
                  </p>
                </div>
              ) : (
                <p className="text-muted-foreground text-sm">
                  No written answer.
                </p>
              )}

              {link.trim().length > 0 ? (
                <p className="text-sm break-all">
                  <span className="text-xs text-[var(--sign-muted)]">Link: </span>
                  {link}
                </p>
              ) : null}

              {isEmpty ? (
                <p className="text-sm">
                  You haven&rsquo;t added an answer or a link yet.
                </p>
              ) : null}

              <p className="text-sm">
                Once you submit, you can&rsquo;t edit this work.
              </p>

              <div className="flex flex-wrap gap-2">
                <form action={submitAction}>
                  <input
                    type="hidden"
                    name="assessmentId"
                    value={assessmentId}
                  />
                  <input type="hidden" name="content" value={content} />
                  <input type="hidden" name="linkUrl" value={link} />
                  <Button
                    type="submit"
                    className={signPrimaryButtonClass}
                    disabled={submitPending || isEmpty}
                  >
                    {submitPending ? "Submitting…" : "Confirm submit"}
                  </Button>
                </form>
                <Button
                  type="button"
                  className={signOutlineButtonClass}
                  disabled={submitPending}
                  onClick={() => setConfirming(false)}
                >
                  Go back
                </Button>
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
