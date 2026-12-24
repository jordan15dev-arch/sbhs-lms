import Link from "next/link";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle
} from "@/components/ui/empty";
import { formatAdminDate } from "@/lib/lms/format";

export type PendingSection = {
  name: string;
  academicYear: string;
  requestedAt: Date;
};

/**
 * Shown when the student isn't enrolled in anything yet. With a pending
 * section request (critique F4), the state names that request instead of
 * telling a student who already chose to "Choose a section".
 */
export function NoEnrollments({ pendingSection }: { pendingSection?: PendingSection | null }) {
  return (
    <Empty className="w-full rounded-xl border border-[var(--ov-line)] bg-[var(--ov-card)] text-[var(--ov-fg)]">
      <EmptyHeader>
        <EmptyTitle className="text-base font-bold">
          {pendingSection ? "Waiting for section approval" : "No subjects yet"}
        </EmptyTitle>
        <EmptyDescription>
          {pendingSection ? (
            <>
              Waiting for approval: {pendingSection.name} · {pendingSection.academicYear} —
              requested {formatAdminDate(pendingSection.requestedAt)}. Your published subjects
              appear here once an administrator approves your request.
            </>
          ) : (
            <>No approved enrollments yet. Your published subjects appear here after section approval.</>
          )}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button
          nativeButton={false}
          className="min-h-11 rounded-[10px] bg-[var(--ov-accent)] px-5 text-[var(--ov-accent-fg)] hover:bg-[var(--ov-accent)]/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ov-card)]"
          render={<Link href="/student/sections" />}
        >
          {pendingSection ? "View section status" : "Choose a section"}
        </Button>
        <Button
          nativeButton={false}
          variant="outline"
          className="min-h-11 rounded-[10px] border-[var(--ov-line)] text-[var(--ov-fg)] hover:text-[var(--ov-accent-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ov-card)]"
          render={<Link href="/student/help" />}
        >
          Read the Help page
        </Button>
      </EmptyContent>
    </Empty>
  );
}
