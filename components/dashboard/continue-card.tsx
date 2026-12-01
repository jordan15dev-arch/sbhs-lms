import { PlayIcon } from "lucide-react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";

import type { ContinueItem } from "@/lib/dashboard/student";

/**
 * "Continue where you left off" — the next incomplete lesson in the student's
 * most recently active subject. No link yet: the lesson viewer ships in the
 * next iteration, so this stays informational for now.
 */
export function ContinueCard({ item }: { item: ContinueItem }) {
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
        <span className="font-medium">{item.lessonTitle}</span>
        <p className="text-xs text-muted-foreground">
          Lesson viewing arrives in the next iteration.
        </p>
      </CardContent>
    </Card>
  );
}
