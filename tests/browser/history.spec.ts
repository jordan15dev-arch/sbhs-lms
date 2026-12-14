import { expect, test } from "@playwright/test";

import { loginAsAdmin } from "./helpers";

// Seed one real audit event through the UI (order-independent), then verify
// the human-readable presentation, grouped filter, search, and empty state.
test("history: human summary, details expansion, grouped filter, search, empty state", async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto("/admin/reviews");
  const row = page.locator("li", { hasText: "pending-teacher-02@phase5.test" });
  await row.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText(/Approved Pending Teacher 02/).first()).toBeVisible({ timeout: 15_000 });

  await page.goto("/admin/history");
  const summaryRow = page
    .locator("tr", { hasText: "pending-teacher-02@phase5.test" })
    .filter({ hasText: "Teacher request approved (Pending → Approved)" });
  await expect(summaryRow).toBeVisible({ timeout: 15_000 });
  // No raw JSON fragments in the primary presentation.
  await expect(summaryRow).not.toContainText("teacherReview:");

  // Details expand without hover and show labeled before/after values.
  await summaryRow.getByText("Details", { exact: true }).click();
  await expect(summaryRow.getByText("Before", { exact: true })).toBeVisible();
  await expect(summaryRow.getByText("Teacher review", { exact: true }).first()).toBeVisible();
  await expect(summaryRow.getByText("Pending", { exact: true })).toBeVisible();
  await expect(summaryRow.getByText("Approved", { exact: true })).toBeVisible();

  // Grouped action filter (optgroup) applies on submit and persists in URL.
  await page.locator("#history-action").selectOption("TEACHER_APPROVED");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.locator("tr", { hasText: "Teacher request approved" }).first()).toBeVisible();
  await expect(page).toHaveURL(/action=TEACHER_APPROVED/);

  // Text search across actor/target/subject.
  await page.getByLabel(/search administrator, person, or subject/i).fill("pending-teacher-02@");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.locator("tr", { hasText: "pending-teacher-02@phase5.test" }).first()).toBeVisible();

  // Filtered empty state names the search and offers a way back.
  await page.getByLabel(/search administrator, person, or subject/i).fill("no-such-record-xyz");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByText(/No matching records for “no-such-record-xyz”/)).toBeVisible();
  await page.getByRole("link", { name: "Clear filters" }).click();
  await expect(page.locator("tr", { hasText: "Teacher approved" }).first()).toBeVisible();
});
