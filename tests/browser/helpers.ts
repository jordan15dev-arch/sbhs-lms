import { expect, type BrowserContext, type Page } from "@playwright/test";

import { PHASE5_BASE_URL, PHASE5_EMAILS, loadPhase5Runtime } from "./env-shared";

/**
 * API sign-in inside a fresh browser context (same endpoint globalSetup
 * uses for the admin storageState). Prefer this over `loginAs` UI sign-ins
 * beyond the one auth-smoke proof: repeated UI logins trip Better Auth
 * rate limiting.
 */
export async function apiSignIn(context: BrowserContext, email: string) {
  const runtime = loadPhase5Runtime();
  const signIn = () => context.request.post(`${PHASE5_BASE_URL}/api/auth/sign-in/email`, {
    data: { email, password: runtime.password },
    headers: { origin: PHASE5_BASE_URL },
  });
  let response = await signIn();
  // Multi-session workflows share the same localhost sign-in quota. Honor
  // Better Auth's cooldown once; surface any persistent or unrelated failure.
  if (response.status() === 429) {
    const seconds = Number(response.headers()["x-retry-after"]);
    if (Number.isFinite(seconds) && seconds >= 0 && seconds <= 60) {
      await new Promise((resolve) => setTimeout(resolve, (seconds + 1) * 1000));
      response = await signIn();
    }
  }
  expect(response.status(), `API sign-in for ${email}`).toBe(200);
}

/** Signs in through the real UI with a synthetic account. No stored auth state. */
export async function loginAs(page: Page, email: string) {
  const runtime = loadPhase5Runtime();
  await page.goto("/auth/sign-in");
  // The sign-in form's identifier field is labelled "Username" with
  // placeholder "Username or email"; seeded accounts carry matching
  // usernames (the email local part) and accept the full email here.
  await page.getByLabel(/username/i).first().fill(email);
  await page.getByLabel(/password/i).first().fill(runtime.password);
  await page.getByRole("button", { name: /sign in/i }).first().click();
  await page.waitForURL((url) => !url.pathname.includes("/auth/sign-in"), { timeout: 30_000 });
}

export async function loginAsAdmin(page: Page) {
  // Fast path: contexts seeded from the globalSetup storageState are already
  // signed in as the synthetic admin; only fall through to the UI login when
  // /admin does not answer with the Overview workspace (greeting heading).
  // Wait for the greeting instead of a one-shot visibility probe, which
  // races slow page loads and burns rate-limited UI sign-ins (Phase 1A).
  await page.goto("/admin");
  try {
    await expect(
      page.getByRole("heading", { name: /Good (morning|afternoon|evening)/ }),
    ).toBeVisible({ timeout: 10_000 });
    return;
  } catch { /* storageState session absent — fall through to the UI login */ }
  await loginAs(page, PHASE5_EMAILS.admin);
  await page.goto("/admin");
  await expect(
    page.getByRole("heading", { name: /Good (morning|afternoon|evening)/ }),
  ).toBeVisible();
}
