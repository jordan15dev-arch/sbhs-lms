"use client";
import { useActionState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { ActionResult, FormAction } from "@/lib/lms/action-result";

type ButtonVariant = "default" | "outline" | "secondary" | "ghost" | "destructive" | "link";

export function WorkflowForm({ action, fields, label, successMessage, buttonVariant, buttonClassName, children, confirmation }: {
  confirmation?: string;
  action: FormAction; fields: Record<string, string>; label: string;
  successMessage?: string;
  // Optional so existing callers (teacher curriculum panel) render exactly
  // as before; Admin row utilities pass "outline" (Phase 3, D1).
  buttonVariant?: ButtonVariant;
  // Additive: extra classes for the submit button (sign surfaces).
  buttonClassName?: string;
  children?: ReactNode;
}) {
  const [result, dispatch, pending] = useActionState<ActionResult, FormData>(
    async (prev, formData) => {
      const committed = await action(prev, formData);
      if (committed.ok && (successMessage || committed.message)) {
        toast.success(committed.message || successMessage, { id: `workflow-${label}`, duration: committed.message ? 10000 : 4000 });
      }
      return committed;
    },
    { ok: true }
  );
  return <form action={dispatch} onSubmit={event => {
    if (confirmation && !window.confirm(confirmation)) event.preventDefault();
  }} className="flex min-w-0 flex-wrap items-center gap-3 text-sm">
    {Object.entries(fields).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
    {children}
    <Button type="submit" variant={buttonVariant} className={buttonClassName} disabled={pending}>{label}</Button>
    {!result.ok && <span role="alert" className="text-xs text-destructive">{result.error}</span>}
  </form>;
}
