import assert from "node:assert/strict";
import { test } from "node:test";

import { banDurationError, getBanDurationSeconds } from "@/lib/lms/admin-ban";

test("blank duration means permanent ban (undefined, no error)", () => {
  assert.equal(getBanDurationSeconds(""), undefined);
  assert.equal(banDurationError(""), null);
});

test("whole days convert to seconds", () => {
  assert.equal(getBanDurationSeconds("1"), 86_400);
  assert.equal(getBanDurationSeconds("7"), 604_800);
  assert.equal(getBanDurationSeconds("007"), 604_800);
  assert.equal(banDurationError("7"), null);
});

test("zero, negative, decimal, and non-numeric durations are invalid", () => {
  for (const value of ["0", "-3", "1.5", "abc", " "]) {
    assert.equal(getBanDurationSeconds(value), null, value);
    assert.match(banDurationError(value) ?? "", /whole number of days/, value);
  }
});

test("numeric parsing semantics preserved from the original helper", () => {
  // Number("1e3") is 1000 — the extracted helper keeps Number() semantics
  // exactly as the inline version did; the browser number input governs UI.
  assert.equal(getBanDurationSeconds("1e3"), 86_400_000);
  assert.equal(banDurationError("1e3"), null);
});

test("extremely large durations overflow safely to invalid", () => {
  assert.equal(getBanDurationSeconds("999999999999999999"), null);
  assert.equal(getBanDurationSeconds("200000000000"), null);
  assert.match(banDurationError("200000000000") ?? "", /whole number of days/);
});
