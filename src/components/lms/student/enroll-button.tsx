"use client";

import { useFormStatus } from "react-dom";

import { Button } from "@/components/ui/button";

/** Submit button with pending feedback for the enrollment request form. */
export function EnrollButton({ label = "Request enrollment" }: { label?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending}>
      {pending ? "Requesting…" : label}
    </Button>
  );
}
