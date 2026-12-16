/** Server-side opt-in. A configured scanner always takes precedence. */
export function unscannedDemoEnabled() {
  return process.env.ATTACHMENTS_DEMO_UNSCANNED === "true" &&
    !process.env.ATTACHMENTS_CLAMAV_URL?.trim();
}

export function canDownloadUnscanned(userId: string, impersonated: boolean) {
  if (!userId || impersonated || !unscannedDemoEnabled()) return false;
  return (process.env.ATTACHMENTS_DEMO_USER_IDS ?? "")
    .split(",").some(id => id.trim() === userId);
}
