import { test } from "node:test";
import assert from "node:assert/strict";
import { academicRoles, onboardingGate, singleRole } from "@/lib/roles";

test("singleRole applies OPEN-1 highest-privilege precedence", () => {
  assert.equal(singleRole("admin,teacher", "APPROVED"), "admin");
  assert.equal(singleRole("admin,teacher", "PENDING"), "admin");
  assert.equal(singleRole("teacher,student", "APPROVED"), "teacher");
  assert.equal(singleRole("teacher,student", "PENDING"), "student");
  assert.equal(singleRole("student,teacher", null), "student");
  assert.equal(singleRole("teacher", "PENDING"), "teacher");
  assert.equal(singleRole("teacher", "REJECTED"), "teacher");
  assert.equal(singleRole(" teacher ", "APPROVED"), "teacher");
  assert.equal(singleRole("student", null), "student");
  assert.equal(singleRole(null, null), null);
  assert.equal(singleRole("bogus", null), null);
  assert.equal(singleRole("", null), null);
});

test("academicRoles returns at most one effective role", () => {
  const base = { emailVerified: true, banned: false, banExpires: null };
  assert.deepEqual(academicRoles({ ...base, role: "admin,teacher", teacherReview: "PENDING" }), ["admin"]);
  assert.deepEqual(academicRoles({ ...base, role: "admin,teacher", teacherReview: "APPROVED" }), ["admin"]);
  assert.deepEqual(academicRoles({ ...base, role: "teacher", teacherReview: "APPROVED" }), ["teacher"]);
  assert.deepEqual(academicRoles({ ...base, role: "teacher", teacherReview: "PENDING" }), []);
  assert.deepEqual(academicRoles({ ...base, role: "teacher,student", teacherReview: "PENDING" }), ["student"]);
  assert.deepEqual(academicRoles({ ...base, emailVerified: false, role: "student", teacherReview: null }), []);
  assert.deepEqual(academicRoles({ ...base, banned: true, role: "admin", teacherReview: null }), []);
});

test("onboardingGate allows re-request after rejection, parks while pending", () => {
  assert.deepEqual(onboardingGate({ role: null, teacherReview: null }),
    { canChooseStudent: true, canRequestTeacher: true, parked: null });
  assert.deepEqual(onboardingGate({ role: null, teacherReview: "PENDING" }),
    { canChooseStudent: false, canRequestTeacher: false, parked: "PENDING" });
  assert.deepEqual(onboardingGate({ role: "teacher", teacherReview: "REJECTED" }),
    { canChooseStudent: true, canRequestTeacher: true, parked: null });
  assert.deepEqual(onboardingGate({ role: null, teacherReview: "REJECTED" }),
    { canChooseStudent: true, canRequestTeacher: true, parked: null });
  assert.deepEqual(onboardingGate({ role: "student", teacherReview: null }),
    { canChooseStudent: true, canRequestTeacher: true, parked: null });
  assert.deepEqual(onboardingGate({ role: "admin", teacherReview: null }),
    { canChooseStudent: false, canRequestTeacher: false, parked: null });
  assert.deepEqual(onboardingGate({ role: "teacher", teacherReview: "APPROVED" }),
    { canChooseStudent: false, canRequestTeacher: false, parked: null });
});
