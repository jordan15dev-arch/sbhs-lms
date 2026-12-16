"use client";

import { useState } from "react";

import { deadlineInputToUtc, toDateTimeLocalValue } from "@/lib/lms/format";

/**
 * Philippine Standard Time picker that submits a UTC ISO string, so the stored value never
 * depends on the server's timezone. An empty value submits an empty string
 * (no due date).
 */
export function DateTimeInput({
  name,
  value,
  disabled,
  id,
  className
}: {
  name: string;
  value: Date | null;
  disabled?: boolean;
  id?: string;
  /** Full replacement for the default field classes (e.g. sign styling). */
  className?: string;
}) {
  const [local, setLocal] = useState(() => toDateTimeLocalValue(value));

  const iso = deadlineInputToUtc(local);

  return (
    <>
      <input type="hidden" name={name} value={iso} />
      <input
        id={id}
        type="datetime-local"
        step="0.001"
        value={local}
        disabled={disabled}
        onChange={(event) => setLocal(event.target.value)}
        className={
          className ??
          "h-8 w-full min-w-0 rounded-none border border-input bg-transparent px-2.5 py-1 text-xs outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
        }
      />
    </>
  );
}
