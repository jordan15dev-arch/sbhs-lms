import type { ReactNode } from "react";
import { WorkflowForm } from "@/components/lms/workflow-form";
import { manageSection } from "@/app/(protected)/admin/sections/actions";
import { nativeSelectClass } from "./select-class";

export function SectionForm({ operation, label, fields = {}, children, confirmation }: {
  operation: string; label: string; fields?: Record<string, string>; children?: ReactNode; confirmation?: string;
}) {
  return <WorkflowForm action={manageSection} fields={{ operation, ...fields }} label={label}
    confirmation={confirmation} buttonVariant={confirmation && operation !== "APPROVED" ? "outline" : "default"}>
    {children}
  </WorkflowForm>;
}

export function Picker({ name, label, rows, value, optional }: {
  name: string; label: string; rows: {id: string; name: string}[]; value?: string; optional?: boolean;
}) {
  return <label className="flex min-w-0 flex-col gap-1">{label}
    <select name={name} defaultValue={value ?? ""} required={!optional} className={`${nativeSelectClass} max-w-full`}>
      <option value="" disabled={!optional}>{optional ? "Unassigned" : "Choose…"}</option>
      {rows.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
    </select>
  </label>;
}
