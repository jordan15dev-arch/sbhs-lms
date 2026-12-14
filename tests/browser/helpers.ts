import { expect, type Page } from "@playwright/test";

import { PHASE5_EMAILS, loadPhase5Runtime } from "./env-shared";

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
  await page.goto("/admin");
  if (
    await page
      .getByRole("heading", { name: /Good (morning|afternoon|evening)/ })
      .isVisible()
      .catch(() => false)
  ) {
    return;
  }
  await loginAs(page, PHASE5_EMAILS.admin);
  await page.goto("/admin");
  await expect(
    page.getByRole("heading", { name: /Good (morning|afternoon|evening)/ }),
  ).toBeVisible();
}
