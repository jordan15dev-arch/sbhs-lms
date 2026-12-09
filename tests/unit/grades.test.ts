import assert from "node:assert/strict";
import { test } from "node:test";

import {
  computeFinal,
  computeProvisional,
  formatGrade,
  validateWeights,
  type AssessmentLike,
  type GradeAssessmentType,
  type Weights
} from "@/lib/lms/grades";
const weights: Weights = {
  activities: 20,
  quizzes: 20,
  assignments: 30,
  exam: 30
};

function item(
  type: GradeAssessmentType,
  maxScore: number,
  score: number | null
): AssessmentLike {
  return { type, maxScore, score };
}

test("weights validation", () => {
  assert.equal(validateWeights(weights), null);
  assert.match(
    validateWeights({ ...weights, activities: -1 }) ?? "",
    /non-negative/
  );
  assert.match(
    validateWeights({ ...weights, activities: 20.5 }) ?? "",
    /non-negative/
  );
  assert.match(
    validateWeights({ ...weights, activities: 10 }) ?? "",
    /total 100/
  );
});

test("one category with one graded item", () => {
  const result = computeProvisional([item("ACTIVITY", 10, 8)], weights);
  assert.equal(result.categories.activities.percent, 80);
  assert.equal(result.grade, 80);
});

test("partial categories renormalize", () => {
  const result = computeProvisional(
    [item("ACTIVITY", 10, 10), item("QUIZ", 10, 5)],
    weights
  );
  // activities 100 at weight 20, quizzes 50 at weight 20
  // (100 * 20 + 50 * 20) / 40 = 75
  assert.equal(result.grade, 75);
});

test("nothing graded returns null", () => {
  assert.equal(
    computeProvisional([item("ACTIVITY", 10, null)], weights).grade,
    null
  );
  assert.equal(computeProvisional([], weights).grade, null);
});

test("graded item only in a zero-weight category returns null", () => {
  const result = computeProvisional([item("ACTIVITY", 10, 10)], {
    activities: 0,
    quizzes: 20,
    assignments: 30,
    exam: 50
  });
  assert.equal(result.grade, null);
});

test("provisional ignores ungraded items but counts a graded zero", () => {
  const result = computeProvisional(
    [item("ACTIVITY", 10, 0), item("ACTIVITY", 10, null)],
    weights
  );
  assert.equal(result.categories.activities.percent, 0);
  assert.equal(result.grade, 0);
});

test("final counts missing items as zero", () => {
  const result = computeFinal(
    [item("ACTIVITY", 10, 10), item("ACTIVITY", 10, null)],
    weights
  );
  assert.equal(result.categories.activities.percent, 50);
  // Only activities has assessments: 50 * 20 / 100 = 10.
  assert.equal(result.grade, 10);
});

test("final with a zero-weight category and no assessments", () => {
  const result = computeFinal([item("QUIZ", 10, 10)], {
    activities: 0,
    quizzes: 20,
    assignments: 30,
    exam: 50
  });
  assert.equal(result.categories.activities.percent, null);
  // quizzes 100 at weight 20; missing assignments/exam contribute 0.
  assert.equal(result.grade, 20);
});

test("rounding to two decimals", () => {
  const result = computeProvisional([item("ACTIVITY", 3, 1)], weights);
  assert.equal(result.categories.activities.percent, 33.33);
  assert.equal(result.grade, 33.33);
});

test("formatGrade", () => {
  assert.equal(formatGrade(null), "—");
  assert.equal(formatGrade(88.5), "88.5");
  assert.equal(formatGrade(90), "90.0");
});
