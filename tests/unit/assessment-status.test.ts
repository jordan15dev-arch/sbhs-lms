import assert from "node:assert/strict";
import { test } from "node:test";

import { deriveDisplayStatus } from "@/lib/lms/assessment-status";

const due = new Date("2026-01-10T00:00:00Z");
const before = new Date("2026-01-09T00:00:00Z");
const onDue = new Date("2026-01-10T00:00:00Z");
const after = new Date("2026-01-11T00:00:00Z");

test("no row, before and after due", () => {
  assert.equal(
    deriveDisplayStatus({ status: null, dueAt: due, submittedAt: null, now: before }),
    "NOT_STARTED"
  );
  assert.equal(
    deriveDisplayStatus({ status: null, dueAt: due, submittedAt: null, now: after }),
    "MISSED"
  );
});

test("draft, before and after due", () => {
  assert.equal(
    deriveDisplayStatus({
      status: "IN_PROGRESS",
      dueAt: due,
      submittedAt: null,
      now: before
    }),
    "IN_PROGRESS"
  );
  assert.equal(
    deriveDisplayStatus({
      status: "IN_PROGRESS",
      dueAt: due,
      submittedAt: null,
      now: after
    }),
    "OVERDUE"
  );
});

test("submitted before due, on the due instant, and after due", () => {
  assert.equal(
    deriveDisplayStatus({
      status: "SUBMITTED",
      dueAt: due,
      submittedAt: before,
      now: after
    }),
    "PENDING_GRADING"
  );
  assert.equal(
    deriveDisplayStatus({
      status: "SUBMITTED",
      dueAt: due,
      submittedAt: onDue,
      now: after
    }),
    "PENDING_GRADING"
  );
  assert.equal(
    deriveDisplayStatus({
      status: "SUBMITTED",
      dueAt: due,
      submittedAt: after,
      now: after
    }),
    "SUBMITTED_LATE"
  );
});

test("graded is graded even when late", () => {
  assert.equal(
    deriveDisplayStatus({
      status: "GRADED",
      dueAt: due,
      submittedAt: after,
      now: after
    }),
    "GRADED"
  );
});

test("null due date is always open", () => {
  assert.equal(
    deriveDisplayStatus({ status: null, dueAt: null, submittedAt: null, now: after }),
    "NOT_STARTED"
  );
  assert.equal(
    deriveDisplayStatus({
      status: "IN_PROGRESS",
      dueAt: null,
      submittedAt: null,
      now: after
    }),
    "IN_PROGRESS"
  );
  assert.equal(
    deriveDisplayStatus({
      status: "SUBMITTED",
      dueAt: null,
      submittedAt: after,
      now: after
    }),
    "PENDING_GRADING"
  );
  assert.equal(
    deriveDisplayStatus({
      status: "GRADED",
      dueAt: null,
      submittedAt: after,
      now: after
    }),
    "GRADED"
  );
});
