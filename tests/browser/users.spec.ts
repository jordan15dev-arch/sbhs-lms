import { expect, test } from "@playwright/test";

import { PHASE5_EMAILS, loadPhase5Runtime } from "./env-shared";
import { loginAsAdmin } from "./helpers";

test("users: live search, filters, pagination, sort, manage focus return, ban, delete fallback", async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto("/admin/users");
  await expect(page.getByRole("heading", { name: "Users" })).toBeVisible();

  // Live (debounced) search by email, no submit needed.
  const search = page.getByLabel(/search by email/i);
  await search.fill(PHASE5_EMAILS.banned);
  await expect(page.getByText(PHASE5_EMAILS.banned)).toBeVisible({ timeout: 15_000 });

  // Clear search resets the text and hides itself again.
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(search).toHaveValue("");
  await expect(page.getByRole("button", { name: "Clear search" })).toBeHidden();

  // Status filter returns to page 1 (Previous disabled) and shows banned only.
  await page.getByLabel(/^Status$/i).click();
  await page.getByRole("option", { name: "Banned" }).click();
  await expect(page.getByText(PHASE5_EMAILS.banned)).toBeVisible();
  await expect(page.getByRole("button", { name: "Previous" })).toBeDisabled();
  await page.getByLabel(/^Status$/i).click();
  await page.getByRole("option", { name: "All statuses" }).click();

  // Pagination: shared range text + text buttons.
  await expect(page.getByText(/Showing 1–20 of \d+/)).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText(/Showing 21–40 of \d+/)).toBeVisible();
  await page.getByRole("button", { name: "Previous" }).click();
  await expect(page.getByText(/Showing 1–20 of \d+/)).toBeVisible();

  // Sorting announces direction on the header cell (Phase 2 semantics kept).
  await page.getByRole("button", { name: /^Name/ }).click();
  await expect(page.locator("th", { hasText: "Name" }).first()).toHaveAttribute("aria-sort", "ascending");

  // Manage opens the inspector; Cancel returns focus to the same Manage button.
  await page.goto("/admin/users");
  const manageStudent1 = page.getByRole("button", { name: /Manage Phase5 Student One/ });
  await manageStudent1.scrollIntoViewIfNeeded();
  await manageStudent1.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Phase5 Student One" })).toBeVisible();
  // Impersonate is a visible labelled action in Security (Phase 3), not a menu.
  await expect(dialog.getByRole("button", { name: /Impersonate/ })).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(manageStudent1).toBeFocused({ timeout: 15_000 });

  // Create a throwaway user, then delete it: focus falls back to the heading.
  const runtime = loadPhase5Runtime();
  const throwawayEmail = "phase5-throwaway@phase5.test";
  await page.getByRole("button", { name: /create user/i }).click();
  const createDialog = page.getByRole("dialog");
  await createDialog.getByLabel(/^Name$/).fill("Phase5 Throwaway");
  await createDialog.getByLabel(/^Email$/).fill(throwawayEmail);
  await createDialog.getByLabel(/^Password$/).fill(runtime.password);
  await createDialog.getByLabel(/^Username$/).fill("phase5throwaway");
  await createDialog.getByRole("button", { name: /create user/i }).click();
  await expect(createDialog).toBeHidden({ timeout: 15_000 });

  await search.fill("phase5-throwaway@phase5.test");
  await expect(page.getByText(throwawayEmail)).toBeVisible({ timeout: 15_000 });
  const manageThrowaway = page.getByRole("button", { name: /Manage Phase5 Throwaway/ });
  await manageThrowaway.click();
  await page.getByRole("dialog").getByRole("button", { name: /delete user/i }).click();
  const alert = page.getByRole("alertdialog");
  await expect(alert.getByText(/No academic history blocks deletion/)).toBeVisible({ timeout: 20_000 });
  await alert.getByRole("button", { name: /delete user/i }).click();
  await expect(page.getByText(/Deleted phase5-throwaway@phase5.test/).first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "Users" })).toBeFocused({ timeout: 15_000 });

  // Ban validation then a successful ban (Student One), verified in the table.
  await page.goto("/admin/users");
  await page.getByLabel(/search by email/i).fill(PHASE5_EMAILS.student1);
  const manageBanned = page.getByRole("button", { name: /Manage Phase5 Student One/ });
  await expect(manageBanned).toBeVisible({ timeout: 15_000 });
  await manageBanned.click();
  await page.getByRole("dialog").getByRole("button", { name: /ban user/i }).click();
  const banDialog = page.getByRole("alertdialog");
  await expect(banDialog).toBeVisible();
  const duration = banDialog.getByLabel(/Ban duration/);
  await duration.fill("0");
  await expect(banDialog.getByRole("alert")).toBeVisible({ timeout: 10_000 });
  await duration.fill("");
  await banDialog.getByLabel(/Ban reason/).fill("Phase5 synthetic ban");
  await banDialog.getByRole("button", { name: /ban user/i }).click();
  await expect(page.getByText(/Banned phase5-student1@phase5.test/).first()).toBeVisible({ timeout: 15_000 });
  // The success toast can overlay the footer. Dismiss the inspector with
  // its keyboard interaction before checking the committed row state.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.locator("tr", { hasText: PHASE5_EMAILS.student1 }).getByText("Banned")).toBeVisible();
});
