import { mkdirSync } from "node:fs";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { PHASE5_EMAILS } from "./env-shared";
import { loginAs, loginAsAdmin } from "./helpers";

/**
 * Cross-role visual parity captures (shared DashboardShell): Student
 * dashboard desktop/mobile/light and Admin Overview in dark mode, all on
 * the disposable synthetic dataset. Screenshots land in
 * tests/browser/screenshots/ (gitignored) beside the a11y-visual captures.
 */
test("visual compare: student shell and admin dark mode", async ({ page, browser }) => {
  const shotDir = path.join(__dirname, "screenshots");
  mkdirSync(shotDir, { recursive: true });

  // Admin Overview in dark mode (shared shell top bar + sidebar).
  await loginAsAdmin(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: /Good (morning|afternoon|evening)/ })).toBeVisible();
  await page.screenshot({ path: path.join(shotDir, "shell-admin-dark-desktop.png") });
  await page.emulateMedia({ colorScheme: "light" });

  // Student dashboard in a fresh context (synthetic student session).
  const studentContext = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  });
  try {
    const studentPage = await studentContext.newPage();
    await loginAs(studentPage, PHASE5_EMAILS.student1);
    await studentPage.goto("/student");
    await expect(studentPage.getByRole("heading", { name: /Good (morning|afternoon|evening)/ })).toBeVisible();
    await studentPage.screenshot({
      path: path.join(shotDir, "shell-student-desktop.png"),
    });

    await studentPage.setViewportSize({ width: 412, height: 915 });
    await studentPage.goto("/student");
    await studentPage.screenshot({
      path: path.join(shotDir, "shell-student-mobile.png"),
    });
  } finally {
    await studentContext.close();
  }
});
