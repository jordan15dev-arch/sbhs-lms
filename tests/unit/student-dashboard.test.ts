import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { CaughtUpCard, ContinueCard } from "@/components/dashboard/continue-card";
import { SubjectCard } from "@/components/dashboard/subject-card";
import { subjectStatusLabel } from "@/components/dashboard/subject-status";
import { subjectTheme } from "@/components/dashboard/subject-theme";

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
  assert.match(html, /style="background-color:#E3EFFC/);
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
  assert.match(html, /Up next/);
  assert.match(html, /--dp-cta/);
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

test("subjectTheme maps known subjects to their accent and icon", () => {
  assert.equal(subjectTheme("Mathematics 10", 0).accent, "#1D5FC4");
  assert.equal(subjectTheme("Science 10", 0).accent, "#0E7C66");
  assert.equal(subjectTheme("English 10", 0).accent, "#6D28D9");
});

test("subjectTheme is deterministic and total for unknown titles", () => {
  const a = subjectTheme("Cookery NCII", 3);
  const b = subjectTheme("Cookery NCII", 3);
  assert.equal(a.accent, b.accent);
  assert.equal(a.Icon, b.Icon);
  assert.ok(a.tint.startsWith("#"));
});

test("CaughtUpCard says nothing new to resume this term and links to subjects", () => {
  const html = renderToStaticMarkup(createElement(CaughtUpCard));
  assert.match(html, /nothing new to resume this term/i);
  assert.match(html, /href="\/student\/subjects"/);
  assert.match(html, /aria-label="Continue learning"/);
  assert.match(html, /Pick a subject below/);
});
