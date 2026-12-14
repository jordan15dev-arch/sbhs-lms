import { expect, test } from "@playwright/test";

import { PHASE5_EMAILS } from "./env-shared";
import { loginAs } from "./helpers";

// Prove the real UI sign-in on a fresh, unauthenticated context.
test.use({ storageState: { cookies: [], origins: [] } });

// C1 smoke gate: real UI sign-in with a synthetic admin reaches the
// Overview workspace, with sidebar navigation to every section.
test("admin sign-in reaches the Overview workspace", async ({ page }) => {
  await loginAs(page, PHASE5_EMAILS.admin);
  await page.goto("/admin");
  await expect(
    page.getByRole("heading", { name: /Good (morning|afternoon|evening)/ }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: /Users/ }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /^Reviews$/ }).first()).toBeVisible();
  await expect(page.getByText(/^\d+$/, { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/pending/i).first()).toBeVisible();
  // Sidebar branding and theme toggle are part of the shared shell.
  await expect(page.getByRole("link", { name: /SBHS Learning Management/ }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Toggle color theme" })).toBeVisible();
});
