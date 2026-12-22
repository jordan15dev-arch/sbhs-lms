import { mkdirSync } from "node:fs";
import path from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { apiSignIn } from "./helpers";
import { PHASE5_EMAILS } from "./env-shared";

test("grade template, provisioned teachers, automatic enrollment, transfer and reversal", async ({ page, browser }) => {
  test.setTimeout(240_000);
  const student = await browser.newPage({ storageState: { cookies: [], origins: [] }, viewport: { width: 390, height: 844 } });
  const teacher = await browser.newPage({ storageState: { cookies: [], origins: [] } });
  page.on("dialog", dialog => dialog.accept());
  student.on("dialog", dialog => dialog.accept());
  const form = (label: string) => page.locator("form").filter({ has: page.getByRole("button", { name: label, exact: true }) });
  const click = (label: string) => page.getByRole("button", { name: label, exact: true }).click();
  const settings = () => page.getByText("Grade levels and subject templates", { exact: true }).click();
  const visit = async (path: string) => {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
  };
  try {
    await apiSignIn(student.context(), PHASE5_EMAILS.student1);
    await apiSignIn(teacher.context(), PHASE5_EMAILS.teacher);
    for (const actor of [student, teacher]) {
      await actor.goto("/admin/sections");
      await expect(actor).not.toHaveURL(/\/admin\/sections/);
    }
    await teacher.goto("/student/sections");
    await expect(teacher).not.toHaveURL(/\/student\/sections/);
    await visit("/admin/sections");
    await settings();
    const grade = form("Add grade");
    await grade.getByLabel("Grade name").fill("Grade 11");
    await grade.getByLabel("Permanent code").fill("GRADE_11");
    await grade.getByLabel("Order").fill("11");
    await click("Add grade");
    await expect(page.getByText(/Grade 11 · 0 defaults/)).toBeVisible();
    await visit("/admin/subjects");
    await page.locator("summary").filter({ hasText: "Subject definitions" }).click();
    const definition = form("Add definition");
    await definition.getByLabel("Subject title").fill("Section Algebra");
    await definition.getByLabel("Grade").selectOption({ label: "Grade 11" });
    await click("Add definition");
    await expect(page.locator("summary").filter({ hasText: "Section Algebra" })).toBeVisible();
    await visit("/admin/sections");
    await settings();
    await page.getByText(/Grade 11 · 0 defaults/).click();
    await page.getByLabel("Section Algebra").check();
    await click("Save template");
    await expect(page.getByText(/Grade 11 · 1 defaults/)).toBeVisible();
    await page.getByText("New section", { exact: true }).click();
    for (const name of ["Orchid", "Jasmine"]) {
      const create = form("Preview section");
      await create.getByLabel("Section name").fill(name);
      await create.getByLabel("Grade").selectOption({ label: "Grade 11" });
      await create.getByLabel("Academic year").fill("2026-2027");
      await click("Preview section");
      const preview = page.getByRole("region", { name: "Section creation preview" });
      await expect(preview).toBeVisible();
      await expect(preview).toContainText("Section Algebra");
      await click("Confirm creation");
      await expect(page.getByRole("link", { name: new RegExp(name) })).toBeVisible();
    }
    for (const name of ["Orchid", "Jasmine"]) {
      await visit("/admin/sections");
      await page.getByRole("link", { name: new RegExp(name) }).click();
      await expect(page.getByText("Section Algebra · Unassigned · Draft")).toBeVisible();
      await page.getByRole("link", { name: `Subjects for ${name}` }).click();
      const row = page.locator("article").filter({ hasText: "Section Algebra" });
      await row.getByRole("combobox").selectOption(name === "Orchid" ? "phase5-teacher" : "phase5-teacher2");
      await click("Assign teacher");
      await click("Confirm assignment");
      await expect(row.getByRole("button", { name: "Publish", exact: true })).toBeVisible();
      if (name === "Jasmine") {
        await click("Publish");
        await expect(row.getByRole("button", { name: "Unpublish" })).toBeVisible();
      }
    }
    for (const name of ["Orchid", "Jasmine"]) {
      await student.goto("/student/sections");
      await student.waitForLoadState("networkidle");
      const card = student.locator("article").filter({ hasText: name });
      if (name === "Orchid") await expect(card).not.toContainText("Algebra");
      else await expect(card).toContainText("Phase5 Teacher Two");
      await expect.poll(() => student.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await card.getByRole("button", { name: name === "Orchid" ? "Request section" : "Request transfer" }).click();
      await expect(student.getByText(`Waiting for approval: ${name}`, { exact: false })).toBeVisible();
      await visit("/admin/reviews?queue=sections");
      if (name === "Orchid") {
        await click("Reject");
        await expect(page.getByText("No pending section requests")).toBeVisible();
        await student.reload();
        await card.getByRole("button", { name: "Request again" }).click();
        await expect(student.getByText("Waiting for approval: Orchid", { exact: false })).toBeVisible();
        await visit("/admin/reviews?queue=sections");
      }
      await expect(page.getByText(name === "Orchid" ? /Skip: unpublished/ : /— Revoke/)).toBeVisible();
      await click("Approve section");
      await expect(page.getByText("No pending section requests")).toBeVisible();
      if (name === "Orchid") {
        await visit("/admin/subjects");
        const row = page.locator("article").filter({ hasText: "Orchid" });
        await row.getByRole("button", { name: "Publish", exact: true }).click();
        await expect(row.getByRole("button", { name: "Unpublish" })).toBeVisible();
      }
      await student.goto("/student/subjects?grade=GRADE_11");
      await expect(student.locator("article").filter({ hasText: name })).toContainText("Enrolled");
      if (name === "Jasmine") await expect(student.locator("article").filter({ hasText: "Orchid" })).toContainText("Access ended");
    }
    await visit("/admin/reviews?queue=sections&status=APPROVED");
    await page.getByLabel("Reason for reversal").fill("Incorrect section");
    await click("Reverse approval");
    await expect(page.getByRole("button", { name: "Reverse approval" })).toHaveCount(0);
    await student.goto("/student/sections");
    await expect(student.getByText("No section assigned")).toBeVisible();
  } finally {
    await student.close();
    await teacher.close();
  }
});

test("academic year setup: read-only preview, generation, idempotent re-run, manual Section 21, search", async ({ page }) => {
  test.setTimeout(300_000);
  page.on("dialog", dialog => dialog.accept());
  const form = (label: string) => page.locator("form").filter({ has: page.getByRole("button", { name: label, exact: true }) });
  const click = (label: string) => page.getByRole("button", { name: label, exact: true }).click();
  const visit = async (path: string) => {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
  };
  try {
    await apiSignIn(page.context(), PHASE5_EMAILS.admin);
    await visit("/admin/sections");
    await page.getByText("Set up academic year", { exact: true }).click();
    const setup = form("Preview setup");
    await setup.getByLabel("Academic year").fill("2028-2029");
    await click("Preview setup");
    const preview = page.getByRole("region", { name: "Academic year setup preview" });
    await expect(preview).toBeVisible();
    await expect(preview).toContainText("Grade 10");
    await expect(preview).toContainText("8 subjects per section");
    await expect(preview).toContainText("20 to create");
    // Preview alone created nothing.
    await visit("/admin/sections?year=2028-2029&grade=grade_10");
    await expect(page.getByText("0 sections shown")).toBeVisible();

    await page.getByText("Set up academic year", { exact: true }).click();
    await form("Preview setup").getByLabel("Academic year").fill("2028-2029");
    await click("Preview setup");
    await click("Generate sections");
    await expect(page.getByText(/2028-2029 setup finished/)).toBeVisible({ timeout: 180_000 });
    await visit("/admin/sections?year=2028-2029&grade=grade_10");
    await expect(page.getByText("20 sections shown")).toBeVisible();
    await expect(page.getByRole("link", { name: /Section 20/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /1 · Section 1 0 students/ })).toBeVisible();

    // Repeated confirmation is a no-op (idempotent): preview now plans zero.
    await page.getByText("Set up academic year", { exact: true }).click();
    await form("Preview setup").getByLabel("Academic year").fill("2028-2029");
    await click("Preview setup");
    await expect(page.getByText(/0 sections · 0 draft subjects to create/)).toBeVisible();
    await click("Generate sections");
    await expect(page.getByText(/2028-2029 setup finished/)).toBeVisible({ timeout: 180_000 });
    await visit("/admin/sections?year=2028-2029&grade=grade_10");
    await expect(page.getByText("20 sections shown")).toBeVisible();

    // Search narrows the list.
    await page.getByLabel("Search").fill("Section 20");
    await click("Filter");
    await expect(page.getByText("1 section shown")).toBeVisible();

    // Manual creation past the defaults: suggested 21 + adviser + preview.
    await visit("/admin/sections");
    await page.getByText("New section", { exact: true }).click();
    const create = form("Preview section");
    await create.getByLabel("Grade").selectOption({ label: "Grade 10" });
    await create.getByLabel("Academic year").fill("2028-2029");
    await create.getByLabel("Section adviser").selectOption("phase5-teacher");
    await click("Preview section");
    const manualPreview = page.getByRole("region", { name: "Section creation preview" });
    await expect(manualPreview).toContainText("Section 21");
    await expect(manualPreview).toContainText("Section number: 21");
    await expect(manualPreview).toContainText("Mathematics 10");
    await click("Confirm creation");
    await expect(page.getByText(/Section 21 created with 8 draft offerings/)).toBeVisible({ timeout: 30_000 });
    await visit("/admin/sections?year=2028-2029&grade=grade_10");
    await expect(page.getByText("21 sections shown")).toBeVisible();
    await page.getByRole("link", { name: /Section 21/ }).click();
    await expect(page.getByText(/Adviser:/)).toContainText("Phase5 Teacher");

    // Subjects pagination at scale: 50 per page, deterministic paging.
    await visit("/admin/subjects?year=2028-2029");
    await expect(page.getByText(/subjects · Page 1 of \d+/)).toBeVisible();
    await expect(page.locator("section[aria-label='All subjects'] article")).toHaveCount(50);
    await page.getByRole("link", { name: "Next page" }).click();
    await page.waitForLoadState("networkidle");
    await expect(page.getByText(/subjects · Page 2 of \d+/)).toBeVisible();
    await expect(page.locator("section[aria-label='All subjects'] article")).toHaveCount(50);

    // Mobile layout: no horizontal overflow on the sections list.
    await page.setViewportSize({ width: 390, height: 844 });
    await visit("/admin/sections?year=2028-2029");
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally {
    await page.close().catch(() => undefined);
  }
});

test("student sections redesign: numeric order, filters, pagination, adviser, counts, axe, responsive", async ({ browser }) => {
  test.setTimeout(240_000);
  // Runs after the provisioning test above in this file: 2028-2029 Grade 10
  // has Sections 1–21, with Section 21 advised by Phase5 Teacher.
  const studentContext = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    viewport: { width: 1280, height: 900 }
  });
  const student = await studentContext.newPage();
  student.on("dialog", dialog => dialog.accept());
  const visit = async (url: string) => {
    await student.goto(url);
    await student.waitForLoadState("networkidle");
  };
  const shotDir = path.join(__dirname, "screenshots");
  mkdirSync(shotDir, { recursive: true });
  try {
    await apiSignIn(student.context(), PHASE5_EMAILS.student1);

    // Numeric ordering across the paged grid: 2 before 10, 20 last on page 1.
    await visit("/student/sections?year=2028-2029&grade=GRADE_10");
    const cards = student.locator("article");
    await expect(cards).toHaveCount(20);
    await expect(student.getByText(/21 sections · Page 1 of 2/)).toBeVisible();
    const names = (await cards.locator("h2").allTextContents()).map(text => text.trim());
    const orderOf = (name: string) => names.indexOf(name);
    expect(orderOf("Section 1")).toBe(0);
    expect(orderOf("Section 2")).toBeLessThan(orderOf("Section 10"));
    expect(orderOf("Section 10")).toBeLessThan(orderOf("Section 20"));
    expect(orderOf("Section 20")).toBe(19);
    await expect(student.getByRole("navigation", { name: "Sections pagination" })).toBeVisible();

    // Page 2 holds Section 21 with its adviser and published-subject count.
    await student.getByRole("link", { name: "Next page" }).click();
    await student.waitForLoadState("networkidle");
    const last = student.locator("article").filter({ hasText: "Section 21" });
    await expect(last).toHaveCount(1);
    await expect(last).toContainText("Adviser: Phase5 Teacher");
    await expect(last).toContainText("No published subjects yet.");
    await expect(student.getByText(/21 sections · Page 2 of 2/)).toBeVisible();

    // Search narrows to the named section; clearing it keeps the filters.
    await student.getByLabel("Search sections").fill("Section 21");
    await student.getByRole("button", { name: "Search", exact: true }).click();
    await student.waitForLoadState("networkidle");
    await expect(student.locator("article")).toHaveCount(1);
    await expect(student.getByText(/1 section · Page 1 of 1/)).toBeVisible();
    await student.getByRole("link", { name: "Clear search" }).click();
    await student.waitForLoadState("networkidle");
    await expect(student).toHaveURL(/year=2028-2029/);
    await expect(student).not.toHaveURL(/q=/);
    await expect(student.locator("article")).toHaveCount(20);

    // Year and grade chip selectors drive the same server-side filters.
    await visit("/student/sections");
    await student.getByRole("navigation", { name: "Filter by academic year" })
      .getByRole("link", { name: "2028-2029" }).click();
    await student.waitForLoadState("networkidle");
    await expect(student).toHaveURL(/year=2028-2029/);
    await expect(student.getByText(/sections · Page 1 of/)).toBeVisible();
    await student.getByRole("navigation", { name: "Filter by grade level" })
      .getByRole("link", { name: /Grade 10/ }).click();
    await student.waitForLoadState("networkidle");
    await expect(student).toHaveURL(/grade=GRADE_10/);
    await expect(student.getByText(/21 sections · Page 1 of 2/)).toBeVisible();

    // Published-subject list is expandable: count on the summary, subjects inside.
    await visit("/student/sections?year=2026-2027&grade=GRADE_11");
    const jasmine = student.locator("article").filter({ hasText: "Jasmine" });
    await expect(jasmine.getByText("1 published subject", { exact: true })).toBeVisible();
    await jasmine.locator("summary").click();
    await expect(jasmine).toContainText("Section Algebra");
    await expect(jasmine).toContainText("Phase5 Teacher Two");

    await visit("/student/sections?year=2028-2029&grade=GRADE_10");
    // Accessibility: no serious/critical axe violations; desktop preview shot.
    const results = await new AxeBuilder({ page: student })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    const blocking = results.violations.filter(v => v.impact === "serious" || v.impact === "critical");
    expect(
      blocking.map(v => `${v.id}: ${v.nodes.length} node(s)`),
      "student sections serious/critical axe violations"
    ).toEqual([]);
    await student.screenshot({ path: path.join(shotDir, "student-sections-desktop.png"), fullPage: true });

    // Responsive: phone width keeps one column with no horizontal overflow.
    await student.setViewportSize({ width: 390, height: 844 });
    await visit("/student/sections?year=2028-2029&grade=GRADE_10");
    await expect(student.locator("article")).toHaveCount(20);
    await expect.poll(() => student.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await student.screenshot({ path: path.join(shotDir, "student-sections-mobile.png"), fullPage: true });
  } finally {
    await student.close();
    await studentContext.close();
  }
});
