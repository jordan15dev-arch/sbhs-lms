import { markLessonRead } from "@/lib/lms/student-actions";

/** Idempotent "Mark as read" form button for a lesson. */
export function MarkReadButton({
  lessonId,
  read
}: {
  lessonId: string;
  read: boolean;
}) {
  if (read) {
    return (
      <span className="text-muted-foreground text-xs">Read ✓</span>
    );
  }

  return (
    <form action={markLessonRead}>
      <input type="hidden" name="lessonId" value={lessonId} />
      <button
        type="submit"
        className="rounded-none border border-border bg-card px-3 py-1.5 text-xs hover:bg-accent"
      >
        Mark as read
      </button>
    </form>
  );
}
