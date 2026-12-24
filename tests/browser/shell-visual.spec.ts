import { mkdirSync } from "node:fs";
import path from "node:path";

import AxeBuilder from "@axe-core/playwright";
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

    // Day-planner: Summary region holds the three stats; the due pill is
    // independent and rendered only when there is something due.
    const summary = studentPage.getByRole("region", { name: "Summary" });
    // Exact text: the canon phone stat strip repeats these labels inside
    // one sentence (PR #6), so substring locators strict-match both.
    await expect(summary.getByText("Subjects enrolled", { exact: true })).toBeVisible();
    // PR #6 expanded the other two stat labels.
    await expect(summary.getByText("Lessons completed (all terms)", { exact: true })).toBeVisible();
    await expect(summary.getByText("Average completion across subjects this term", { exact: true })).toBeVisible();

    // Exactly one continue state present: Resume link, caught-up panel, or no subjects.
    // (Seed-dependent branch: with the current Phase5 seed this exercises the
    // caught-up state; Resume/due>0 branches need seed data with lessons/deadlines.)
    const continueStateCount =
      (await studentPage.getByRole("link", { name: /Resume lesson/ }).count()) +
      (await studentPage.getByText(/nothing new to resume this term/i).count()) +
      (await studentPage.getByText("No subjects yet").count());
    expect(continueStateCount, "exactly one continue state").toBe(1);

    // Due pill (header) renders only when something is due; when present it
    // must link to the calendar. (Due count is seed-dependent.)
    const duePill = studentPage.getByRole("link", { name: /\d+ due in the next 7 days/i });
    if ((await duePill.count()) > 0) {
      await expect(duePill).toBeVisible();
      await expect(duePill).toHaveAttribute("href", "/student/calendar");
    }

    // Subject cards show a text status label when subjects exist.
    if ((await studentPage.getByRole("heading", { name: "Your subjects" }).count()) > 0) {
      await expect(
        studentPage.getByText(/Not started|In progress|Term complete/).first(),
      ).toBeVisible();
    }

    // Axe: no serious/critical violations on /student (same tags as a11y-visual.spec.ts).
    const results = await new AxeBuilder({ page: studentPage })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      results.violations.filter((v) => v.impact === "serious" || v.impact === "critical"),
    ).toEqual([]);

    // No page-level horizontal overflow at desktop width.
    const overflow = await studentPage.evaluate(() => {
      const el = document.scrollingElement;
      return el ? { scrollWidth: el.scrollWidth, clientWidth: el.clientWidth } : null;
    });
    if (overflow) {
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);
    }

    // Search no-results panel (new behaviour; fails against the old plain paragraph).
    // EmptyTitle renders a div (existing primitive pattern), so assert by text.
    await studentPage.goto("/student?q=zzz-no-match");
    await expect(studentPage.getByText(/No subjects match/).first()).toBeVisible();
    // PR #6: SubjectExplorer's clear controls are buttons (instant
    // client filtering), not links.
    await expect(studentPage.getByRole("button", { name: /Clear search/ }).first()).toBeVisible();
    await studentPage.goto("/student");

    await studentPage.screenshot({
      path: path.join(shotDir, "shell-student-desktop.png"),
    });

    await studentPage.setViewportSize({ width: 412, height: 915 });
    await studentPage.goto("/student");
    await expect(
      studentPage.getByRole("heading", { name: /Good (morning|afternoon|evening)/ }),
    ).toBeVisible({ timeout: 15_000 });
    // Yellow Signs shell (2026-12-16): no sidebar/toggle for students;
    // destinations are always visible in the bottom bar. Search was
    // distilled out of the sign bar into the dashboard subjects header
    // (2026-12-16 distill) — still on this page, below the summary.
    await expect(
      studentPage.getByRole("button", { name: /toggle sidebar/i }),
    ).toHaveCount(0);
    // Exact: PR #6's DuePanel also links "View all deadlines" on this page.
    await expect(studentPage.getByRole("link", { name: "Deadlines", exact: true })).toBeVisible();
    await expect(studentPage.getByLabel("Search your enrolled subjects")).toBeVisible();
    await studentPage.waitForLoadState("networkidle").catch(() => undefined);
    await studentPage.screenshot({
      path: path.join(shotDir, "shell-student-mobile.png"),
    });

    // Within the same student session (no second sign-in — repeated API
    // sign-ins rate-limit): the single account menu button holds
    // Settings + Sign out (distill, 2026-12-16); Settings keeps the
    // student sign-bar shell and the Student account label, Back link gone.
    await studentPage.setViewportSize({ width: 1280, height: 800 });
    await expect(
      studentPage.getByRole("banner").getByLabel("Search your enrolled subjects"),
    ).toHaveCount(0);
    await studentPage.getByRole("button", { name: /account menu/ }).click();
    await expect(studentPage.getByRole("menuitem", { name: "Settings" })).toBeVisible();
    await expect(studentPage.getByRole("menuitem", { name: "Sign out" })).toBeVisible();
    await studentPage.getByRole("menuitem", { name: "Settings" }).click();
    await expect(studentPage.getByRole("heading", { name: "Settings" })).toBeVisible();
    // PR #6 renamed the student nav item "Subjects" -> "Browse subjects";
    // the workspace footer carries the same label, so pin exact + first.
    await expect(
      studentPage.getByRole("link", { name: "Browse subjects", exact: true }).first(),
    ).toBeVisible();
    // Canon shell (PR #6): the role label lives in the account-menu
    // button (rail footer on desktop; the mobile banner header is
    // lg:hidden at this width), so assert on the button's text instead
    // of a banner-scoped exact "Student" span.
    await expect(
      studentPage.getByRole("button", { name: /account menu/ }).first(),
    ).toContainText("Student");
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
