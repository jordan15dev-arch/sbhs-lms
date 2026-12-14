/**
 * Ban-duration parsing for the admin Users danger zone.
 *
 * Blank means no expiry (permanent ban) and yields `undefined`. A valid
 * whole number of days yields seconds. Anything else yields `null` so the
 * dialog can explain the problem inline instead of silently disabling
 * confirmation (server-side ban validation remains authoritative).
 */
export function getBanDurationSeconds(value: string): number | undefined | null {
  if (!value) return undefined;
  const days = Number(value);
  if (!Number.isSafeInteger(days) || days <= 0) return null;
  const seconds = days * 86_400;
  return Number.isSafeInteger(seconds) ? seconds : null;
}

export function banDurationError(value: string): string | null {
  if (!value) return null;
  return getBanDurationSeconds(value) === null
    ? "Enter a whole number of days, or leave empty for no expiry."
    : null;
}
