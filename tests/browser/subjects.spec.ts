import { expect, test } from "@playwright/test";

import { loginAsAdmin } from "./helpers";

test("subjects: publish/unpublish toasts and reassignment confirmation", async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto("/admin/subjects?q=Phase5");

  // Consequences are stated before acting (F15).
  await expect(page.getByText(/transfers its management to the chosen teacher immediately/)).toBeVisible();

  // Publish the draft.
  const draftRow = page.locator("section[aria-label='All subjects'] li", { hasText: "Phase5 Draft Subject" });
  await expect(draftRow.getByText("Draft", { exact: true })).toBeVisible({ timeout: 15_000 });
  await draftRow.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByText(/Phase5 Draft Subject published/).first()).toBeVisible({ timeout: 15_000 });
  await expect(draftRow.getByText("Draft", { exact: true })).toBeHidden({ timeout: 15_000 });

  // Unpublish the seeded published subject; it returns to Draft presentation.
  const scienceRow = page.locator("section[aria-label='All subjects'] li", { hasText: "Phase5 Science 10" });
  await scienceRow.getByRole("button", { name: "Unpublish" }).click();
  await expect(page.getByText(/Phase5 Science 10 unpublished/).first()).toBeVisible({ timeout: 15_000 });
  await expect(scienceRow.getByText("Draft", { exact: true })).toBeVisible({ timeout: 15_000 });

  // Reassignment: unchanged selection is disabled; a changed teacher arms a
  // confirmation dialog naming subject and both teachers.
  const reassignRow = page.locator("section[aria-label='All subjects'] li", { hasText: "Phase5 Reassign Subject" });
  const reassignButton = reassignRow.getByRole("button", { name: "Reassign" });
  await expect(reassignButton).toBeDisabled();
  await reassignRow.locator("select").selectOption("phase5-teacher2");
  await expect(reassignButton).toBeEnabled();
  await reassignButton.click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Phase5 Reassign Subject");
  await expect(dialog).toContainText("Phase5 Teacher Two (phase5-teacher2@phase5.test)");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();

  await reassignButton.click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Reassign subject" }).click();
  await expect(page.getByText(/Teacher reassigned for Phase5 Reassign Subject/).first()).toBeVisible({ timeout: 15_000 });
  await expect(reassignRow).toContainText("Teacher: Phase5 Teacher Two (phase5-teacher2@phase5.test)");
});
