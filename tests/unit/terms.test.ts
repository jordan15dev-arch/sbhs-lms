import assert from "node:assert/strict";
import { test } from "node:test";

import { gradeLevelLabel, isGradeLevelValue } from "@/lib/lms/grade-level";
import { currentTerm, isTermValue, termLabel } from "@/lib/lms/terms";

const finalized = new Date("2026-01-01T00:00:00Z");

test("empty input returns PRELIM", () => {
  assert.equal(currentTerm([]), "PRELIM");
});

test("unsorted input is resolved by TERM_ORDER", () => {
  assert.equal(
    currentTerm([
      { term: "FINALS", finalizedAt: null },
      { term: "PRELIM", finalizedAt: finalized }
    ]),
    "MIDTERM"
  );
});

test("a missing PRELIM row is current even when MIDTERM exists", () => {
  assert.equal(
    currentTerm([{ term: "MIDTERM", finalizedAt: null }]),
    "PRELIM"
  );
});

test("first non-finalized term wins", () => {
  assert.equal(
    currentTerm([
      { term: "PRELIM", finalizedAt: finalized },
      { term: "MIDTERM", finalizedAt: null },
      { term: "FINALS", finalizedAt: null }
    ]),
    "MIDTERM"
  );
});

test("all three finalized returns FINALS", () => {
  assert.equal(
    currentTerm([
      { term: "PRELIM", finalizedAt: finalized },
      { term: "MIDTERM", finalizedAt: finalized },
      { term: "FINALS", finalizedAt: finalized }
    ]),
    "FINALS"
  );
});

test("term helpers", () => {
  assert.equal(isTermValue("PRELIM"), true);
  assert.equal(isTermValue("prelim"), false);
  assert.equal(termLabel("FINALS"), "Finals");
});

test("grade level helpers cover Junior High grades 7-10 only", () => {
  assert.equal(isGradeLevelValue("GRADE_7"), true);
  assert.equal(isGradeLevelValue("GRADE_10"), true);
  assert.equal(isGradeLevelValue("GRADE_11"), false);
  assert.equal(isGradeLevelValue("grade_7"), false);
  assert.equal(gradeLevelLabel("GRADE_7"), "Grade 7");
  assert.equal(gradeLevelLabel("GRADE_10"), "Grade 10");
});
