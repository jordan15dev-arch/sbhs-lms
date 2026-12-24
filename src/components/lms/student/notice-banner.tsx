export const unavailableNotice =
  "That page isn't available. It may be unpublished, or your enrollment is still awaiting approval.";

/**
 * Explanation shown after a redirect away from an unavailable page, so the
 * student lands knowing why they were sent here instead of silently bouncing.
 */
export function NoticeBanner({ message }: { message: string }) {
  return (
    <p
      role="status"
      className="rounded-xl border border-[var(--ov-line)] bg-[var(--ov-tint)] px-4 py-3 text-sm font-bold text-[var(--ov-tint-fg)]"
    >
      {message}
    </p>
  );
}
