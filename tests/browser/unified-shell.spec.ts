import { expect, test } from "@playwright/test";

import { PHASE5_EMAILS } from "./env-shared";
import { apiSignIn, loginAsAdmin } from "./helpers";

// Final unification (Phases A–C): every role keeps the shared shell on
// student routes and in Account Settings, footer switching follows the
// effective role, and student-only controls never render for others.
// Runs before users.spec (which bans the seeded student1) by filename.
test("student: shell, search, and Settings keep the Workspace sidebar", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    await apiSignIn(context, PHASE5_EMAILS.student1);
    const page = await context.newPage();

    await page.goto("/student");
    await expect(
      page.getByRole("heading", { name: /Good (morning|afternoon|evening)/ }),
    ).toBeVisible();
    await expect(page.getByLabel("Search enrolled subjects")).toBeVisible();
    await expect(page.getByText("Student", { exact: true })).toBeVisible();

    await page.goto("/settings/account");
    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Browse subjects/ }).first()).toBeVisible();
    await expect(page.getByText("Student", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Back to your student overview" })).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test("teacher browsing subjects: Teaching shell, Teacher label, no student controls", async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    await apiSignIn(context, PHASE5_EMAILS.teacher);
    const page = await context.newPage();

    await page.goto("/student/subjects");
    await expect(page.getByRole("heading", { name: "Browse subjects" })).toBeVisible();
    await expect(page.getByRole("link", { name: /^Overview$/ }).first()).toBeVisible();
    await expect(page.getByText("Teacher", { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: /^Administration$/ })).toHaveCount(0);
    await expect(page.getByLabel("Search enrolled subjects")).toHaveCount(0);
    await expect(page.getByText("Students can request enrollment").first()).toBeVisible();
    await expect(page.getByText("Sign in as a student")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Request enrollment/ })).toHaveCount(0);

    await page.goto("/settings/security");
    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
    await expect(page.getByText("Teacher", { exact: true }).first()).toBeVisible();
  } finally {
    await context.close();
  }
});

test("admin browsing subjects and settings: Administrator label and admin links", async ({
  page,
}) => {
  await loginAsAdmin(page);

  await page.goto("/student/subjects");
  await expect(page.getByRole("heading", { name: "Browse subjects" })).toBeVisible();
  await expect(page.getByText("Administrator", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Teaching$/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Administration$/ })).toBeVisible();
  await expect(page.getByLabel("Search enrolled subjects")).toHaveCount(0);
  await expect(page.getByText("Students can request enrollment").first()).toBeVisible();

  await page.goto("/settings/account");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Reviews$/ }).first()).toBeVisible();
  await expect(page.getByText("Administrator", { exact: true })).toBeVisible();
});
