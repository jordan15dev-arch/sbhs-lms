import { expect, test } from "@playwright/test";

import { loginAsAdmin } from "./helpers";

test("legacy /admin review query redirects to /admin/reviews with query preserved", async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto("/admin?queue=enrollments&status=PENDING&page=1");
  await expect(page).toHaveURL(/\/admin\/reviews\?queue=enrollments&status=PENDING&page=1$/);
  await expect(page.getByRole("heading", { name: "Reviews" })).toBeVisible();
});

test("reviews: approve advances focus, reversal needs a reason, search and pager behave", async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto("/admin/reviews");

  // Oldest pending teacher first (seeded bulk rows are staggered by minute).
  const firstRow = page.locator("li", { hasText: "pending-teacher-01@phase5.test" });
  await expect(firstRow).toBeVisible();
  // Count is dynamic: history.spec may already have approved one teacher.
  await expect(page.getByText(/Showing 1–20 of \d+/)).toBeVisible();

  await firstRow.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText(/Approved Pending Teacher 01/).first()).toBeVisible({ timeout: 15_000 });

  // Phase 2 focus advance: focus lands on the next row's first button.
  await expect(page.locator(":focus")).toHaveText("Approve", { timeout: 10_000 });

  // Reversal: switch to Approved, reject with the discard guard exercised.
  await page.getByRole("link", { name: /^Approved$/ }).click();
  const approvedRow = page.locator("li", { hasText: "pending-teacher-01@phase5.test" });
  await approvedRow.getByRole("button", { name: "Reject" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel(/reason/i).fill("Phase5 synthetic reversal");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog.getByText(/Discard this reason/)).toBeVisible();
  await dialog.getByRole("button", { name: "Keep editing" }).click();
  await expect(dialog.getByLabel(/reason/i)).toHaveValue("Phase5 synthetic reversal");

  await dialog.getByRole("button", { name: "Cancel" }).click();
  await dialog.getByRole("button", { name: "Discard reason" }).click();
  await expect(dialog).toBeHidden();

  await approvedRow.getByRole("button", { name: "Reject" }).click();
  await page.getByRole("dialog").getByLabel(/reason/i).fill("Phase5 synthetic reversal");
  await page.getByRole("dialog").getByRole("button", { name: /^Reject/ }).click();
  await expect(page.getByText(/Rejected Pending Teacher 01/).first()).toBeVisible({ timeout: 15_000 });

  // Search empty state + clear.
  await page.getByLabel(/search by name, email, or subject/i).fill("no-such-person-xyz");
  await page.keyboard.press("Enter");
  await expect(page.getByText(/No results for “no-such-person-xyz”/)).toBeVisible();
  await page.getByRole("link", { name: "Clear search" }).click();
  await expect(page.getByLabel(/search by name, email, or subject/i)).toHaveValue("");

  // Out-of-range page clamps to the last page instead of showing nothing.
  await page.goto("/admin/reviews?page=999");
  await expect(page.getByText(/Showing \d+–\d+ of \d+/)).toBeVisible();
  // Previous is a link only when a previous page exists; either way the
  // control text is present (disabled span on a single clamped page).
  await expect(page.getByText("Previous", { exact: true })).toBeVisible();
});
