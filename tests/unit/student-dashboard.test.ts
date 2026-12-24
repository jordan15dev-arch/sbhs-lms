import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { CaughtUpCard, ContinueCard } from "@/components/dashboard/continue-card";
import { DuePanel } from "@/components/dashboard/due-panel";
import { NoEnrollments } from "@/components/dashboard/no-enrollments";
import { SubjectExplorer } from "@/components/dashboard/subject-explorer";
import { SubjectCard } from "@/components/dashboard/subject-card";
import { subjectStatusLabel } from "@/components/dashboard/subject-status";
import { gradeColor } from "@/components/dashboard/grade-color";
import { summarizeDueItems } from "@/lib/lms/due-summary";

test("0% is Not started", () => {
  assert.equal(subjectStatusLabel(0), "Not started");
});

test("partial progress is In progress", () => {
  assert.equal(subjectStatusLabel(1), "In progress");
  assert.equal(subjectStatusLabel(57), "In progress");
  assert.equal(subjectStatusLabel(99), "In progress");
});

test("100% is Term complete", () => {
  assert.equal(subjectStatusLabel(100), "Term complete");
});

test("SubjectCard renders the status label as text and in the progressbar name", () => {
  const html = renderToStaticMarkup(
    createElement(SubjectCard, {
      subject: {
        id: "s1",
        title: "Mathematics",
        gradeLevel: "GRADE_7",
        teacher: "Teacher One",
        term: "PRELIM",
        next: "Fractions",
        percent: 57,
      },
    }),
  );
  assert.match(html, /In progress/);
  assert.match(html, /Completed this term 57% \(In progress\)/);
  assert.match(html, /role="progressbar"/);
  assert.match(html, /aria-label="Completed this term 57% \(In progress\)"/);
  assert.match(html, />Completed this term</);
  assert.match(html, /57/);
  assert.match(html, /Mathematics/);
  assert.match(html, /Teacher:/);
  assert.doesNotMatch(html, /Exam: \d+ of \d+ required/);
});

test("SubjectCard shows server-derived exam readiness only when present", () => {
  const html = renderToStaticMarkup(
    createElement(SubjectCard, {
      subject: {
        id: "s1",
        title: "Mathematics",
        gradeLevel: "GRADE_7",
        teacher: "Teacher One",
        term: "PRELIM",
        next: "Fractions",
        percent: 57,
        examReadiness: { completed: 3, required: 12 },
      },
    }),
  );
  assert.match(html, /Exam: finish 9 more required lessons or activities \(3 of 12 done\)/);
});

test("ContinueCard keeps progressbar semantics and a 44px Resume target", () => {
  const html = renderToStaticMarkup(
    createElement(ContinueCard, {
      item: { title: "Fractions", href: "/student/subjects/s1/modules/m1/lessons/l1", subject: "Mathematics", gradeLevel: "GRADE_7", module: 4, completed: 3, total: 6 },
    }),
  );
  assert.match(html, /role="progressbar"/);
  assert.match(html, /aria-valuenow="3"/);
  assert.match(html, /Resume lesson/);
  const resumeClass = html.match(/<a[^>]*class="([^"]*)"[^>]*>[\s\S]*?Resume lesson/)?.[1] ?? "";
  assert.match(resumeClass, /min-h-11/);
  assert.match(html, /aria-label="Continue learning"/);
  assert.match(html, /Mathematics/);
  assert.match(html, /Module 4/);
  assert.match(html, /--ov-accent/);
  // Hero re-themes by its subject's grade (GRADE_7 green wash here).
  assert.match(html, /--ov-hero-bg:#DCFCE7/);
  assert.match(html, /background-color:var\(--ov-accent-text\)/);
  // Continuous bar at the exact percent (critique F21).
  assert.match(html, /width:50%/);
});

test("ContinueCard bar scales to long modules but keeps exact text", () => {
  const html = renderToStaticMarkup(
    createElement(ContinueCard, {
      item: { title: "Long module", href: "/student/subjects/s1/modules/m1/lessons/l1", subject: "Science", gradeLevel: "GRADE_8", module: 2, completed: 17, total: 30 },
    }),
  );
  assert.match(html, /aria-valuenow="17"/);
  assert.match(html, /aria-valuemax="30"/);
  assert.match(html, /17 of 30 lessons complete in this module/);
  assert.match(html, /width:56\.6/);
});

test("SubjectCard renders any title with its status and no gate numeral", () => {
  const html = renderToStaticMarkup(
    createElement(SubjectCard, {
      subject: {
        id: "s9",
        title: "Cookery NCII",
        gradeLevel: "GRADE_10",
        teacher: "Teacher Nine",
        term: "FINALS",
        percent: 0,
      },
    }),
  );
  assert.doesNotMatch(html, />04</);
  assert.match(html, /Cookery NCII/);
  assert.match(html, /Not started/);
});

test("gradeColor maps grades 7-10 to green/yellow/red/blue tiles", () => {
  assert.match(gradeColor("GRADE_7").tileClass, /#15803D/);
  assert.match(gradeColor("GRADE_8").tileClass, /#FFCC00/);
  assert.match(gradeColor("GRADE_9").tileClass, /#B91C1C/);
  assert.match(gradeColor("GRADE_10").tileClass, /#1D4ED8/);
  assert.match(gradeColor("GRADE_8").swatchClass, /#FFCC00/);
  // Progress fills use text shades (Grade 8 amber, not invisible yellow).
  assert.match(gradeColor("GRADE_8").progressClass, /#B45309/);
  assert.match(gradeColor("GRADE_8").progressClass, /dark:bg-\[#FACC15\]/);
  // Card bands use tint pairs (critique F10), not saturated fills.
  assert.match(gradeColor("GRADE_8").bandClass, /bg-\[#FEF3C7\]/);
  assert.match(gradeColor("GRADE_7").bandClass, /text-\[#14532D\]/);
});

test("gradeColor defaults unknown grades to green", () => {
  const fallback = gradeColor("GRADE_11" as never);
  assert.match(fallback.tileClass, /#15803D/);
  assert.equal(fallback.swatchClass, "bg-[#15803D]");
});

test("summarizeDueItems separates overdue from due within 7 days and names the nearest three", () => {
  const now = new Date("2026-12-23T00:00:00Z");
  const day = 24 * 60 * 60 * 1000;
  const at = (offsetDays: number) => new Date(now.getTime() + offsetDays * day);
  const summary = summarizeDueItems(
    [
      { id: "overdue-2d", dueAt: at(-2) },
      { id: "overdue-1d", dueAt: at(-1) },
      { id: "today", dueAt: now },
      { id: "soon", dueAt: at(3) },
      { id: "far", dueAt: at(8) },
      { id: "no-date", dueAt: null },
    ],
    now,
  );
  assert.equal(summary.overdueCount, 2);
  assert.equal(summary.upcomingCount, 2);
  assert.deepEqual(
    summary.items.map((item) => item.id),
    ["overdue-2d", "overdue-1d", "today"],
  );
});

test("DuePanel names overdue items, hard closes, and a positive zero state", () => {
  const now = new Date("2026-12-23T00:00:00Z");
  const day = 24 * 60 * 60 * 1000;
  const html = renderToStaticMarkup(
    createElement(DuePanel, {
      overdueCount: 1,
      upcomingCount: 2,
      now,
      items: [
        {
          id: "a1",
          title: "Activity 1: Describing Motion",
          subject: "Science",
          dueAt: new Date(now.getTime() - 2 * day),
          acceptUntil: new Date(now.getTime() + day),
        },
        {
          id: "a2",
          title: "Quiz: Motion",
          subject: "Science",
          dueAt: new Date(now.getTime() + 3 * day),
          acceptUntil: new Date(now.getTime() + 3 * day),
        },
      ],
    }),
  );
  assert.match(html, /1 overdue/);
  assert.match(html, /2 due in the next 7 days/);
  assert.match(html, /Activity 1: Describing Motion/);
  assert.match(html, /2 days overdue/);
  assert.match(html, /closes/);
  assert.match(html, /Due in 3 days/);
  assert.match(html, /href="\/student\/assessments\/a1"/);
  assert.match(html, /href="\/student\/calendar"/);
  assert.match(html, /Showing 2 of 3 open deadlines/);

  const zero = renderToStaticMarkup(
    createElement(DuePanel, { overdueCount: 0, upcomingCount: 0, items: [], now }),
  );
  assert.match(zero, /Nothing due in the next 7 days/);
  assert.doesNotMatch(zero, /\/student\/assessments\//);
});

test("NoEnrollments names a pending section request instead of asking to choose again", () => {
  const html = renderToStaticMarkup(
    createElement(NoEnrollments, {
      pendingSection: {
        name: "Newton",
        academicYear: "2026–2027",
        requestedAt: new Date("2026-07-01T00:00:00Z"),
      },
    }),
  );
  assert.match(html, /Waiting for section approval/);
  assert.match(html, /Waiting for approval: Newton · 2026–2027/);
  assert.match(html, /View section status/);
  assert.match(html, /href="\/student\/sections"/);
  assert.doesNotMatch(html, /Choose a section/);
  assert.doesNotMatch(html, /<svg/);

  const none = renderToStaticMarkup(createElement(NoEnrollments, { pendingSection: null }));
  assert.match(none, /No subjects yet/);
  assert.match(none, /Choose a section/);
});

test("SubjectExplorer filters enrolled subjects by the initial query and labels scope", () => {
  const subject = (id: string, title: string, gradeLevel: string) => ({
    id,
    title,
    gradeLevel,
    teacher: "Teacher One",
    term: "PRELIM" as const,
    next: "Fractions",
    percent: 10,
  });
  const html = renderToStaticMarkup(
    createElement(SubjectExplorer, {
      subjects: [subject("s1", "Mathematics", "GRADE_7"), subject("s2", "Science", "GRADE_7")],
      initialQuery: "math",
    }),
  );
  assert.match(html, /Mathematics/);
  assert.doesNotMatch(html, /href="\/student\/subjects\/s2"/);
  assert.match(html, /1 subject matches “math” in your subjects/);
  assert.match(html, /Browse subjects/);
});

test("CaughtUpCard celebrates being caught up and anchors review to subjects below", () => {
  const html = renderToStaticMarkup(createElement(CaughtUpCard));
  assert.match(html, /caught up this term/i);
  assert.doesNotMatch(html, /Nothing new to resume/);
  assert.match(html, /href="#subjects"/);
  assert.match(html, /Review your subjects/);
  assert.match(html, /href="\/student\/subjects"/);
  assert.match(html, /Browse subjects/);
  assert.match(html, /aria-label="Continue learning"/);
  assert.match(html, /Pick a subject below/);
});
