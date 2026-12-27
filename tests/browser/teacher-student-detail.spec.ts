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
 * Teacher Students detail (Phase 3, TST-03/04 surface): student/section
 * header, viewer-sliced subjects, Preliminary/Midterm/Finals tabs,
 * provisional vs finalized grades, JH module completion + exam eligibility,
 * submissions with scores/feedback linking to existing grading pages,
 * historical (revoked) enrollment handling, admin read-only oversight, and
 * NOT_FOUND for a teacher with no enrollment in scope. Fixture rows are
 * synthetic phase5-tsd-* inserts (own fixture subject), removed in afterAll.
 */
const STUDENT_ID = "phase5-tsd-student";
const SECTION_ID = "phase5-tsd-section";

async function withClient<T>(fn: (client: Client) => Promise<T>): Promise<T> {
  const runtime = loadPhase5Runtime();
  assertDisposableDatabaseUrl(runtime.databaseUrl);
  const client = new Client({ connectionString: runtime.databaseUrl });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

async function seedDetailFixture() {
  const now = new Date();
  await withClient(async (db) => {
    const q = (sql: string, params: unknown[] = []) => db.query(sql, params);
    await q(
      `INSERT INTO "User" (id, name, email, "emailVerified", role, username, "createdAt", "updatedAt")
       VALUES ($1, 'TS Detail Student', $2, true, 'student', 'phase5_tsd_student', $3, $3)`,
      [STUDENT_ID, `${STUDENT_ID}@phase5.test`, now]
    );
    await q(
      `INSERT INTO "Section" (id, name, number, "gradeLevelId", "academicYear", "createdById", "createdAt", "updatedAt")
       VALUES ($1, 'TS Mabini', 1, 'grade_10', '2026-2027', 'phase5-admin', $2, $2)`,
      [SECTION_ID, now]
    );
    await q(
      `INSERT INTO "SectionEnrollmentRequest" (id, "studentId", "sectionId", "reviewStatus", "requestedAt", "decidedAt")
       VALUES ('phase5-tsd-req', $1, $2, 'APPROVED', $3, $3)`,
      [STUDENT_ID, SECTION_ID, now]
    );
    await q(
      `INSERT INTO "StudentSectionMembership" (id, "studentId", "sectionId", "sourceRequestId", "assignedById", "assignedAt")
       VALUES ('phase5-tsd-mem', $1, $2, 'phase5-tsd-req', 'phase5-admin', $3)`,
      [STUDENT_ID, SECTION_ID, now]
    );
    // Dedicated fixture subject (no seeded-subject collisions with other
    // specs sharing this disposable database).
    await q(
      `INSERT INTO "Subject" (id, title, description, published, "teacherId", "subjectDefinitionId", "academicYear", "juniorHighWorkflow", "createdAt", "updatedAt")
       VALUES ('phase5-tsd-subject', 'TS Detail Subject', 'Detail fixture offering', true, 'phase5-teacher', 'phase5-subject-published', '2026-2027', true, $1, $1)`,
      [now]
    );
    await q(
      `INSERT INTO "Enrollment" (id, "studentId", "subjectId", "enrolledAt", "reviewStatus", source, "sectionRequestId")
       VALUES ('phase5-tsd-en1', $1, 'phase5-tsd-subject', $2, 'APPROVED', 'SECTION_APPROVAL', 'phase5-tsd-req')`,
      [STUDENT_ID, now]
    );
    await q(
      `INSERT INTO "Enrollment" (id, "studentId", "subjectId", "enrolledAt", "reviewStatus", source, "sectionRequestId")
       VALUES ('phase5-tsd-en2', $1, 'phase5-subject-published', $2, 'REVOKED', 'SECTION_APPROVAL', 'phase5-tsd-req')`,
      [STUDENT_ID, now]
    );

    // Junior High curriculum on the fixture subject: 18 modules x 6 slots,
    // two published+required per module.
    await q(
      `INSERT INTO "SubjectTerm" (id, "subjectId", term, "createdAt", "updatedAt")
       VALUES ('phase5-tsd-term-prelim', 'phase5-tsd-subject', 'PRELIM', $1, $1)`,
      [now]
    );
    for (let pos = 1; pos <= 18; pos += 1) {
      const modId = `phase5-tsd-mod-${pos}`;
      await q(
        `INSERT INTO "Module" (id, title, position, term, "subjectId")
         VALUES ($1, $2, $3, 'PRELIM', 'phase5-tsd-subject')`,
        [modId, `TS Module ${pos}`, pos]
      );
      for (let n = 1; n <= 3; n += 1) {
        await q(
          `INSERT INTO "Lesson" (id, title, position, "moduleId") VALUES ($1, $2, $3, $4)`,
          [`phase5-tsd-les-${pos}-${n}`, `TS Lesson ${pos}.${n}`, n, modId]
        );
      }
      const assessments: Array<[string, string, string]> = [
        [`phase5-tsd-act-${pos}`, "ACTIVITY", `TS Activity ${pos}`],
        [`phase5-tsd-quiz-${pos}`, "QUIZ", `TS Quiz ${pos}`],
        [`phase5-tsd-assign-${pos}`, "ASSIGNMENT", `TS Assignment ${pos}`]
      ];
      for (const [id, type, title] of assessments) {
        await q(
          `INSERT INTO "Assessment" (id, "subjectTermId", "moduleId", scope, type, title, "maxScore", position, "createdAt", "updatedAt")
           VALUES ($1, 'phase5-tsd-term-prelim', $2, 'MODULE', $3, $4, 10, 1, $5, $5)`,
          [id, modId, type, title, now]
        );
      }
      const slots: Array<[string, string | null, string | null, string | null]> = [
        ["TERM_ACTIVITY", null, `phase5-tsd-act-${pos}`, "ACTIVITY"],
        ["LEARNING_MATERIAL", `phase5-tsd-les-${pos}-1`, null, null],
        ["ANALYSIS_APPLICATION", `phase5-tsd-les-${pos}-2`, null, null],
        ["GENERALIZATION", `phase5-tsd-les-${pos}-3`, null, null],
        ["EVALUATION", null, `phase5-tsd-quiz-${pos}`, "QUIZ"],
        ["ASSIGNMENT", null, `phase5-tsd-assign-${pos}`, "ASSIGNMENT"]
      ];
      for (const [kind, lessonId, assessmentId, assessmentType] of slots) {
        const published = kind === "TERM_ACTIVITY" || kind === "LEARNING_MATERIAL";
        await q(
          `INSERT INTO "CurriculumSlot" ("moduleId", kind, published, required, "lessonId", "assessmentId", "assessmentType")
           VALUES ($1, $2, $3, true, $4, $5, $6)`,
          [modId, kind, published, lessonId, assessmentId, assessmentType]
        );
      }
    }
    await q(
      `INSERT INTO "Assessment" (id, "subjectTermId", scope, type, title, "maxScore", position, "createdAt", "updatedAt")
       VALUES ('phase5-tsd-exam', 'phase5-tsd-term-prelim', 'TERM', 'EXAM', 'TS Prelim Exam', 100, 99, $1, $1)`,
      [now]
    );

    // Progress + submissions: lessons 1-2 read; activity 1 graded 8 with
    // feedback, activity 2 submitted (completion 4/36, provisional 80%).
    for (const pos of [1, 2]) {
      await q(
        `INSERT INTO "LessonProgress" (id, "enrollmentId", "lessonId") VALUES ($1, 'phase5-tsd-en1', $2)`,
        [`phase5-tsd-lp-${pos}`, `phase5-tsd-les-${pos}-1`]
      );
    }
    await q(
      `INSERT INTO "Submission" (id, "assessmentId", "studentId", content, status, score, feedback, "submittedAt", "gradedAt", "createdAt", "updatedAt")
       VALUES ('phase5-tsd-sub1', 'phase5-tsd-act-1', $1, 'answer 1', 'GRADED', 8, 'Great work', '2026-09-01T00:00:00Z', '2026-09-02T00:00:00Z', $2, $2)`,
      [STUDENT_ID, now]
    );
    await q(
      `INSERT INTO "Submission" (id, "assessmentId", "studentId", content, status, "submittedAt", "createdAt", "updatedAt")
       VALUES ('phase5-tsd-sub2', 'phase5-tsd-act-2', $1, 'answer 2', 'SUBMITTED', '2026-09-03T00:00:00Z', $2, $2)`,
      [STUDENT_ID, now]
    );

    // Finalized Midterm snapshot (87%) for the finalized-grade branch.
    await q(
      `INSERT INTO "SubjectTerm" (id, "subjectId", term, "finalizedAt", "createdAt", "updatedAt")
       VALUES ('phase5-tsd-term-mid', 'phase5-tsd-subject', 'MIDTERM', $1, $1, $1)`,
      [now]
    );
    await q(
      `INSERT INTO "TermGrade" (id, "subjectTermId", "studentId", "activitiesPct", "quizzesPct", "assignmentsPct", "examPct", "finalGrade", weights, "finalizedAt", "finalizedById")
       VALUES ('phase5-tsd-tg', 'phase5-tsd-term-mid', $1, 90, 80, 85, 88, 87, $2, $3, 'phase5-teacher')`,
      [
        STUDENT_ID,
        JSON.stringify({ activities: 20, quizzes: 20, assignments: 30, exam: 30 }),
        now
      ]
    );
  });
}

async function cleanupDetailFixture() {
  await withClient(async (db) => {
    const q = (sql: string, params: unknown[] = []) => db.query(sql, params);
    await q(`DELETE FROM "Submission" WHERE id IN ('phase5-tsd-sub1', 'phase5-tsd-sub2')`);
    await q(`DELETE FROM "TermGrade" WHERE id = 'phase5-tsd-tg'`);
    await q(`DELETE FROM "LessonProgress" WHERE "enrollmentId" = 'phase5-tsd-en1'`);
    await q(`DELETE FROM "Enrollment" WHERE "studentId" = $1`, [STUDENT_ID]);
    await q(`DELETE FROM "CurriculumSlot" WHERE "moduleId" LIKE 'phase5-tsd-mod-%'`);
    await q(`DELETE FROM "Assessment" WHERE id LIKE 'phase5-tsd-%'`);
    await q(`DELETE FROM "Lesson" WHERE id LIKE 'phase5-tsd-les-%'`);
    await q(`DELETE FROM "Module" WHERE id LIKE 'phase5-tsd-mod-%'`);
    await q(`DELETE FROM "SubjectTerm" WHERE id IN ('phase5-tsd-term-prelim', 'phase5-tsd-term-mid')`);
    await q(`DELETE FROM "Subject" WHERE id = 'phase5-tsd-subject'`);
    await q(`DELETE FROM "StudentSectionMembership" WHERE "studentId" = $1`, [STUDENT_ID]);
    await q(`DELETE FROM "SectionEnrollmentRequest" WHERE "studentId" = $1`, [STUDENT_ID]);
    await q(`DELETE FROM "Section" WHERE id = $1`, [SECTION_ID]);
    await q(`DELETE FROM "User" WHERE id = $1`, [STUDENT_ID]);
  });
}

test.beforeAll(seedDetailFixture);
test.afterAll(cleanupDetailFixture);

test("teacher student detail: tabs, grades, completion, submissions, historical", async ({ browser }) => {
  test.setTimeout(240_000);
  const shotDir = path.join(__dirname, "screenshots");
  mkdirSync(shotDir, { recursive: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    await apiSignIn(context, PHASE5_EMAILS.teacher);
    const page = await context.newPage();

    // Arrive via the list name link (Phase 2 -> Phase 3 navigation).
    await page.goto("/teacher/students?q=TS+Detail");
    await page.getByRole("link", { name: "TS Detail Student", exact: true }).press("Enter");
    await expect(page).toHaveURL(new RegExp(`/teacher/students/${STUDENT_ID}$`));
    await expect(
      page.getByRole("heading", { name: "TS Detail Student", exact: true })
    ).toBeVisible();
    await expect(
      page.getByRole("main").locator("header").getByText(`${STUDENT_ID}@phase5.test`)
    ).toBeVisible();
    await expect(page.getByRole("main").locator("header")).toContainText("TS Mabini · Grade 10 · 2026-2027");

    // Preliminary tab (default): provisional grade, JH completion, eligibility.
    const prelimTab = page.getByRole("link", { name: "Preliminary", exact: true });
    await expect(prelimTab).toHaveAttribute("aria-current", "page");
    await expect(page.getByText("Provisional", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("80%").first()).toBeVisible();
    await expect(page.getByRole("region", { name: /^Module completion for/ }))
      .toContainText("4 of 36 required components complete");
    await expect(page.getByText(/Module 1 · TS Module 1/)).toBeVisible();
    await expect(page.getByText("Exam not confirmed")).toBeVisible();

    // Submissions with score/feedback link into existing grading pages.
    await expect(page.getByText("TS Activity 1")).toBeVisible();
    await expect(page.getByText(/Score 8 \/ 10 \(80%\)/)).toBeVisible();
    await expect(page.locator("li", { hasText: "TS Activity 1" })).toContainText("Feedback: Great work");
    const gradingLink = page
      .locator("li", { hasText: "TS Activity 1" })
      .getByRole("link", { name: /View grading/ });
    await expect(gradingLink).toHaveAttribute("href", "/teacher/assessments/phase5-tsd-act-1");
    await gradingLink.click();
    await expect(page).toHaveURL(/\/teacher\/assessments\/phase5-tsd-act-1$/);
    await expect(page.getByRole("heading", { name: "TS Activity 1" })).toBeVisible();
    await page.goBack();
    await expect(
      page.getByRole("heading", { name: "TS Detail Student", exact: true })
    ).toBeVisible();

    // Historical revoked enrollment is labelled, with no performance faked.
    await expect(page.getByText(/Revoked enrollment — historical record/)).toBeVisible();
    await expect(page.getByText(/Access to this subject ended/)).toBeVisible();

    // Accessibility + desktop screenshot on the Preliminary tab.
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    const blocking = results.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical"
    );
    expect(
      blocking.map((v) => `${v.id}: ${v.nodes.length} node(s)`),
      "teacher student detail serious/critical axe violations"
    ).toEqual([]);
    const desktopOverflow = await page.evaluate(() => {
      const el = document.scrollingElement;
      return el ? { scrollWidth: el.scrollWidth, clientWidth: el.clientWidth } : null;
    });
    if (desktopOverflow) {
      expect(desktopOverflow.scrollWidth).toBeLessThanOrEqual(desktopOverflow.clientWidth + 1);
    }
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    await page.screenshot({
      path: path.join(shotDir, "teacher-student-detail-desktop.png"),
      fullPage: true
    });

    // Midterm tab: frozen finalized snapshot, distinct from provisional.
    await prelimTab.focus();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Midterm", exact: true })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/term=MIDTERM/);
    await expect(page.getByText("Finalized", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("87%").first()).toBeVisible();
    await expect(page.getByText(/frozen and cannot change/)).toBeVisible();
    await expect(page.getByText("No submissions in Midterm yet.")).toBeVisible();
    await page.screenshot({ path: path.join(shotDir, "teacher-student-detail-finalized.png"), fullPage: true });

    // Finals tab: no term row synthesized read-only; nothing fabricated.
    await page.getByRole("link", { name: "Finals", exact: true }).click();
    await expect(page).toHaveURL(/term=FINALS/);
    await expect(page.getByText("No submissions in Finals yet.")).toBeVisible();
    await expect(page.getByText("Exam eligibility is unavailable for this term.")).toBeVisible();

    // Mobile layout + screenshot on Preliminary.
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto(`/teacher/students/${STUDENT_ID}?term=PRELIM`);
    await expect(
      page.getByRole("heading", { name: "TS Detail Student", exact: true })
    ).toBeVisible();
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
      path: path.join(shotDir, "teacher-student-detail-mobile.png"),
      fullPage: true
    });
  } finally {
    await context.close();
  }
});

test("teacher student detail: admin oversight read-only, unauthorized teacher NOT_FOUND", async ({ browser, page }) => {
  test.setTimeout(240_000);
  await loginAsAdmin(page);
  await page.goto(`/teacher/students/${STUDENT_ID}`);
  await expect(
    page.getByRole("heading", { name: "TS Detail Student", exact: true })
  ).toBeVisible();
  await expect(page.getByText("Academic Oversight — read-only")).toBeVisible();
  await expect(
    page.locator("li", { hasText: "TS Activity 1" }).getByRole("link", { name: /View grading/ })
  ).toHaveAttribute("href", "/teacher/assessments/phase5-tsd-act-1");
  await expect(page.getByRole("button", { name: /save grade|finalize/i })).toHaveCount(0);
  await page.getByRole("link", { name: "View grading for TS Activity 1", exact: true }).click();
  await expect(page.getByRole("heading", { name: "TS Activity 1" })).toBeVisible();
  await expect(page.getByRole("button", { name: /save grade/i })).toHaveCount(0);

  // A teacher with no enrollment in scope gets NOT_FOUND, not the detail.
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    await apiSignIn(context, PHASE5_EMAILS.teacher2);
    const stranger = await context.newPage();
    await stranger.goto(`/teacher/students/${STUDENT_ID}`);
    await expect(stranger.getByRole("heading", { name: "Page not found" })).toBeVisible();
    await expect(stranger.getByText(`${STUDENT_ID}@phase5.test`)).toHaveCount(0);
    await expect(
      stranger.getByRole("heading", { name: "TS Detail Student", exact: true })
    ).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test("student cannot open another student's detail", async ({ page }) => {
  await apiSignIn(page.context(), PHASE5_EMAILS.student1);
  await page.goto(`/teacher/students/${STUDENT_ID}`);
  await page.waitForURL(url => !url.pathname.startsWith("/teacher/students"));
  await expect(page.getByText("TS Detail Student")).toHaveCount(0);
});
