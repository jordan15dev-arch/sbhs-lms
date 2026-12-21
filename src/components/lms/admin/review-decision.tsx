"use client";

import { useActionState, useState } from "react";
import { toast } from "sonner";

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
 * the applicant). Reversal openers are outline buttons because they commit
 * nothing yet; the dialog's confirm carries the primary style. Failures
 * (stale form, reassign-first, …) render inline
 * and keep the typed reason. Success is announced only after the server
 * confirms it, and focus advances to the next pending row (or the queue
 * heading when the queue empties).
 */
export function ReviewDecision({ kind, id, label, status }: {
  kind: "teacher" | "enrollment";
  id: string;
  label: string;
  status: ReviewStatus | null;
}) {
  const [reversalOpen, setReversalOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const opposite = status === "APPROVED" ? "REJECTED" : "APPROVED";
  const oppositeLabel = opposite === "APPROVED" ? "Approve" : "Reject";

  const focusNextRow = () => {
    requestAnimationFrame(() => {
      const rows = [...document.querySelectorAll<HTMLElement>("[data-pending-row]")];
      const current = rows.findIndex(el => el.dataset.pendingRow === `${kind}-${id}`);
      const nextRow = current >= 0 ? rows[current + 1] : rows[0];
      const target = nextRow?.querySelector<HTMLElement>("button:not([disabled])")
        ?? document.querySelector<HTMLElement>("#reviews-heading");
      target?.focus();
    });
  };

  const [result, submit, pending] = useActionState<ActionResult, FormData>(
    async (prev, formData) => {
      const decision = String(formData.get("decision") ?? "");
      const committed = await decideAccessState(prev, formData);
      if (committed.ok) {
        const verb = decision === "APPROVED" ? "Approved" : "Rejected";
        toast.success(`${verb} ${label}.`, { id: `review-${kind}-${id}` });
        setReversalOpen(false);
        setReason("");
        setConfirmDiscard(false);
        focusNextRow();
      }
      return committed;
    },
    { ok: true }
  );

  const discardReason = () => {
    setReason("");
    setConfirmDiscard(false);
    setReversalOpen(false);
  };
  const requestClose = () => {
    // Guard a typed reason from accidental loss (Cancel/Esc both land here).
    if (reason.trim() && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    discardReason();
  };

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
        {status !== "APPROVED" && (status === "REJECTED" || status === "REVOKED" ? (
          <Button type="button" variant="outline" disabled={pending} onClick={() => setReversalOpen(true)}>Approve</Button>
        ) : (
          <Button type="submit" name="decision" value="APPROVED" disabled={pending}>Approve</Button>
        ))}
        {status !== "REJECTED" && status !== "REVOKED" && (status === "APPROVED" ? (
          <Button type="button" variant="outline" disabled={pending} onClick={() => setReversalOpen(true)}>Reject</Button>
        ) : (
          <Button type="submit" name="decision" value="REJECTED" variant="outline" disabled={pending}>Reject</Button>
        ))}
      </form>

      <Dialog
        open={reversalOpen}
        onOpenChange={(open) => {
          if (open) setReversalOpen(true);
          else requestClose();
        }}
      >
        <DialogContent>
          <form action={submit} className="flex flex-col gap-3">
            {hidden}
            <input type="hidden" name="decision" value={opposite} />
            <DialogHeader>
              <DialogTitle>{oppositeLabel} {label}?</DialogTitle>
              <DialogDescription>
                This reverses a recorded decision. A reason is required; it is kept in the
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
                value={reason}
                onChange={(event) => {
                  setReason(event.target.value);
                  if (confirmDiscard) setConfirmDiscard(false);
                }}
              />
            </div>
            {!result.ok && (
              <p role="alert" className="text-xs text-destructive">{result.error}</p>
            )}
            {confirmDiscard && (
              <p role="alert" className="text-sm">
                Discard this reason and close without saving?
              </p>
            )}
            <DialogFooter>
              {confirmDiscard ? (
                <>
                  <Button type="button" variant="outline" onClick={() => setConfirmDiscard(false)}>
                    Keep editing
                  </Button>
                  <Button type="button" variant="destructive" onClick={discardReason}>
                    Discard reason
                  </Button>
                </>
              ) : (
                <>
                  <Button type="button" variant="outline" onClick={requestClose}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={pending}>
                    {pending ? "Saving…" : oppositeLabel}
                  </Button>
                </>
              )}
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
