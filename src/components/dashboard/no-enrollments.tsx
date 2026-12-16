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
    <Empty className="w-full border-2 border-[var(--sign-black)] bg-[var(--sign-card)] text-[var(--sign-fg)]">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <BookOpenIcon aria-hidden />
        </EmptyMedia>
        <EmptyTitle className="text-base font-extrabold [font-family:var(--font-display)]">No subjects yet</EmptyTitle>
        <EmptyDescription>
          No approved enrollments yet. Browse subjects to request access or check a request.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button
          nativeButton={false}
          className="bg-[var(--sign-black)] text-[var(--sign-yellow)] hover:bg-[var(--sign-black)]/85"
          render={<Link href="/student/subjects" />}
        >
          Browse subjects
        </Button>
        <Button
          nativeButton={false}
          variant="outline"
          className="border-[var(--sign-black)] text-[var(--sign-fg)]"
          render={<Link href="/student/help" />}
        >
          Read the Help page
        </Button>
      </EmptyContent>
    </Empty>
  );
}
