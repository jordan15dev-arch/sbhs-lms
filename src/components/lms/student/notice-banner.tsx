export const unavailableNotice =
  "That page isn't available. It may be unpublished, or your enrollment is still awaiting approval.";

/**
 * Explanation shown after a redirect away from an unavailable page, so the
 * student lands knowing why they were sent here instead of silently bouncing.
 */
export function NoticeBanner({ message }: { message: string }) {
  return (
    <p role="status" className="border px-3 py-2 text-sm">
      {message}
    </p>
  );
}
