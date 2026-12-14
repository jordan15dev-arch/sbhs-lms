import { mkdirSync } from "node:fs";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { PHASE5_BASE_URL, PHASE5_EMAILS, loadPhase5Runtime } from "./env-shared";
import { apiSignIn, loginAsAdmin } from "./helpers";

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

  // Account Settings inside the role-matched shell (admin session).
  await page.goto("/settings/account");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await page.screenshot({ path: path.join(shotDir, "shell-settings-desktop.png") });

  // Student dashboard in a fresh context (synthetic student session via
  // the API sign-in the harness itself uses — a second UI login in the
  // same run trips Better Auth rate limiting, observed 2026-12-14).
  const studentContext = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  });
  try {
    const runtime = loadPhase5Runtime();
    const loginResponse = await studentContext.request.post(
      `${PHASE5_BASE_URL}/api/auth/sign-in/email`,
      {
        data: { email: PHASE5_EMAILS.student1, password: runtime.password },
        headers: { origin: PHASE5_BASE_URL },
      },
    );
    expect(loginResponse.status(), "student API sign-in").toBe(200);
    const studentPage = await studentContext.newPage();
    await studentPage.goto("/student");
    await expect(studentPage.getByRole("heading", { name: /Good (morning|afternoon|evening)/ })).toBeVisible();
    await studentPage.screenshot({
      path: path.join(shotDir, "shell-student-desktop.png"),
    });

    await studentPage.setViewportSize({ width: 412, height: 915 });
    await studentPage.goto("/student");
    await expect(
      studentPage.getByRole("heading", { name: /Good (morning|afternoon|evening)/ }),
    ).toBeVisible({ timeout: 15_000 });
    await studentPage.waitForLoadState("networkidle").catch(() => undefined);
    await studentPage.screenshot({
      path: path.join(shotDir, "shell-student-mobile.png"),
    });

    // Phase A/B unification within the same student session (no second
    // sign-in — repeated API sign-ins rate-limit): Settings keeps the
    // Workspace sidebar and the Student account label, Back link gone.
    await studentPage.setViewportSize({ width: 1280, height: 800 });
    await studentPage.goto("/settings/account");
    await expect(studentPage.getByRole("heading", { name: "Settings" })).toBeVisible();
    await expect(
      studentPage.getByRole("link", { name: /Browse subjects/ }).first(),
    ).toBeVisible();
    await expect(studentPage.getByText("Student", { exact: true })).toBeVisible();
    await expect(
      studentPage.getByRole("link", { name: "Back to your student overview" }),
    ).toHaveCount(0);
  } finally {
    await studentContext.close();
  }

  // Teacher Overview in dark mode (shared shell, subject sidebar nav).
  const teacherContext = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    colorScheme: "dark",
  });
  try {
    await apiSignIn(teacherContext, PHASE5_EMAILS.teacher);
    const teacherPage = await teacherContext.newPage();
    await teacherPage.goto("/teacher");
    await expect(
      teacherPage.getByRole("heading", { name: /Good (morning|afternoon|evening)/ }),
    ).toBeVisible();
    await teacherPage.screenshot({
      path: path.join(shotDir, "shell-teacher-dark-desktop.png"),
    });
  } finally {
    await teacherContext.close();
  }
});
