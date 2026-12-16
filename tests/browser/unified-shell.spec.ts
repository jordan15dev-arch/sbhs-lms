import { expect, test } from "@playwright/test";

import { loginAsAdmin } from "./helpers";

// Phase C unification, admin session (storageState — no extra sign-in):
// student routes and Settings keep the shared shell with the
// Administrator label and both footer workspace links. Student/teacher
// equivalents live in shell-visual.spec.ts and teacher.spec.ts, inside
// the sessions those specs already hold (extra API sign-ins 429).
// Option C: an administrator's Teaching-workspace link is labelled
// "Academic Oversight" (read-only), never "Teaching" — the label was
// renamed in workspaceLinksForRoles; this spec now expects the current
// label (reproduced 2026-12-16, workspace-config.ts).
test("admin browsing subjects and settings: Administrator label and admin links", async ({
  page,
}) => {
  await loginAsAdmin(page);

  await page.goto("/student/subjects");
  await expect(page.getByRole("heading", { name: "Browse subjects" })).toBeVisible();
  await expect(page.getByText("Administrator", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Academic Oversight$/ })).toBeVisible();
  // Admin home is the sidebar's Administration group (Overview), not a
  // footer link — the admin layout filters its own workspace link out
  // of the footer, exactly as on /admin pages.
  await expect(page.getByRole("link", { name: /^Overview$/ })).toBeVisible();
  await expect(page.getByLabel("Search enrolled subjects")).toHaveCount(0);
  // 2026-12-16 fix: non-student catalogue viewers get their own shell
  // (Admin here) and a read-only catalogue — no student destinations.
  await expect(page.getByText("Read-only catalogue").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Deadlines" })).toHaveCount(0);

  // Student-only routes are enforced server-side for administrators
  // too: direct URLs redirect away instead of rendering student pages.
  await page.goto("/student/calendar");
  await expect(page).toHaveURL(/\/onboarding\/role/);
  await expect(page.getByRole("heading", { name: "Deadlines" })).toHaveCount(0);

  await page.goto("/student/help");
  await expect(page).toHaveURL(/\/onboarding\/role/);
  await expect(page.getByRole("heading", { name: "Help" })).toHaveCount(0);

  // Admin workspace navigation carries no student destinations.
  await page.goto("/admin");
  await expect(page.getByRole("link", { name: "Deadlines" })).toHaveCount(0);

  await page.goto("/settings/account");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Reviews$/ }).first()).toBeVisible();
  await expect(page.getByText("Administrator", { exact: true })).toBeVisible();
});
