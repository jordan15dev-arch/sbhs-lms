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
      const create = form("Create section");
      await create.getByLabel("Section name").fill(name);
      await create.getByLabel("Grade").selectOption({ label: "Grade 11" });
      await create.getByLabel("Academic year").fill("2026-2027");
      await click("Create section");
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
