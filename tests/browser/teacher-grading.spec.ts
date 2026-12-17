import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

import { PHASE5_DATABASE_URL, PHASE5_EMAILS, assertDisposableDatabaseUrl } from "./env-shared";
import { apiSignIn } from "./helpers";

// Start every context without the browser suite's default administrator session.
test.use({ storageState: { cookies: [], origins: [] } });

test("student submits an answer and sees the teacher's saved grade after signing back in", async ({ browser, page }) => {
  const assessmentId = `phase5-grading-${randomUUID()}`;
  const studentPath = `/student/assessments/${assessmentId}`;
  const answer = "Water condenses as it cools.";
  const feedback = "Correct explanation. Include the measured temperature next time.";
  const scoreText = "87 / 100 (87%)";

  assertDisposableDatabaseUrl(PHASE5_DATABASE_URL);
  const db = new Client({ connectionString: PHASE5_DATABASE_URL });
  await db.connect();
  try {
    // Give this case its own activity within the seeded approved enrollment.
    await db.query(
      `INSERT INTO "Assessment" (id, "subjectTermId", "moduleId", scope, type, title, "maxScore", position, "createdAt", "updatedAt")
       VALUES ($1, 'phase5-term-prelim', 'phase5-module-prelim-1', 'MODULE', 'ACTIVITY', 'Phase5 grading activity', 100, 2, now(), now())`,
      [assessmentId],
    );
    await apiSignIn(page.context(), PHASE5_EMAILS.student1);
    await page.goto(studentPath);
    await page.getByRole("textbox", { name: "Answer", exact: true }).fill(answer);
    await page.getByRole("button", { name: "Submit", exact: true }).click();
    await page.getByRole("button", { name: "Confirm submit" }).click();
    await expect(page.getByText(/This work has been turned in/)).toBeVisible();
    await page.context().close();

    const teacher = await browser.newPage();
    await apiSignIn(teacher.context(), PHASE5_EMAILS.teacher);
    await teacher.goto(`/teacher/assessments/${assessmentId}`);
    const submission = teacher.getByRole("row").filter({ hasText: PHASE5_EMAILS.student1 });
    await expect(submission.getByText(answer, { exact: true })).toBeVisible();
    await submission.getByRole("spinbutton", { name: /Score/ }).fill("87");
    await submission.getByLabel("Feedback").fill(feedback);
    await submission.getByRole("button", { name: "Save grade" }).click();
    await expect(submission.getByRole("cell", { name: scoreText, exact: true })).toBeVisible();
    await teacher.close();

    const returningStudent = await browser.newPage();
    await apiSignIn(returningStudent.context(), PHASE5_EMAILS.student1);
    await returningStudent.goto(studentPath);
    const work = returningStudent.getByRole("region", { name: "Your work" });
    const expectSavedGrade = async () => {
      await expect(work.getByText(scoreText, { exact: true })).toBeVisible();
      await expect(work.getByText(feedback, { exact: true })).toBeVisible();
    };
    await expectSavedGrade();
    await returningStudent.reload();
    await expectSavedGrade();
    await returningStudent.close();
  } finally {
    // The submission cascades with its test-owned activity, even on failure.
    try {
      await db.query(`DELETE FROM "Assessment" WHERE id = $1`, [assessmentId]);
    } finally {
      await db.end();
    }
  }
});
