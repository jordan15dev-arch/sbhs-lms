import { expect, test } from "@playwright/test";

import { PHASE5_EMAILS } from "./env-shared";
import { apiSignIn, loginAsAdmin } from "./helpers";

// Teacher workspace on the shared DashboardShell (seeded teacher owns the
// three Phase5 subjects; no submissions exist, so grading panels assert
// their real empty states rather than invented rows).
test("teacher overview: stats, subjects nav, and term navigation", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    await apiSignIn(context, PHASE5_EMAILS.teacher);
    const page = await context.newPage();

    await page.goto("/teacher");
    await expect(
      page.getByRole("heading", { name: /Good (morning|afternoon|evening)/ }),
    ).toBeVisible();
    await expect(page.getByText("Subjects taught")).toBeVisible();
    await expect(page.getByText("Approved enrollments")).toBeVisible();
    await expect(page.getByText("Enrollments, not unique students")).toBeVisible();
    await expect(page.getByText("Awaiting grading").first()).toBeVisible();
    await expect(page.getByText("Nothing awaiting grading")).toBeVisible();
    await expect(page.getByText("No recent submissions or grading yet")).toBeVisible();

    // Sidebar subject navigation from the authorized dashboard query.
    const subjectLink = page.getByRole("link", { name: /Phase5 Science 10/ }).first();
    await expect(subjectLink).toBeVisible();
    await subjectLink.click();

    await expect(page).toHaveURL(/\/teacher\/subjects\/phase5-subject-published\/terms\/PRELIM$/);
    await expect(page.getByRole("heading", { name: "Phase5 Science 10" })).toBeVisible();
    await expect(page.getByText("Grading weights")).toBeVisible();

    // Contextual Terms group in the sidebar (first match — the sidebar
    // precedes the in-page TermNav, which links the same term routes).
    await page.getByRole("link", { name: /^Midterm$/ }).first().click();
    await expect(page).toHaveURL(/\/terms\/MIDTERM$/);
    await expect(page.getByRole("heading", { name: "Phase5 Science 10" })).toBeVisible();
  } finally {
    await context.close();
  }
});

test("admin in Teaching keeps the Administrator account label and admin links", async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto("/teacher");

  await expect(page.getByRole("heading", { name: /Good (morning|afternoon|evening)/ })).toBeVisible();
  // Effective admin scope: all subjects, Administrator account label.
  await expect(page.getByRole("heading", { name: "All subjects" })).toBeVisible();
  await expect(page.getByText("Administrator", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Administration$/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Browse subjects/ })).toBeVisible();
});
