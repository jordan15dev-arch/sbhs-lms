import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { SubjectCard } from "@/components/dashboard/subject-card";
import { subjectStatusLabel } from "@/components/dashboard/subject-status";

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
  assert.match(html, /Term progress 57% \(In progress\)/);
});
