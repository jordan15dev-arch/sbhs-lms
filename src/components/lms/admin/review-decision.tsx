"use client";

import { useActionState, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { decideAccessState } from "@/app/(protected)/admin/actions";
import type { ActionResult } from "@/lib/lms/action-result";
import type { ReviewStatus } from "@/generated/prisma/client";

/**
 * One-by-one review controls (ADR 0001 §3/§7). Deciding a PENDING request is
 * a single click; reversing an already-decided request opens a dialog that
 * requires an internal reason (stored in the audit record, never shown to
 * the applicant). Failures (stale form, reassign-first, …) render inline.
 */
export function ReviewDecision({ kind, id, label, status }: {
  kind: "teacher" | "enrollment";
  id: string;
  label: string;
  status: ReviewStatus | null;
}) {
  const [result, submit, pending] = useActionState<ActionResult, FormData>(decideAccessState, { ok: true });
  const [reversalOpen, setReversalOpen] = useState(false);
  const opposite = status === "APPROVED" ? "REJECTED" : "APPROVED";
  const oppositeLabel = opposite === "APPROVED" ? "Approve" : "Reject";

  const [prevResult, setPrevResult] = useState(result);
  if (result !== prevResult) {
    setPrevResult(result);
    if (result.ok) setReversalOpen(false);
  }

  const hidden = (
    <>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="expected" value={status ?? ""} />
    </>
  );

  return (
    <div className="flex flex-col items-end gap-1">
      <form action={submit} className="flex gap-2" aria-label={`Review ${label}`}>
        {hidden}
        {status !== "APPROVED" && (status === "REJECTED" ? (
          <Button type="button" disabled={pending} onClick={() => setReversalOpen(true)}>Approve</Button>
        ) : (
          <Button type="submit" name="decision" value="APPROVED" disabled={pending}>Approve</Button>
        ))}
        {status !== "REJECTED" && (status === "APPROVED" ? (
          <Button type="button" variant="outline" disabled={pending} onClick={() => setReversalOpen(true)}>Reject</Button>
        ) : (
          <Button type="submit" name="decision" value="REJECTED" variant="outline" disabled={pending}>Reject</Button>
        ))}
      </form>

      <Dialog open={reversalOpen} onOpenChange={setReversalOpen}>
        <DialogContent>
          <form action={submit} className="flex flex-col gap-3">
            {hidden}
            <input type="hidden" name="decision" value={opposite} />
            <DialogHeader>
              <DialogTitle>{oppositeLabel} this request?</DialogTitle>
              <DialogDescription>
                This reverses a recorded decision for {label}. A reason is required; it is kept in the
                administration record only and is not shown to the applicant.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`reason-${id}`}>Reason</Label>
              <Textarea
                id={`reason-${id}`}
                name="reason"
                required
                maxLength={500}
                rows={3}
                placeholder="Why is this decision being changed?"
              />
            </div>
            {!result.ok && (
              <p role="alert" className="text-xs text-destructive">{result.error}</p>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setReversalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Saving…" : oppositeLabel}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {!result.ok && !reversalOpen && (
        <span role="alert" className="text-xs text-destructive">{result.error}</span>
      )}
    </div>
  );
}
