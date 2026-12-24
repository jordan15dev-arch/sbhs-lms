"use client";

import { useFormStatus } from "react-dom";
import { Check } from "lucide-react";

import { markLessonRead, unmarkLessonRead } from "@/lib/lms/student-actions";

function MarkReadSubmit({ read }: { read: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      aria-pressed={read}
      disabled={pending}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-[10px] border border-[var(--ov-line)] bg-[var(--ov-card)] px-3 text-sm font-bold text-[var(--ov-fg)] transition-colors duration-200 hover:bg-[var(--ov-tint)] hover:text-[var(--ov-tint-fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ov-card)] disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none"
    >
      {pending ? (
        read ? (
          "Undoing…"
        ) : (
          "Marking…"
        )
      ) : read ? (
        <>
          <Check size={16} aria-hidden className="shrink-0" />
          Read — undo <span className="sr-only">(completed)</span>
        </>
      ) : (
        "Mark as read"
      )}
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
    return (
      <span className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-[var(--ov-fg)]">
        <Check size={16} aria-hidden className="shrink-0" />
        Read <span className="sr-only">(completed)</span>
      </span>
    );
  }

  return (
    <form action={read ? unmarkLessonRead : markLessonRead}>
      <input type="hidden" name="lessonId" value={lessonId} />
      <MarkReadSubmit read={read} />
    </form>
  );
}
