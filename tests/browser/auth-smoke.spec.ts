import { expect, test } from "@playwright/test";

import { PHASE5_EMAILS } from "./env-shared";
import { loginAs } from "./helpers";

// Prove the real UI sign-in on a fresh, unauthenticated context.
test.use({ storageState: { cookies: [], origins: [] } });

// C1 smoke gate: real UI sign-in with a synthetic admin reaches Reviews.
test("admin sign-in reaches the Reviews workspace", async ({ page }) => {
  await loginAs(page, PHASE5_EMAILS.admin);
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Reviews" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Users/ })).toBeVisible();
  await expect(page.getByText(/pending/i).first()).toBeVisible();
});
