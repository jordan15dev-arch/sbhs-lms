"use client";
import { useActionState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { ActionResult, FormAction } from "@/lib/lms/action-result";

export function WorkflowForm({ action, fields, label, successMessage, children }: {
  action: FormAction; fields: Record<string, string>; label: string;
  successMessage?: string; children?: ReactNode;
}) {
  const [result, dispatch, pending] = useActionState<ActionResult, FormData>(
    async (prev, formData) => {
      const committed = await action(prev, formData);
      if (committed.ok && successMessage) {
        toast.success(successMessage, { id: `workflow-${label}` });
      }
      return committed;
    },
    { ok: true }
  );
  return <form action={dispatch} className="flex flex-wrap items-center gap-3 text-sm">
    {Object.entries(fields).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
    {children}
    <Button type="submit" disabled={pending}>{label}</Button>
    {!result.ok && <span role="alert">{result.error}</span>}
  </form>;
}
