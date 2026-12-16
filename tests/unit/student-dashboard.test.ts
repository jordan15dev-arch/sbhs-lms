import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { CaughtUpCard, ContinueCard } from "@/components/dashboard/continue-card";
import { SubjectCard } from "@/components/dashboard/subject-card";
import { subjectStatusLabel } from "@/components/dashboard/subject-status";
import { gradeColor } from "@/components/dashboard/grade-color";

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
      index: 0,
    }),
  );
  assert.match(html, /In progress/);
  assert.match(html, /Term progress 57% \(In progress\)/);
  assert.match(html, /role="progressbar"/);
  assert.match(html, /aria-label="Term progress 57% \(In progress\)"/);
  assert.match(html, />01</); // gate number = row sequence, not a score
  assert.match(html, /57/);
  assert.match(html, /Mathematics/);
});

test("ContinueCard keeps progressbar semantics and a 44px Resume target", () => {
  const html = renderToStaticMarkup(
    createElement(ContinueCard, {
      item: { title: "Fractions", href: "/student/subjects/s1/modules/m1/lessons/l1", subject: "Mathematics", module: 4, completed: 3, total: 6 },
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
  assert.match(html, /--sign-yellow/);
  assert.match(html, /background-color:var\(--sign-black\)/);
  const segments = html.match(/data-seg=/g)?.length ?? 0;
  assert.ok(segments <= 12, "segments capped at 12");
  assert.ok(segments >= 1, "at least one segment renders");
});

test("ContinueCard caps segments for long modules but keeps exact text", () => {
  const html = renderToStaticMarkup(
    createElement(ContinueCard, {
      item: { title: "Long module", href: "/student/subjects/s1/modules/m1/lessons/l1", subject: "Science", module: 2, completed: 17, total: 30 },
    }),
  );
  assert.match(html, /aria-valuenow="17"/);
  assert.match(html, /aria-valuemax="30"/);
  assert.match(html, /17 of 30 lessons complete/);
  const segments = html.match(/data-seg=/g)?.length ?? 0;
  assert.ok(segments <= 12, "segments capped at 12 for long modules");
});

test("SubjectCard gate number follows row sequence for any title", () => {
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
      index: 3,
    }),
  );
  assert.match(html, />04</);
  assert.match(html, /Cookery NCII/);
  assert.match(html, /Not started/);
});

test("gradeColor maps grades 7-10 to green/yellow/red/blue tiles", () => {
  assert.match(gradeColor("GRADE_7").tileClass, /#15803D/);
  assert.match(gradeColor("GRADE_8").tileClass, /#FFCC00/);
  assert.match(gradeColor("GRADE_9").tileClass, /#B91C1C/);
  assert.match(gradeColor("GRADE_10").tileClass, /#1D4ED8/);
  assert.match(gradeColor("GRADE_8").swatchClass, /#FFCC00/);
});

test("gradeColor defaults unknown grades to green", () => {
  const fallback = gradeColor("GRADE_11" as never);
  assert.match(fallback.tileClass, /#15803D/);
  assert.equal(fallback.swatchClass, "bg-[#15803D]");
});

test("CaughtUpCard says nothing new to resume this term and links to subjects", () => {
  const html = renderToStaticMarkup(createElement(CaughtUpCard));
  assert.match(html, /nothing new to resume this term/i);
  assert.match(html, /href="\/student\/subjects"/);
  assert.match(html, /aria-label="Continue learning"/);
  assert.match(html, /Pick a subject below/);
});
