"use client";
import { useActionState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { FormAction } from "@/lib/lms/action-result";

export function WorkflowForm({ action, fields, label, children }: {
  action: FormAction; fields: Record<string, string>; label: string; children?: ReactNode;
}) {
  const [result, submit, pending] = useActionState(action, { ok: true });
  return <form action={submit} className="flex flex-wrap items-center gap-3 text-sm">
    {Object.entries(fields).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
    {children}
    <Button type="submit" disabled={pending}>{label}</Button>
    {!result.ok && <span role="alert">{result.error}</span>}
  </form>;
}
