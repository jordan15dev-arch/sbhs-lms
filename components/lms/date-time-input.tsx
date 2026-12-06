"use client";

import { useState } from "react";

import { toDateTimeLocalValue } from "@/lib/lms/format";

/**
 * Local-time picker that submits a UTC ISO string, so the stored value never
 * depends on the server's timezone. An empty value submits an empty string
 * (no due date).
 */
export function DateTimeInput({
  name,
  value,
  disabled
}: {
  name: string;
  value: Date | string | null;
  disabled?: boolean;
}) {
  const initial =
    value instanceof Date
      ? toDateTimeLocalValue(value)
      : (value ?? "");
  const [local, setLocal] = useState(initial);

  const iso = local ? new Date(local).toISOString() : "";

  return (
    <>
      <input type="hidden" name={name} value={iso} />
      <input
        type="datetime-local"
        value={local}
        disabled={disabled}
        onChange={(event) => setLocal(event.target.value)}
        className="h-8 w-full min-w-0 rounded-none border border-input bg-transparent px-2.5 py-1 text-xs outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
      />
    </>
  );
}
