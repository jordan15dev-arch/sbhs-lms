"use client";

import { useFormStatus } from "react-dom";
import { ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { canonPrimaryButtonClass } from "@/components/sign/sign-classes";

/** Submit button with pending feedback for the enrollment request form. */
export function EnrollButton({ label = "Request enrollment" }: { label?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      disabled={pending}
      className={canonPrimaryButtonClass}
    >
      {pending ? "Requesting…" : label}
      {pending ? null : <ArrowRight size={16} aria-hidden />}
    </Button>
  );
}
