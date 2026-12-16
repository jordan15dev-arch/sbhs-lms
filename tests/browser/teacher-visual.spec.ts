import { mkdirSync } from "node:fs";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { PHASE5_EMAILS } from "./env-shared";
import { apiSignIn, loginAsAdmin } from "./helpers";

/**
 * Teacher Yellow Signs alignment captures (2026-12-16): dashboard, term,
 * module, lesson, and assessment pages at desktop width, the dashboard at
 * phone width and in dark mode, plus Academic Oversight (admin read-only)
 * on the term page. Screenshots land in tests/browser/screenshots/
 * (gitignored) as teacher-sign-*.png; run before/after each alignment
 * stage to compare. Assertions are design-agnostic (headings/key copy) so
 * the same spec proves structure before and after the restyle.
 */
const PAGES = [
  {
    name: "teacher-sign-term-desktop",
    path: "/teacher/subjects/phase5-subject-published/terms/PRELIM",
    text: "Grading weights",
  },
  {
    name: "teacher-sign-module-desktop",
    path: "/teacher/modules/phase5-module-prelim-1",
    text: "Module details",
  },
  {
    name: "teacher-sign-lesson-desktop",
    path: "/teacher/lessons/phase5-lesson-prelim-1",
    text: "Lesson details",
  },
  {
    name: "teacher-sign-assessment-desktop",
    path: "/teacher/assessments/phase5-assessment-prelim-1",
    text: "Submissions",
  },
] as const;

test("teacher visual compare: sign alignment captures", async ({ browser }) => {
  const shotDir = path.join(__dirname, "screenshots");
  mkdirSync(shotDir, { recursive: true });

  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  });
  try {
    await apiSignIn(context, PHASE5_EMAILS.teacher);
    const page = await context.newPage();

    await page.goto("/teacher");
    await expect(
      page.getByRole("heading", { name: /Good (morning|afternoon|evening)/ }),
    ).toBeVisible();
    await expect(page.getByText("Awaiting grading").first()).toBeVisible();
    await page.screenshot({ path: path.join(shotDir, "teacher-sign-dashboard-desktop.png") });

    for (const target of PAGES) {
      await page.goto(target.path);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      await expect(page.getByText(target.text).first()).toBeVisible();
      await page.screenshot({ path: path.join(shotDir, `${target.name}.png`) });
    }

    // Curriculum panel (Junior High workflow) expanded state on the term page.
    await page.goto("/teacher/subjects/phase5-subject-published/terms/PRELIM");
    await expect(page.getByText("Grading weights")).toBeVisible();
    const summary = page.locator("summary").first();
    if (await summary.count()) {
      await summary.click().catch(() => undefined);
    }
    await page.screenshot({
      path: path.join(shotDir, "teacher-sign-curriculum-desktop.png"),
    });

    // Phone width: sidebar becomes a sheet; page must not overflow.
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto("/teacher");
    await expect(
      page.getByRole("heading", { name: /Good (morning|afternoon|evening)/ }),
    ).toBeVisible({ timeout: 15_000 });
    const overflow = await page.evaluate(() => {
      const el = document.scrollingElement;
      return el ? { scrollWidth: el.scrollWidth, clientWidth: el.clientWidth } : null;
    });
    if (overflow) {
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);
    }
    await page.screenshot({ path: path.join(shotDir, "teacher-sign-dashboard-mobile.png") });
  } finally {
    await context.close();
  }

  // Dark-mode dashboard in a fresh dark context.
  const darkContext = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    colorScheme: "dark",
  });
  try {
    await apiSignIn(darkContext, PHASE5_EMAILS.teacher);
    const darkPage = await darkContext.newPage();
    await darkPage.goto("/teacher");
    await expect(
      darkPage.getByRole("heading", { name: /Good (morning|afternoon|evening)/ }),
    ).toBeVisible();
    await darkPage.screenshot({
      path: path.join(shotDir, "teacher-sign-dashboard-dark.png"),
    });
  } finally {
    await darkContext.close();
  }
});

test("teacher visual compare: academic oversight is read-only", async ({ page }) => {
  const shotDir = path.join(__dirname, "screenshots");
  mkdirSync(shotDir, { recursive: true });

  await loginAsAdmin(page);
  await page.goto("/teacher/subjects/phase5-subject-published/terms/PRELIM");
  await expect(page.getByRole("heading", { name: "Phase5 Science 10" })).toBeVisible();
  await expect(
    page.getByText("Finalization is limited to the assigned teacher"),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /finalize/i })).toHaveCount(0);
  await page.screenshot({
    path: path.join(shotDir, "teacher-sign-oversight-term-desktop.png"),
  });
});
