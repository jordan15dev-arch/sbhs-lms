"use client";

import { useActionState, useEffect, useRef, useState } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger
} from "@/components/ui/alert-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { FormAction } from "@/lib/lms/action-result";

const signPrimaryButtonClass =
  "min-h-11 bg-[var(--sign-panel)] px-4 text-sm font-bold text-[var(--sign-paper)] hover:bg-[var(--sign-panel)]/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sign-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sign-card)]";
// Cancel uses the default variant for the same reason: the outline variant's
// dark: input tokens outrank the sign tokens; the sign class supplies chrome.
const signOutlineButtonClass =
  "min-h-11 border-2 border-[var(--sign-line)] bg-[var(--sign-card)] px-4 text-sm font-bold text-[var(--sign-fg)] hover:bg-[var(--sign-ground)] hover:text-[var(--sign-fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sign-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sign-card)]";
// The dialog portals to the body, outside the shell root's variables, so the
// popup re-declares the sign tokens (same pattern as the account menu).
const signTokenClass =
  "[--sign-yellow:#FFCC00] [--sign-black:#0B0B0B] [--sign-paper:#FFFFFF] [--sign-fg:#141414] [--sign-ground:#EDEDE8] [--sign-card:#FFFFFF] [--sign-muted:#5F5F58] [--sign-focus:#0B0B0B] [--sign-panel:#0B0B0B] [--sign-line:#0B0B0B] dark:[--sign-fg:#F5F2E8] dark:[--sign-ground:#121212] dark:[--sign-card:#1E1E1E] dark:[--sign-muted:#A8A29E] dark:[--sign-focus:#FFCC00] dark:[--sign-panel:#2B2B27] dark:[--sign-line:#7A7668]";

/**
 * Opening an exam creates the durable attempt marker, so it takes an explicit
 * confirmation first. Student-only counterpart to the shared WorkflowForm,
 * which teacher curriculum actions also use.
 */
export function StartExamForm({
  action,
  assessmentId
}: {
  action: FormAction;
  assessmentId: string;
}) {
  const [result, submitAction, pending] = useActionState(action, {
    ok: true
  });
  const [open, setOpen] = useState(false);
  const wasPending = useRef(false);

  // Close once the attempt settles either way, so errors are never trapped
  // behind the dialog; success re-renders the page into the answer form.
  useEffect(() => {
    if (wasPending.current && !pending) {
      setOpen(false);
    }
    wasPending.current = pending;
  }, [pending]);

  return (
    <div className="flex flex-col gap-2">
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogTrigger
          className={signPrimaryButtonClass}
          render={
            <Button
              type="button"
              className={signPrimaryButtonClass}
              disabled={pending}
            />
          }
        >
          {pending ? "Opening…" : "Start exam"}
        </AlertDialogTrigger>
        <AlertDialogContent
          className={`border-2 border-[var(--sign-line)] bg-[var(--sign-card)] text-[var(--sign-fg)] shadow-none ring-0 ${signTokenClass}`}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Start this exam?</AlertDialogTitle>
            <AlertDialogDescription>
              You&rsquo;re eligible to open this exam. Opening creates your
              exam draft; turning in your work is what uses the attempt.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
            <li>Starting locks this term&rsquo;s curriculum and exam schedule.</li>
            <li>After opening, you can save drafts, but turning in is final.</li>
          </ul>
          <AlertDialogFooter>
            <AlertDialogCancel
              variant="default"
              className={signOutlineButtonClass}
              disabled={pending}
            >
              Go back
            </AlertDialogCancel>
            <form action={submitAction}>
              <input
                type="hidden"
                name="assessmentId"
                value={assessmentId}
              />
              <AlertDialogAction
                type="submit"
                className={signPrimaryButtonClass}
                disabled={pending}
              >
                {pending ? "Opening…" : "Start exam"}
              </AlertDialogAction>
            </form>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {!result.ok ? (
        <Alert variant="destructive">
          <AlertDescription>{result.error}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}
