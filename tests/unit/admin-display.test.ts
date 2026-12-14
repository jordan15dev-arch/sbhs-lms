import assert from "node:assert/strict";
import { test } from "node:test";

import {
  auditDetailEntries,
  hasAuditDetails,
  summarizeAuditChange,
} from "@/lib/lms/audit-display";
import {
  formatAdminDate,
  formatAdminDateTime,
  formatDateTime,
  reviewStatusLabel,
  roleLabel,
} from "@/lib/lms/format";

test("audit summaries describe decisions with status transitions", () => {
  assert.equal(
    summarizeAuditChange({ action: "TEACHER_APPROVED", before: null, after: null }),
    "Teacher request approved"
  );
  assert.equal(
    summarizeAuditChange({
      action: "TEACHER_APPROVED",
      before: { teacherReview: "PENDING" },
      after: { teacherReview: "APPROVED" },
    }),
    "Teacher request approved (Pending → Approved)"
  );
  assert.equal(
    summarizeAuditChange({
      action: "ENROLLMENT_REJECTED",
      before: { reviewStatus: "APPROVED" },
      after: { reviewStatus: "REJECTED" },
    }),
    "Enrollment rejected (Approved → Rejected)"
  );
});

test("audit summaries describe role and profile changes by diff", () => {
  assert.equal(
    summarizeAuditChange({
      action: "ROLE_CHANGED",
      before: { role: "student", teacherReview: "PENDING" },
      after: { role: "teacher", teacherReview: "APPROVED" },
    }),
    "Role changed from Student to Teacher; teacher review Pending → Approved"
  );
  assert.equal(
    summarizeAuditChange({
      action: "USER_UPDATED",
      before: { name: "Ana", emailVerified: false },
      after: { name: "Ana Reyes", emailVerified: true },
    }),
    "Name changed from Ana to Ana Reyes; Email verified changed from No to Yes"
  );
  assert.equal(
    summarizeAuditChange({ action: "USER_CREATED", after: { role: "student" } }),
    "Account created as Student"
  );
});

test("audit summaries distinguish publish from unpublish under one action", () => {
  assert.equal(
    summarizeAuditChange({
      action: "SUBJECT_PUBLISHED",
      before: { published: false },
      after: { published: true },
    }),
    "Subject published"
  );
  assert.equal(
    summarizeAuditChange({
      action: "SUBJECT_PUBLISHED",
      before: { published: true },
      after: { published: false },
    }),
    "Subject unpublished"
  );
});

test("audit summaries cover ban expiry, reassignment, sessions, and passwords", () => {
  const banned = summarizeAuditChange({
    action: "USER_BANNED",
    before: { banned: false, banExpires: null },
    after: { banned: true, banExpires: "2026-12-31T16:30:00.000Z" },
  });
  assert.match(banned, /^Account banned until .*Jan 1, 2027/);
  assert.match(banned, /Philippine Standard Time$/);

  // Id-only payloads stay ids: no teacher name is invented.
  assert.equal(
    summarizeAuditChange({
      action: "SUBJECT_TEACHER_REASSIGNED",
      before: { teacherId: "teacher-old-id" },
      after: { teacherId: "teacher-new-id" },
    }),
    "Teacher reassigned"
  );
  assert.equal(
    summarizeAuditChange({ action: "SESSIONS_REVOKED", after: { success: true } }),
    "All sessions revoked"
  );
  assert.equal(
    summarizeAuditChange({ action: "PASSWORD_SET", after: { passwordSet: true } }),
    "Password set by an administrator"
  );
});

test("audit display never renders sensitive, unknown, or nested values", () => {
  const poisoned = {
    name: "Ada",
    password: "hunter2",
    token: "tok-123",
    passwordHash: "hash",
    nested: { secret: "x" },
    unknownField: "zzz",
    tags: ["a", "b"],
  };
  assert.deepEqual(auditDetailEntries(poisoned), [
    { key: "name", label: "Name", value: "Ada" },
  ]);

  const summary = summarizeAuditChange({
    action: "USER_UPDATED",
    before: { name: "Ada" },
    after: { name: "Ada Lovelace", password: "hunter2", nested: { secret: "x" } },
  });
  assert.equal(summary, "Name changed from Ada to Ada Lovelace");
  assert.ok(!summary.includes("hunter2"));
});

test("audit display tolerates malformed and legacy payloads", () => {
  assert.deepEqual(auditDetailEntries("garbage"), []);
  assert.deepEqual(auditDetailEntries([1, 2, 3]), []);
  assert.deepEqual(auditDetailEntries(null), []);
  assert.equal(hasAuditDetails(null, null), false);
  assert.equal(hasAuditDetails({ name: "Ada" }, null), true);
  assert.equal(
    summarizeAuditChange({ action: "USER_BANNED", before: "garbage", after: [1, 2] }),
    "Account banned"
  );
  assert.equal(
    summarizeAuditChange({ action: "SOME_FUTURE_ACTION", before: null, after: null }),
    "Administrator action recorded"
  );
});

test("status and role labels are human for known values, honest for unknown", () => {
  assert.equal(reviewStatusLabel("PENDING"), "Pending");
  assert.equal(reviewStatusLabel("APPROVED"), "Approved");
  assert.equal(reviewStatusLabel("REJECTED"), "Rejected");
  assert.equal(reviewStatusLabel("WHATEVER"), "WHATEVER");
  assert.equal(roleLabel("student"), "Student");
  assert.equal(roleLabel("teacher"), "Teacher");
  assert.equal(roleLabel("admin"), "Administrator");
  assert.equal(roleLabel("superuser"), "superuser");
});

test("Manila formatters shift across the day boundary and guard invalid input", () => {
  // 2026-12-31T16:30Z is 2027-01-01 00:30 in Asia/Manila.
  assert.match(formatAdminDate("2026-12-31T16:30:00.000Z"), /Jan 1, 2027/);
  const dateTime = formatAdminDateTime("2026-12-31T16:30:00.000Z");
  assert.match(dateTime, /Jan 1, 2027/);
  assert.match(dateTime, /12:30/);
  assert.match(dateTime, /Philippine Standard Time$/);

  assert.equal(formatAdminDate("not-a-date"), "—");
  assert.equal(formatAdminDate(null), "—");
  assert.equal(formatAdminDate(undefined), "—");
  assert.equal(formatAdminDateTime(new Date("bogus")), "—");
  assert.equal(formatDateTime(new Date("bogus")), "—");
  assert.equal(formatDateTime(null), "—");
});
