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
  await expect(page.getByRole("link", { name: /^Administration$/ })).toBeVisible();
  await expect(page.getByLabel("Search enrolled subjects")).toHaveCount(0);
  await expect(page.getByText("Students can request enrollment").first()).toBeVisible();

  await page.goto("/settings/account");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Reviews$/ }).first()).toBeVisible();
  await expect(page.getByText("Administrator", { exact: true })).toBeVisible();
});
