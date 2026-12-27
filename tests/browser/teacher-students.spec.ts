import { mkdirSync } from "node:fs";
import path from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

import {
  PHASE5_EMAILS,
  assertDisposableDatabaseUrl,
  loadPhase5Runtime
} from "./env-shared";
import { apiSignIn, loginAsAdmin } from "./helpers";

/**
 * Teacher Students list (TST-01/02 surface): canon shell, sidebar
 * integration, prominent section chips (incl. Unassigned), search/filter/
 * sort/pagination, status chips for all four enrollment statuses, awaiting
 * counts without grading links, detail name links, admin Academic
 * Oversight, student denial.
 * Fixture rows are synthetic phase5-ts-* inserts on the disposable DB,
 * removed in afterAll so shared-state specs see the seeded baseline again.
 */
async function exec(sql: string, params: unknown[] = []) {
  const runtime = loadPhase5Runtime();
  assertDisposableDatabaseUrl(runtime.databaseUrl);
  const client = new Client({ connectionString: runtime.databaseUrl });
  await client.connect();
  try {
    await client.query(sql, params);
  } finally {
    await client.end();
  }
}

const TS_USERS = [
  ["phase5-ts-a", "TS Ada Approved"],
  ["phase5-ts-b", "TS Ben Pending"],
  ["phase5-ts-c", "TS Cora Rejected"],
  ["phase5-ts-d", "TS Dana Revoked"],
  ["phase5-ts-e", "TS Eli Transfer"]
] as const;

async function seedTeacherStudentsFixture() {
  const now = new Date();
  for (const [id, name] of TS_USERS) {
    await exec(
      `INSERT INTO "User" (id, name, email, "emailVerified", role, username, "createdAt", "updatedAt")
       VALUES ($1, $2, $3, true, 'student', $4, $5, $5)`,
      [id, name, `${id}@phase5.test`, id.replaceAll("-", "_"), now]
    );
  }
  await exec(
    `INSERT INTO "Subject" (id, title, description, published, "teacherId", "subjectDefinitionId", "academicYear", "juniorHighWorkflow", "createdAt", "updatedAt")
     VALUES ('phase5-ts-other', 'TS Other Subject', 'Owned by teacher two', true, 'phase5-teacher2', 'phase5-subject-published', '2026-2027', false, $1, $1)`,
    [now]
  );
  await exec(
    `INSERT INTO "Section" (id, name, number, "gradeLevelId", "academicYear", "createdById", "createdAt", "updatedAt")
     VALUES ('phase5-ts-section', 'TS Mabini', 1, 'grade_10', '2026-2027', 'phase5-admin', $1, $1)`,
    [now]
  );
  for (const [suffix, studentId] of [["a", "phase5-ts-a"], ["e", "phase5-ts-e"]] as const) {
    await exec(
      `INSERT INTO "SectionEnrollmentRequest" (id, "studentId", "sectionId", "reviewStatus", "requestedAt", "decidedAt")
       VALUES ($1, $2, 'phase5-ts-section', 'APPROVED', $3, $3)`,
      [`phase5-ts-req-${suffix}`, studentId, now]
    );
    await exec(
      `INSERT INTO "StudentSectionMembership" (id, "studentId", "sectionId", "sourceRequestId", "assignedById", "assignedAt")
       VALUES ($1, $2, 'phase5-ts-section', $3, 'phase5-admin', $4)`,
      [`phase5-ts-mem-${suffix}`, studentId, `phase5-ts-req-${suffix}`, now]
    );
  }
  const enroll = (
    id: string,
    studentId: string,
    subjectId: string,
    status: string,
    source = "LEGACY_INDIVIDUAL",
    requestId: string | null = null
  ) =>
    exec(
      `INSERT INTO "Enrollment" (id, "studentId", "subjectId", "enrolledAt", "reviewStatus", source, "sectionRequestId")
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [id, studentId, subjectId, now, status, source, requestId]
    );
  await enroll("phase5-ts-en-a1", "phase5-ts-a", "phase5-subject-published", "APPROVED", "SECTION_APPROVAL", "phase5-ts-req-a");
  await enroll("phase5-ts-en-a2", "phase5-ts-a", "phase5-subject-draft", "APPROVED");
  await enroll("phase5-ts-en-b1", "phase5-ts-b", "phase5-subject-published", "PENDING");
  await enroll("phase5-ts-en-c1", "phase5-ts-c", "phase5-subject-published", "REJECTED");
  await enroll("phase5-ts-en-d1", "phase5-ts-d", "phase5-subject-published", "APPROVED");
  await enroll("phase5-ts-en-d2", "phase5-ts-d", "phase5-subject-draft", "REVOKED");
  await enroll("phase5-ts-en-e1", "phase5-ts-e", "phase5-subject-published", "APPROVED", "SECTION_APPROVAL", "phase5-ts-req-e");
  await enroll("phase5-ts-en-e2", "phase5-ts-e", "phase5-subject-draft", "APPROVED");
  await enroll("phase5-ts-en-e3", "phase5-ts-e", "phase5-ts-other", "APPROVED");
  await exec(
    `INSERT INTO "Submission" (id, "assessmentId", "studentId", content, status, "submittedAt", "createdAt", "updatedAt")
     VALUES ('phase5-ts-sub', 'phase5-assessment-prelim-1', 'phase5-ts-a', 'TS answer', 'SUBMITTED', $1, $1, $1)`,
    [now]
  );
}

async function cleanupTeacherStudentsFixture() {
  await exec(`DELETE FROM "Submission" WHERE id = 'phase5-ts-sub'`);
  await exec(
    `DELETE FROM "Enrollment" WHERE "studentId" = ANY($1) OR "subjectId" = 'phase5-ts-other'`,
    [TS_USERS.map(([id]) => id)]
  );
  await exec(
    `DELETE FROM "StudentSectionMembership" WHERE "studentId" = ANY($1)`,
    [TS_USERS.map(([id]) => id)]
  );
  await exec(
    `DELETE FROM "SectionEnrollmentRequest" WHERE "studentId" = ANY($1)`,
    [TS_USERS.map(([id]) => id)]
  );
  await exec(`DELETE FROM "Section" WHERE id = 'phase5-ts-section'`);
  await exec(`DELETE FROM "Subject" WHERE id = 'phase5-ts-other'`);
  await exec(`DELETE FROM "User" WHERE id = ANY($1)`, [TS_USERS.map(([id]) => id)]);
}

test.beforeAll(seedTeacherStudentsFixture);
test.afterAll(cleanupTeacherStudentsFixture);

const studentRows = (page: import("@playwright/test").Page) =>
  page.locator(`section[aria-label="Students"] > ul > li`);
const rowFor = (page: import("@playwright/test").Page, name: string) =>
  page.locator(`section[aria-label="Students"] > ul > li`, { hasText: name });

test("teacher students: roster, section chips, filters, pagination, canon responsive", async ({ browser }) => {
  test.setTimeout(240_000);
  const shotDir = path.join(__dirname, "screenshots");
  mkdirSync(shotDir, { recursive: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    await apiSignIn(context, PHASE5_EMAILS.teacher);
    const page = await context.newPage();
    await page.goto("/teacher/students");
    await expect(page.getByRole("heading", { name: "Students", exact: true })).toBeVisible();
    await expect(page.getByText("Students enrolled in the subjects you teach")).toBeVisible();

    // Sidebar integration: Students in Teaching group, current page marked.
    const navLink = page.getByRole("link", { name: "Students", exact: true }).first();
    await expect(navLink).toBeVisible();
    await expect(navLink).toHaveAttribute("aria-current", "page");

    // Seeded + fixture rows render name/email/section/statuses/awaiting.
    await expect(rowFor(page, "Phase5 Student One")).toBeVisible();
    await expect(rowFor(page, "Phase5 Student One")).toContainText(PHASE5_EMAILS.student1);
    await expect(rowFor(page, "Phase5 Student One")).toContainText("No section assigned");
    const ada = rowFor(page, "TS Ada Approved");
    await expect(ada).toBeVisible();
    await expect(ada).toContainText("TS Mabini");
    await expect(ada).toContainText("Approved");
    await expect(ada.locator("p", { hasText: "submissions awaiting grading" })).toContainText("1");
    const ben = rowFor(page, "TS Ben Pending");
    await expect(ben).toContainText("Pending");
    // Student names link to the Phase 3 detail page; awaiting counts carry
    // no grading link (grading stays on per-assessment pages).
    await expect(page.getByRole("link", { name: "TS Ada Approved", exact: true }))
      .toHaveAttribute("href", "/teacher/students/phase5-ts-a");

    // Pagination at 25/page: seeded 23 + fixture 5 teacher-visible students.
    const resultLine = page.getByText(/^\d+ students? · Page \d+ of \d+$/);
    await expect(resultLine).toBeVisible();
    await expect(resultLine).toContainText("Page 1 of 2");
    await expect(studentRows(page)).toHaveCount(25);
    await page.getByRole("link", { name: "Next page" }).click();
    await expect(page.getByText(/Page 2 of 2/)).toBeVisible();
    await expect(rowFor(page, "TS Cora Rejected")).toContainText("Rejected");
    const dana = rowFor(page, "TS Dana Revoked");
    await expect(dana).toContainText("Revoked");
    await expect(dana).toContainText("Approved");
    await page.getByRole("link", { name: "Previous page" }).click();
    await expect(page.getByText(/Page 1 of 2/)).toBeVisible();

    // Prominent section selection, including Unassigned.
    await page.getByRole("link", { name: /TS Mabini/ }).click();
    await expect(page).toHaveURL(/section=phase5-ts-section/);
    await expect(studentRows(page)).toHaveCount(2);
    await expect(rowFor(page, "TS Ada Approved")).toBeVisible();
    await expect(rowFor(page, "TS Eli Transfer")).toBeVisible();
    await page.getByRole("link", { name: "Unassigned", exact: true }).click();
    await expect(rowFor(page, "TS Ada Approved")).toHaveCount(0);
    await expect(rowFor(page, "Phase5 Student One")).toBeVisible();
    await page.getByRole("link", { name: "All sections", exact: true }).click();
    await expect(page).not.toHaveURL(/section=/);

    // Search + status/grade filters + sort, all via URL.
    await page.getByLabel("Search students").fill("TS Ada");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(page).toHaveURL(/q=TS\+Ada/);
    await expect(studentRows(page)).toHaveCount(1);
    await page.goto("/teacher/students?status=PENDING");
    await expect(rowFor(page, "TS Ben Pending")).toBeVisible();
    await expect(rowFor(page, "TS Ada Approved")).toHaveCount(0);
    await page.goto("/teacher/students?grade=" + "grade_9");
    await expect(rowFor(page, "TS Ada Approved")).toBeVisible();
    await expect(rowFor(page, "TS Ben Pending")).toHaveCount(0);
    await page.goto("/teacher/students?sort=email");
    await expect(studentRows(page).first()).toContainText("pending-student-01@phase5.test");

    // Empty state is distinct when filters match nothing.
    await page.goto("/teacher/students?q=zzz-no-match");
    await expect(page.getByText("No students match these filters")).toBeVisible();

    // Accessibility + desktop screenshot (default roster).
    await page.goto("/teacher/students");
    await expect(page.getByRole("heading", { name: "Students", exact: true })).toBeVisible();
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    const blocking = results.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical"
    );
    expect(
      blocking.map((v) => `${v.id}: ${v.nodes.length} node(s)`),
      "teacher students serious/critical axe violations"
    ).toEqual([]);
    const desktopOverflow = await page.evaluate(() => {
      const el = document.scrollingElement;
      return el ? { scrollWidth: el.scrollWidth, clientWidth: el.clientWidth } : null;
    });
    if (desktopOverflow) {
      expect(desktopOverflow.scrollWidth).toBeLessThanOrEqual(desktopOverflow.clientWidth + 1);
    }
    await page.screenshot({
      path: path.join(shotDir, "teacher-students-desktop.png"),
      fullPage: true
    });
    await page.goto("/teacher/students?q=TS");
    await expect(rowFor(page, "TS Dana Revoked")).toContainText("Revoked");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    await page.screenshot({
      path: path.join(shotDir, "teacher-students-desktop-filtered.png"),
      fullPage: true
    });

    // Mobile: sidebar sheet carries Students; layout does not overflow.
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto("/teacher/students?q=TS");
    await expect(page.getByRole("heading", { name: "Students", exact: true })).toBeVisible();
    await page.getByRole("button", { name: /toggle sidebar/i }).click();
    await expect(page.getByRole("link", { name: "Students", exact: true }).last()).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: /toggle sidebar/i })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    await page.screenshot({
      path: path.join(shotDir, "teacher-students-mobile-filtered.png"),
      fullPage: true
    });
    await page.goto("/teacher/students");
    await expect(rowFor(page, "TS Ada Approved")).toBeVisible();
    const mobile = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(mobile.violations.filter(v => v.impact === "serious" || v.impact === "critical")).toEqual([]);
    const mobileOverflow = await page.evaluate(() => {
      const el = document.scrollingElement;
      return el ? { scrollWidth: el.scrollWidth, clientWidth: el.clientWidth } : null;
    });
    if (mobileOverflow) {
      expect(mobileOverflow.scrollWidth).toBeLessThanOrEqual(mobileOverflow.clientWidth + 1);
    }
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    await page.screenshot({
      path: path.join(shotDir, "teacher-students-mobile.png"),
      fullPage: true
    });
  } finally {
    await context.close();
  }
});

test("teacher students: admin oversight is read-only and sees all subjects", async ({ page }) => {
  test.setTimeout(240_000);
  await loginAsAdmin(page);
  await page.goto("/teacher/students?q=TS");
  await expect(page.getByRole("heading", { name: "Students", exact: true })).toBeVisible();
  await expect(page.getByText("Academic Oversight", { exact: true })).toBeVisible();
  await expect(page.getByText(/read-only view of students across all subjects/)).toBeVisible();
  // Admin slice includes the other teacher's offering chip on Eli's row.
  await expect(rowFor(page, "TS Eli Transfer")).toContainText("TS Other Subject");
  await expect(page.getByRole("button", { name: /grade/i })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "TS Eli Transfer", exact: true }))
    .toHaveAttribute("href", "/teacher/students/phase5-ts-e");
});

test("teacher students: student sessions are denied server-side", async ({ browser }) => {
  test.setTimeout(240_000);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    await apiSignIn(context, PHASE5_EMAILS.student1);
    const page = await context.newPage();
    await page.goto("/teacher/students");
    await page.waitForURL((url) => !url.pathname.startsWith("/teacher/students"), {
      timeout: 30_000
    });
    await expect(page.getByRole("heading", { name: "Students", exact: true })).toHaveCount(0);
  } finally {
    await context.close();
  }
});
