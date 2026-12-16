"use client";

import { useFormStatus } from "react-dom";
import { ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";

/** Submit button with pending feedback for the enrollment request form. */
export function EnrollButton({ label = "Request enrollment" }: { label?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      disabled={pending}
      className="min-h-11 bg-[var(--sign-panel)] px-4 text-sm font-bold text-[var(--sign-paper)] hover:bg-[var(--sign-panel)]/85"
    >
      {pending ? "Requesting…" : label}
      {pending ? null : <ArrowRight size={16} aria-hidden />}
    </Button>
  );
}
