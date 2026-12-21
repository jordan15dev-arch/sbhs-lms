import { BookOpenIcon } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle
} from "@/components/ui/empty";

/** Shown when the student isn't enrolled in anything yet. */
export function NoEnrollments() {
  return (
    <Empty className="w-full border-2 border-[var(--sign-line)] bg-[var(--sign-card)] text-[var(--sign-fg)]">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <BookOpenIcon aria-hidden />
        </EmptyMedia>
        <EmptyTitle className="text-base font-extrabold [font-family:var(--font-display)]">No subjects yet</EmptyTitle>
        <EmptyDescription>
          No approved enrollments yet. Your published subjects appear here after section approval.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button
          nativeButton={false}
          className="min-h-11 bg-[var(--sign-panel)] text-[var(--sign-paper)] hover:bg-[var(--sign-panel)]/85"
          render={<Link href="/student/sections" />}
        >
          Choose a section
        </Button>
        <Button
          nativeButton={false}
          variant="outline"
          className="min-h-11 border-[var(--sign-line)] text-[var(--sign-fg)]"
          render={<Link href="/student/help" />}
        >
          Read the Help page
        </Button>
      </EmptyContent>
    </Empty>
  );
}
