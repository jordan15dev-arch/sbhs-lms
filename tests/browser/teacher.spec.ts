import { expect, test } from "@playwright/test";

import { PHASE5_BASE_URL, PHASE5_EMAILS } from "./env-shared";
import { apiSignIn, loginAs, loginAsAdmin } from "./helpers";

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

    // Phase B: browsing the catalogue as a teacher keeps the Teaching
    // shell and Teacher label, with no student-only controls. Same
    // session — a second API sign-in here would rate-limit (429).
    await page.goto("/student/subjects");
    await expect(page.getByRole("heading", { name: "Browse subjects" })).toBeVisible();
    await expect(page.getByText("Teacher", { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: /^Administration$/ })).toHaveCount(0);
    await expect(page.getByLabel("Search enrolled subjects")).toHaveCount(0);
    await expect(page.getByText("Students can request enrollment").first()).toBeVisible();
    await expect(page.getByText("Sign in as a student")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Request enrollment/ })).toHaveCount(0);

    // Phase A: Settings keeps the Teaching sidebar in the same session.
    await page.goto("/settings/security");
    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
    await expect(page.getByText("Teacher", { exact: true }).first()).toBeVisible();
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
  // Option C: the admin entry into /teacher is Academic Oversight, not Teaching.
  await expect(page.getByText("Academic Oversight", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Teaching$/ })).toHaveCount(0);
  await page.goto("/admin");
  await expect(page.getByRole("link", { name: /Academic Oversight/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Teaching$/ })).toHaveCount(0);
});

test("admin oversight: term page is read-only (weights, finalize, curriculum, create)", async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto("/teacher/subjects/phase5-subject-published/terms/PRELIM");
  await expect(page.getByRole("heading", { name: "Phase5 Science 10" })).toBeVisible();

  // Weights render with schema defaults but are disabled for the admin viewer.
  await expect(page.locator('input[name="activitiesWeight"]')).toBeDisabled();
  await expect(page.getByRole("button", { name: /save weights/i })).toBeDisabled();
  // No finalize, exam/configuration, or creation controls are offered.
  await expect(page.getByText("Finalization is limited to the assigned teacher")).toBeVisible();
  await expect(page.getByRole("button", { name: /finalize/i })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /create module|create term exam|save slot|confirm curriculum|designate/i })).toHaveCount(0);
  await expect(page.getByText(/not designated for the Junior High workflow/)).toBeVisible();
});

test("impersonated teacher cannot write (weights submit is refused server-side)", async ({ page }) => {
  await loginAs(page, PHASE5_EMAILS.admin);
  await page.goto("/admin/users");
  await page.getByLabel(/search by email/i).fill(PHASE5_EMAILS.teacher);
  // Exact owner of the seeded published subject (not Teacher Two).
  const manage = page.getByRole("button", { name: /Manage Phase5 Teacher \(phase5-teacher@phase5\.test\)/ });
  await expect(manage).toBeVisible({ timeout: 15_000 });
  await manage.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /Impersonate/ }).click();
  try {
    await page.getByRole("alertdialog").getByRole("button", { name: /Impersonate/ }).click({ timeout: 3000 });
  } catch { /* no confirmation step rendered */ }
  await page.waitForTimeout(1500);

  // Now acting as the assigned teacher: the form renders enabled (proving the
  // impersonation took effect), but the server refuses the write because the
  // session is impersonated.
  await page.goto("/teacher/subjects/phase5-subject-published/terms/PRELIM");
  await expect(page.locator('input[name="activitiesWeight"]')).toBeEnabled({ timeout: 15_000 });
  await page.getByLabel("Activities").fill("21");
  await page.getByLabel("Assignments").fill("29");
  await page.getByRole("button", { name: /save weights/i }).click();
  await expect(page.getByText(/do not have permission/i)).toBeVisible({ timeout: 15_000 });
});

test("self-service account deletion endpoint is disabled", async ({ browser }) => {
  const context = await browser.newContext();
  try {
    await apiSignIn(context, PHASE5_EMAILS.admin);
    const page = await context.newPage();
    const response = await page.request.post(`${PHASE5_BASE_URL}/api/auth/delete-user`, {
      data: {},
      headers: { origin: PHASE5_BASE_URL }
    });
    expect(response.status()).toBe(404);
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: /Good (morning|afternoon|evening)/ })).toBeVisible();
  } finally {
    await context.close();
  }
});
