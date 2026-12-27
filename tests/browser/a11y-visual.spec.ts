import { mkdirSync } from "node:fs";
import path from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { PHASE5_EMAILS } from "./env-shared";
import { loginAsAdmin } from "./helpers";

const PAGES = [
  { name: "student-browse", path: "/student/subjects" },
  { name: "settings-account", path: "/settings/account" },
  { name: "teacher-overview", path: "/teacher" },
  { name: "teacher-term", path: "/teacher/subjects/phase5-subject-published/terms/PRELIM" },
  { name: "overview", path: "/admin" },
  { name: "reviews", path: "/admin/reviews" },
  { name: "users", path: "/admin/users" },
  { name: "subjects", path: "/admin/subjects" },
  { name: "history", path: "/admin/history" },
] as const;

test("admin pages: axe scan, screenshots, no page-level horizontal overflow", async ({ page }, testInfo) => {
  await loginAsAdmin(page);
  const shotDir = path.join(__dirname, "screenshots");
  mkdirSync(shotDir, { recursive: true });

  for (const target of PAGES) {
    await page.goto(target.path);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();

    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    const blocking = results.violations.filter(
      (violation) => violation.impact === "serious" || violation.impact === "critical"
    );
    expect(
      blocking.map(v => ({
        rule: v.id,
        // Keep selectors and measured contrast for intermittent failures.
        nodes: v.nodes.map(({ target, failureSummary }) => ({ target, failureSummary }))
      })),
      `${target.name} serious/critical axe violations`
    ).toEqual([]);

    const overflow = await page.evaluate(() => {
      const el = document.scrollingElement;
      return el ? { scrollWidth: el.scrollWidth, clientWidth: el.clientWidth } : null;
    });
    if (overflow) {
      expect(overflow.scrollWidth, `${target.name} page horizontal overflow`).toBeLessThanOrEqual(
        overflow.clientWidth + 1
      );
    }

    await page.screenshot({ path: path.join(shotDir, `${testInfo.project.name}-${target.name}.png`) });
  }
});

test("primary controls meet the 24px minimum target size", async ({ page }, testInfo) => {
  await loginAsAdmin(page);
  const sectionLink = page.getByRole("link", { name: /Users/ }).first();
  if (testInfo.project.name === "mobile") {
    // The section nav lives in the sidebar sheet on narrow viewports;
    // open it from the top-bar trigger before measuring.
    await page.getByRole("button", { name: /toggle sidebar/i }).click();
    await expect(sectionLink).toBeVisible({ timeout: 15_000 });
  }
  const sectionBox = await sectionLink.boundingBox();
  expect(sectionBox?.height).toBeGreaterThanOrEqual(24);

  const pagerNext = page.getByRole("link", { name: "Next" });
  if (await pagerNext.isVisible()) {
    const pagerBox = await pagerNext.boundingBox();
    expect(pagerBox?.height).toBeGreaterThanOrEqual(24);
  }

  await page.goto("/admin/users");
  await page.getByLabel(/search by email/i).fill(PHASE5_EMAILS.student1);
  const manage = page.getByRole("button", { name: /Manage Phase5 Student One/ });
  await expect(manage).toBeVisible({ timeout: 15_000 });
  const manageBox = await manage.boundingBox();
  expect(manageBox?.height).toBeGreaterThanOrEqual(24);
  expect(manageBox?.width).toBeGreaterThanOrEqual(24);
  // The Actions column is sticky: Manage stays inside the viewport without
  // sideways scrolling on narrow screens (critique F3 regression check).
  const viewport = page.viewportSize();
  if (viewport && manageBox) {
    expect(manageBox.x + manageBox.width).toBeLessThanOrEqual(viewport.width + 1);
  }
  if (testInfo.project.name === "mobile") {
    // Role is hidden as a column below md; the badge under the email must
    // carry it instead (critique F18).
    const row = page.locator("tr", { hasText: PHASE5_EMAILS.student1 });
    await expect(row.getByText("Student", { exact: true }).first()).toBeVisible();
  }
});

test("200% zoom simulation keeps toolbar and controls usable", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "zoom simulation is desktop-project only");
  await loginAsAdmin(page);
  // 640 CSS px wide at desktop physical size simulates 200% browser zoom.
  await page.setViewportSize({ width: 640, height: 400 });
  await page.goto("/admin/reviews");
  await expect(page.getByRole("heading", { name: "Reviews" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Teacher requests/ })).toBeVisible();
  const overflow = await page.evaluate(() => {
    const el = document.scrollingElement;
    return el ? { scrollWidth: el.scrollWidth, clientWidth: el.clientWidth } : null;
  });
  expect(overflow?.scrollWidth).toBeLessThanOrEqual((overflow?.clientWidth ?? 0) + 1);
});

test("keyboard alone reaches a Manage button on Users", async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto("/admin/users");
  await expect(page.getByRole("heading", { name: "Users" })).toBeVisible();

  let reachedManage = false;
  for (let i = 0; i < 90 && !reachedManage; i += 1) {
    await page.keyboard.press("Tab");
    const label = await page.evaluate(() => {
      const el = document.activeElement;
      return `${el?.getAttribute("aria-label") ?? ""} ${el?.textContent ?? ""}`.trim();
    });
    reachedManage = label.startsWith("Manage");
  }
  expect(reachedManage, "a Manage button should be reachable by Tab alone").toBe(true);
});

test("manage focus return holds under reduced motion and CPU throttling", async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto("/admin/users");
  await page.getByRole("textbox", { name: "Search by email", exact: true }).fill(PHASE5_EMAILS.student2);
  const manage = page.getByRole("button", { name: /Manage Phase5 Student Two/ });
  await expect(manage).toBeVisible({ timeout: 15_000 });

  await page.emulateMedia({ reducedMotion: "reduce" });
  await manage.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  await expect(manage).toBeFocused({ timeout: 15_000 });

  // Slow-CPU probe: 4x throttling stretches dialog exit; the 150ms focus
  // timer must still land on the correct Manage button.
  const client = await page.context().newCDPSession(page);
  await client.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  try {
    await manage.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
    await expect(manage).toBeFocused({ timeout: 20_000 });
  } finally {
    await client.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  }
});
