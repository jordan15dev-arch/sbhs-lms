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
    <Empty className="w-full">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <BookOpenIcon aria-hidden />
        </EmptyMedia>
        <EmptyTitle>No subjects yet</EmptyTitle>
        <EmptyDescription>
          No approved enrollments yet. Browse subjects to request access or check a request.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button
          nativeButton={false}
          render={<Link href="/student/subjects" />}
        >
          Browse subjects
        </Button>
        <Button
          nativeButton={false}
          variant="outline"
          render={<Link href="/student/help" />}
        >
          Read the Help page
        </Button>
      </EmptyContent>
    </Empty>
  );
}
