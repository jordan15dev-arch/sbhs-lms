"use client";

import { useFormStatus } from "react-dom";

import { markLessonRead, unmarkLessonRead } from "@/lib/lms/student-actions";

function MarkReadSubmit({ read }: { read: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      aria-pressed={read}
      disabled={pending}
      className="inline-flex min-h-7 items-center rounded-none border border-border bg-card px-3 py-1.5 text-xs pointer-coarse:min-h-11 hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {pending ? (read ? "Undoing…" : "Marking…") : read ? "Read ✓ — undo" : "Mark as read"}
    </button>
  );
}

/**
 * Toggle for lesson progress. Reading counts toward exam eligibility, so a
 * mistaken click can be undone — unless the term is finalized (allowUndo
 * false), where the read state is part of the record.
 */
export function MarkReadButton({
  lessonId,
  read,
  allowUndo = true
}: {
  lessonId: string;
  read: boolean;
  allowUndo?: boolean;
}) {
  if (read && !allowUndo) {
    return <span className="text-muted-foreground text-xs">Read ✓</span>;
  }

  return (
    <form action={read ? unmarkLessonRead : markLessonRead}>
      <input type="hidden" name="lessonId" value={lessonId} />
      <MarkReadSubmit read={read} />
    </form>
  );
}
