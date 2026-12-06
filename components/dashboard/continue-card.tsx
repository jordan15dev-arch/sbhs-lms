import Link from "next/link";
import { PlayIcon } from "lucide-react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";

import type { ContinueItem } from "@/lib/dashboard/student";

/** "Continue where you left off" — the next incomplete lesson. */
export function ContinueCard({ item }: { item: ContinueItem }) {
  const href = `/dashboard/student/subjects/${item.subjectId}/modules/${item.moduleId}/lessons/${item.lessonId}`;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <PlayIcon className="size-4 text-muted-foreground" aria-hidden />
          Continue learning
        </CardTitle>
        <CardDescription>
          {item.subjectTitle} · Lesson {item.lessonNumber} of {item.total}
        </CardDescription>
      </CardHeader>
      <CardContent className="text-sm">
        <Link
          className="font-medium underline-offset-4 hover:underline"
          href={href}
        >
          {item.lessonTitle}
        </Link>
      </CardContent>
    </Card>
  );
}
