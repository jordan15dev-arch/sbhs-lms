import { expect, test } from "@playwright/test";
import { Client } from "pg";

import {
  PHASE5_BASE_URL,
  PHASE5_EMAILS,
  assertDisposableDatabaseUrl,
  loadPhase5Runtime,
} from "./env-shared";
import { apiSignIn, loginAs, loginAsAdmin } from "./helpers";

/** Read-only persisted-state probe against the disposable Phase 5 database. */
async function queryPhase5<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  const runtime = loadPhase5Runtime();
  assertDisposableDatabaseUrl(runtime.databaseUrl);
  const client = new Client({ connectionString: runtime.databaseUrl });
  await client.connect();
  try {
    const result = await client.query(sql, params);
    return result.rows as T[];
  } finally {
    await client.end();
  }
}

// Teacher workspace on the shared DashboardShell (seeded teacher owns the
// three Phase5 subjects; no submissions exist, so grading panels assert
// their real empty states rather than invented rows).
test("teacher overview: stats, subjects nav, and term navigation", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    await apiSignIn(context, PHASE5_EMAILS.teacher);
    const page = await context.newPage();

    await page.goto("/teacher");
    await expect(
      page.getByRole("heading", { name: /Good (morning|afternoon|evening)/ }),
    ).toBeVisible();
    await expect(page.getByText("Subjects taught")).toBeVisible();
    await expect(page.getByText("Approved enrollments")).toBeVisible();
    await expect(page.getByText("Enrollments, not unique students")).toBeVisible();
    await expect(page.getByText("Awaiting grading").first()).toBeVisible();
    await expect(page.getByText("Nothing awaiting grading")).toBeVisible();
    await expect(page.getByText("No recent submissions or grading yet")).toBeVisible();

    // Sidebar subject navigation from the authorized dashboard query.
    const subjectLink = page.getByRole("link", { name: /Phase5 Science 10/ }).first();
    await expect(subjectLink).toBeVisible();
    await subjectLink.click();

    await expect(page).toHaveURL(/\/teacher\/subjects\/phase5-subject-published\/terms\/PRELIM$/);
    await expect(page.getByRole("heading", { name: "Phase5 Science 10" })).toBeVisible();
    await expect(page.getByText("Grading weights")).toBeVisible();

    // Contextual Terms group in the sidebar (first match — the sidebar
    // precedes the in-page TermNav, which links the same term routes).
    await page.getByRole("link", { name: /^Midterm$/ }).first().click();
    await expect(page).toHaveURL(/\/terms\/MIDTERM$/);
    await expect(page.getByRole("heading", { name: "Phase5 Science 10" })).toBeVisible();

    // Phase B: browsing the catalogue as a teacher keeps the Teaching
    // shell and Teacher label, with no student-only controls. Same
    // session — a second API sign-in here would rate-limit (429).
    // 2026-12-16 fix: the catalogue renders in the Teacher sign shell
    // (sidebar + account navigation), not StudentShell — no student
    // destinations, no enrollment instructions, read-only.
    await page.goto("/student/subjects");
    await expect(page.getByRole("heading", { name: "Browse subjects" })).toBeVisible();
    await expect(page.getByText("Teacher", { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: /^Administration$/ })).toHaveCount(0);
    await expect(page.getByLabel("Search enrolled subjects")).toHaveCount(0);
    await expect(page.getByText("Read-only catalogue").first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Deadlines" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Help" })).toHaveCount(0);
    await expect(page.getByText("Sign in as a student")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Request enrollment/ })).toHaveCount(0);

    // Phase A: Settings keeps the Teaching sidebar in the same session.
    await page.goto("/settings/security");
    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
    await expect(page.getByText("Teacher", { exact: true }).first()).toBeVisible();
  } finally {
    await context.close();
  }
});

test("admin in Teaching keeps the Administrator account label and admin links", async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto("/teacher");

  await expect(page.getByRole("heading", { name: /Good (morning|afternoon|evening)/ })).toBeVisible();
  // Effective admin scope: all subjects, Administrator account label.
  await expect(page.getByRole("heading", { name: "All subjects" })).toBeVisible();
  await expect(page.getByText("Administrator", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Administration$/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Browse subjects/ })).toBeVisible();
  // Option C: the admin entry into /teacher is Academic Oversight, not Teaching.
  await expect(page.getByText("Academic Oversight", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Teaching$/ })).toHaveCount(0);
  await page.goto("/admin");
  await expect(page.getByRole("link", { name: /Academic Oversight/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Teaching$/ })).toHaveCount(0);
});

test("admin oversight: term page is read-only (weights, finalize, curriculum, create)", async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto("/teacher/subjects/phase5-subject-published/terms/PRELIM");
  await expect(page.getByRole("heading", { name: "Phase5 Science 10" })).toBeVisible();

  // Weights render with schema defaults but are disabled for the admin viewer.
  await expect(page.locator('input[name="activitiesWeight"]')).toBeDisabled();
  await expect(page.getByRole("button", { name: /save weights/i })).toBeDisabled();
  // No finalize, exam/configuration, or creation controls are offered.
  await expect(page.getByText("Finalization is limited to the assigned teacher")).toBeVisible();
  await expect(page.getByRole("button", { name: /finalize/i })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /create module|create term exam|save slot|confirm curriculum|designate/i })).toHaveCount(0);
  await expect(page.getByText(/not designated for the Junior High workflow/)).toBeVisible();
});

test("impersonated teacher cannot write (weights submit is refused server-side)", async ({ page }) => {
  // Persisted-state baseline: the denied submit below must leave these exact
  // stored weights untouched (Phase 1A requirement 5).
  const weightsBefore = await queryPhase5<{
    activitiesWeight: number;
    quizzesWeight: number;
    assignmentsWeight: number;
    examWeight: number;
  }>(
    `SELECT "activitiesWeight", "quizzesWeight", "assignmentsWeight", "examWeight"
     FROM "SubjectTerm" WHERE "subjectId" = 'phase5-subject-published' AND term = 'PRELIM'`,
  );
  expect(weightsBefore).toHaveLength(1);
  await loginAs(page, PHASE5_EMAILS.admin);
  await page.goto("/admin/users");
  await page.getByLabel(/search by email/i).fill(PHASE5_EMAILS.teacher);
  // Exact owner of the seeded published subject (not Teacher Two).
  const manage = page.getByRole("button", { name: /Manage Phase5 Teacher \(phase5-teacher@phase5\.test\)/ });
  await expect(manage).toBeVisible({ timeout: 15_000 });
  await manage.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /Impersonate/ }).click();
  try {
    await page.getByRole("alertdialog").getByRole("button", { name: /Impersonate/ }).click({ timeout: 3000 });
  } catch { /* no confirmation step rendered */ }
  await page.waitForTimeout(1500);

  // Now acting as the assigned teacher: the form renders enabled (proving the
  // impersonation took effect), but the server refuses the write because the
  // session is impersonated.
  await page.goto("/teacher/subjects/phase5-subject-published/terms/PRELIM");
  await expect(page.locator('input[name="activitiesWeight"]')).toBeEnabled({ timeout: 15_000 });
  await page.getByLabel("Activities").fill("21");
  await page.getByLabel("Assignments").fill("29");
  await page.getByRole("button", { name: /save weights/i }).click();
  await expect(page.getByText(/do not have permission/i)).toBeVisible({ timeout: 15_000 });
  const weightsAfter = await queryPhase5(
    `SELECT "activitiesWeight", "quizzesWeight", "assignmentsWeight", "examWeight"
     FROM "SubjectTerm" WHERE "subjectId" = 'phase5-subject-published' AND term = 'PRELIM'`,
  );
  expect(weightsAfter).toEqual(weightsBefore);
});

test("admin oversight: legacy missing term renders read-only defaults and persists nothing", async ({ page }) => {
  await loginAsAdmin(page);
  const countTerms = () =>
    queryPhase5<{ n: number }>(
      `SELECT count(*)::int AS n FROM "SubjectTerm" WHERE "subjectId" = 'phase5-subject-legacy'`,
    );
  expect((await countTerms())[0].n).toBe(0);

  await page.goto("/teacher/subjects/phase5-subject-legacy/terms/FINALS");
  await expect(page.getByRole("heading", { name: "Phase5 Legacy Science 9" })).toBeVisible({ timeout: 15_000 });
  // Usable read-only defaults: schema weights, disabled controls, module list.
  await expect(page.locator('input[name="activitiesWeight"]')).toBeDisabled();
  await expect(page.locator('input[name="activitiesWeight"]')).toHaveValue("20");
  await expect(page.getByRole("button", { name: /save weights/i })).toBeDisabled();
  await expect(page.getByText("Phase5 Legacy Module 1").first()).toBeVisible();
  await expect(page.getByText(/not designated for the Junior High workflow/)).toBeVisible();
  await expect(page.getByText("Finalization is limited to the assigned teacher")).toBeVisible();

  // A refresh still renders the same defaults and still persists nothing.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Phase5 Legacy Science 9" })).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('input[name="activitiesWeight"]')).toHaveValue("20");
  expect((await countTerms())[0].n).toBe(0);
});

test("impersonated student cannot write (draft, confirm, lesson progress) but can read", async ({ page }) => {
  {
    await loginAsAdmin(page);
    await page.goto("/admin/users");
    await page.getByLabel(/search by email/i).fill(PHASE5_EMAILS.student1);
    const manage = page.getByRole("button", { name: /Manage Phase5 Student One \(phase5-student1@phase5\.test\)/ });
    await expect(manage).toBeVisible({ timeout: 15_000 });
    await manage.click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: /Impersonate/ }).click();
    try {
      await page.getByRole("alertdialog").getByRole("button", { name: /Impersonate/ }).click({ timeout: 3000 });
    } catch { /* no confirmation step rendered */ }
    await page.waitForTimeout(1500);

    // Real impersonated Student session: reads work...
    await page.goto(
      "/student/subjects/phase5-subject-published/modules/phase5-module-prelim-1/lessons/phase5-lesson-prelim-1",
    );
    await expect(page.getByRole("heading", { name: "Phase5 Lesson 1" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/Synthetic lesson content for Phase 1A/)).toBeVisible();

    // ...but marking progress is refused server-side and persists nothing.
    await page.getByRole("button", { name: /Mark as read/ }).click();
    await page.waitForTimeout(2000);
    await expect(page.getByRole("button", { name: /Mark as read/ })).toBeVisible();
    const progress = await queryPhase5<{ n: number }>(
      `SELECT count(*)::int AS n FROM "LessonProgress" lp
       JOIN "Enrollment" e ON e.id = lp."enrollmentId"
       WHERE e."studentId" = 'phase5-student1' AND lp."lessonId" = 'phase5-lesson-prelim-1'`,
    );
    expect(progress[0].n).toBe(0);

    // Draft save and confirmed submit are likewise refused, with no rows.
    await page.goto("/student/assessments/phase5-assessment-prelim-1");
    await expect(page.getByRole("heading", { name: "Phase5 Activity 1" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/Answer the synthetic Phase 1A activity/)).toBeVisible();
    await page.getByLabel("Answer").fill("Impersonated answer");
    await page.getByRole("button", { name: /Save draft/ }).click();
    await expect(page.getByText(/impersonating/i).first()).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: /^Submit$/ }).click();
    await page.getByRole("button", { name: /Confirm submit/ }).click();
    await expect(page.getByText(/impersonating/i).first()).toBeVisible({ timeout: 15_000 });
    const submissions = await queryPhase5<{ n: number }>(
      `SELECT count(*)::int AS n FROM "Submission"
       WHERE "studentId" = 'phase5-student1' AND "assessmentId" = 'phase5-assessment-prelim-1'`,
    );
    expect(submissions[0].n).toBe(0);
  }
});

test("teacher attachments: all formats upload clean via fixture scan, errors quarantine, students download", async ({ browser }) => {
  test.setTimeout(300_000);
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=",
    "base64",
  );
  const jpg = Buffer.from(
    "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAAQABADAREAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAUAQEAAAAAAAAAAAAAAAAAAAAA/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AvwH/2Q==",
    "base64",
  );
  const webp = Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA", "base64");
  const pdf = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF", "utf8");
  const ooxml = (entry: string) =>
    Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from(`[Content_Types].xml ${entry}`, "utf8")]);
  // Raw (pass-through) format for the infected case: image uploads
  // are re-encoded by the provider, which strips appended payloads
  // before scanning ever sees them (gate-verified); raw PDFs keep
  // their exact bytes, so the scanner fixture must catch this one.
  const eicar = Buffer.concat([
    pdf,
    Buffer.from("X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*", "utf8"),
  ]);
  const formatFiles = [
    { name: "e2e.png", mimeType: "image/png", buffer: png },
    { name: "e2e.jpg", mimeType: "image/jpeg", buffer: jpg },
    { name: "e2e.webp", mimeType: "image/webp", buffer: webp },
    { name: "e2e.pdf", mimeType: "application/pdf", buffer: pdf },
    { name: "e2e.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer: ooxml("word/document.xml") },
    { name: "e2e.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: ooxml("xl/workbook.xml") },
    { name: "e2e.pptx", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation", buffer: ooxml("ppt/presentation.xml") },
  ];

  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    await apiSignIn(context, PHASE5_EMAILS.teacher);
    const page = await context.newPage();
    await page.goto("/teacher/lessons/phase5-lesson-prelim-1");
    await expect(page.getByText("Gate worksheet.pdf")).toBeVisible();

    // Multiple real signed uploads (all 7 formats) against the
    // test-cloud account. The harness scanner fixture returns clean,
    // so rows land CLEAN — never "Awaiting scan".
    await page.getByLabel(/Choose files to upload/).setInputFiles(formatFiles);
    for (const f of formatFiles) {
      await expect(page.getByText(f.name)).toBeVisible({ timeout: 90_000 });
      // Row (not the transient upload entry) must exist with a minted
      // download link — proves registration + CLEAN scan per format.
      const row = page.locator("li", { hasText: f.name });
      await expect(row.getByRole("link", { name: "Download" })).toBeVisible({ timeout: 60_000 });
    }
    await expect(page.getByText(/Awaiting scan/)).toHaveCount(0, { timeout: 30_000 });

    // Oversize is refused client-side with a per-file error.
    await page.getByLabel(/Choose files to upload/).setInputFiles({
      name: "big.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.alloc(11 * 1024 * 1024, 65),
    });
    await expect(page.getByText(/Larger than the 10 MB limit/)).toBeVisible({ timeout: 30_000 });

    // Unsupported format is refused at the signing route.
    await page.getByLabel(/Choose files to upload/).setInputFiles({
      name: "evil.exe",
      mimeType: "application/octet-stream",
      buffer: Buffer.from("MZ", "utf8"),
    });
    await expect(page.getByText(/Missing or unsupported/)).toBeVisible({ timeout: 30_000 });

    // EICAR-bearing PDF (valid %PDF magic): sniff passes, fixture
    // scanner flags infected, registration destroys the asset and errors.
    await page.getByLabel(/Choose files to upload/).setInputFiles({
      name: "eicar.pdf",
      mimeType: "application/pdf",
      buffer: eicar,
    });
    await expect(page.getByText(/failed the malware scan/)).toBeVisible({ timeout: 30_000 });
  } finally {
    await context.close();
  }

  // Enrolled student: seeded + all 7 uploaded files are downloadable;
  // the infected/oversize/unsupported attempts never landed as rows.
  const studentContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    await apiSignIn(studentContext, PHASE5_EMAILS.student1);
    const studentPage = await studentContext.newPage();
    await studentPage.goto(
      "/student/subjects/phase5-subject-published/modules/phase5-module-prelim-1/lessons/phase5-lesson-prelim-1",
    );
    await expect(studentPage.getByText("Gate worksheet.pdf")).toBeVisible();
    for (const f of formatFiles) {
      await expect(studentPage.getByText(f.name)).toBeVisible();
    }
    await expect(studentPage.getByText("eicar.pdf")).toHaveCount(0);
    await expect(studentPage.getByText("big.pdf")).toHaveCount(0);
    // Content-verified download: follow the minted PDF link.
    const pdfRow = studentPage.locator("li", { hasText: "e2e.pdf" });
    const href = await pdfRow.getByRole("link", { name: "Download" }).getAttribute("href");
    expect(href).toContain("signature=");
    const response = await studentContext.request.get(href!);
    expect(response.status()).toBe(200);
    const bytes = Buffer.from(await response.body());
    expect(bytes.toString("ascii", 0, 5)).toBe("%PDF-");
  } finally {
    await studentContext.close();
  }
});

test("role-aware navigation: student-only routes are enforced server-side for teachers", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    await apiSignIn(context, PHASE5_EMAILS.teacher);
    const page = await context.newPage();

    // Teacher workspace navigation carries no student destinations.
    await page.goto("/teacher");
    await expect(page.getByRole("link", { name: "Deadlines" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Help", exact: true })).toHaveCount(0);

    // Direct URLs do not bypass the gate: calendar and help are
    // student-only server-side (academicPageSession(["student"]) ->
    // forbidden redirect), not merely hidden links.
    // academicPageSession(["student"]) forbids non-students; the
    // onboarding dispatcher then bounces an approved teacher onward
    // to /teacher instead of rendering the student page.
    await page.goto("/student/calendar");
    await expect(page).toHaveURL(/\/(onboarding\/role|teacher)/);
    await expect(page.getByRole("heading", { name: "Deadlines" })).toHaveCount(0);

    await page.goto("/student/help");
    await expect(page).toHaveURL(/\/(onboarding\/role|teacher)/);
    await expect(page.getByRole("heading", { name: "Help" })).toHaveCount(0);

    // Student subject detail is gated by requireSession(["student"]).
    await page.goto("/student/subjects/phase5-subject-published");
    await expect(page).toHaveURL(/\/auth\/sign-in/);

    // Teacher-side deadline management is preserved: due/accept-until
    // controls stay on the teacher assessment page.
    await page.goto("/teacher/assessments/phase5-assessment-prelim-1");
    await expect(page.getByLabel(/Due date/)).toBeVisible();
    await expect(page.getByLabel(/Accept until/)).toBeVisible();
  } finally {
    await context.close();
  }
});

test("self-service account deletion endpoint is disabled", async ({ browser }) => {
  const context = await browser.newContext();
  try {
    await apiSignIn(context, PHASE5_EMAILS.admin);
    const page = await context.newPage();
    const response = await page.request.post(`${PHASE5_BASE_URL}/api/auth/delete-user`, {
      data: {},
      headers: { origin: PHASE5_BASE_URL }
    });
    expect(response.status()).toBe(404);
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: /Good (morning|afternoon|evening)/ })).toBeVisible();
  } finally {
    await context.close();
  }
});
