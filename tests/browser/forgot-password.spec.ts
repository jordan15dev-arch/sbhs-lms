import { expect, test, type Page } from "@playwright/test";

import { PHASE5_EMAILS } from "./env-shared";

// Regression coverage for the production "Forgot Password unresponsive"
// report (2026-12-19): the endpoint, the success navigation to the
// reset-link-sent view, and the confirmation copy must all work from the
// real UI for both existing and unknown addresses (the response is
// deliberately generic to prevent account enumeration). Delivery itself
// is covered by tests/integration/reset-password.test.ts with a stubbed
// provider; here the disposable server's Resend call to a phase5.test
// address is rejected by the provider and must not affect the UI.
test.use({ storageState: { cookies: [], origins: [] } });

async function submitForgotPassword(page: Page, email: string) {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(String(error)));

  await page.goto("/forgot-password");
  await expect(page.getByLabel(/email/i).first()).toBeVisible();
  await page.getByLabel(/email/i).first().fill(email);

  const responsePromise = page.waitForResponse(
    (response) =>
      response.url().includes("/api/auth/request-password-reset") &&
      response.request().method() === "POST",
    { timeout: 15_000 },
  );
  await page.getByRole("button", { name: /send/i }).first().click();
  const response = await responsePromise;
  expect(response.status()).toBe(200);

  await page.waitForURL(/\/auth\/reset-link-sent$/, { timeout: 15_000 });
  await expect(page.getByText(/check your email/i).first()).toBeVisible();
  await expect(page.getByText(email).first()).toBeVisible();
  expect(pageErrors).toEqual([]);
}

test("forgot password for an existing account reaches the link-sent screen", async ({ page }) => {
  await submitForgotPassword(page, PHASE5_EMAILS.student1);
});

test("forgot password for an unknown account shows the same generic screen", async ({ page }) => {
  await submitForgotPassword(page, "phase5-unknown@phase5.test");
});
