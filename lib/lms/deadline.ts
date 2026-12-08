/**
 * Submission-window rules.
 *
 * Every deadline is a `Date` stored as a UTC instant (`timestamp(3)`, always
 * written and read through Prisma) and compared on the server against a single
 * `new Date()` per request. Display formatting happens in `format.ts`.
 *
 * `dueAt` is advisory: work turned in after it is late but still accepted.
 * `acceptUntil`, when set, is the hard cutoff; null keeps that late policy.
 */

export type DeadlineWindow = {
  dueAt: Date | null;
  acceptUntil: Date | null;
};

/** Returns an error message, or null when the cutoff is valid. */
export function validateAcceptUntil(
  dueAt: Date | null,
  acceptUntil: Date | null
): string | null {
  if (!acceptUntil) {
    return null;
  }

  if (!dueAt) {
    return "Set a due date before adding an accept-until cutoff.";
  }

  if (acceptUntil.getTime() < dueAt.getTime()) {
    return "The accept-until cutoff cannot be earlier than the due date.";
  }

  return null;
}

/**
 * The window closes strictly after the cutoff, matching the existing rule that
 * work at the exact due instant is still on time.
 */
export function isSubmissionWindowClosed(
  window: DeadlineWindow,
  now: Date
): boolean {
  return (
    window.acceptUntil !== null &&
    now.getTime() > window.acceptUntil.getTime()
  );
}
