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
          render={<Button type="button" disabled={pending} />}
        >
          {pending ? "Opening…" : "Start exam"}
        </AlertDialogTrigger>
        <AlertDialogContent>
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
            <AlertDialogCancel disabled={pending}>Go back</AlertDialogCancel>
            <form action={submitAction}>
              <input
                type="hidden"
                name="assessmentId"
                value={assessmentId}
              />
              <AlertDialogAction type="submit" disabled={pending}>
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
