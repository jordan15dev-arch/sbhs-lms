import assert from "node:assert/strict";
import { test } from "node:test";

import {
  compareStudentSections,
  paginateStudentSections,
  sectionNumberKey,
  STUDENT_SECTIONS_PAGE_SIZE
} from "@/lib/lms/student-sections";

const section = (overrides: {
  name: string;
  number?: number | null;
  academicYear?: string;
  sortOrder?: number;
}) => ({
  name: overrides.name,
  number: overrides.number ?? null,
  academicYear: overrides.academicYear ?? "2028-2029",
  gradeLevel: { sortOrder: overrides.sortOrder ?? 10 }
});

test("sectionNumberKey prefers the stored number, then a trailing name integer", () => {
  assert.equal(sectionNumberKey({ number: 21, name: "Section 21" }), 21);
  assert.equal(sectionNumberKey({ number: null, name: "Section 3" }), 3);
  assert.equal(sectionNumberKey({ number: null, name: "Orchid" }), Number.MAX_SAFE_INTEGER);
});

test("numbered sections sort 1, 2, 3 … 20, 21 numerically, not lexicographically", () => {
  const shuffled = [21, 10, 2, 20, 1, 3].map(n => section({ name: `Section ${n}`, number: n }));
  const sorted = [...shuffled].sort(compareStudentSections).map(s => s.number);
  assert.deepEqual(sorted, [1, 2, 3, 10, 20, 21]);
});

test("legacy Section N names interleave numerically with numbered sections", () => {
  const rows = [
    section({ name: "Section 10" }),
    section({ name: "Section 2", number: 2 }),
    section({ name: "Section 1" })
  ];
  assert.deepEqual(
    rows.sort(compareStudentSections).map(s => s.name),
    ["Section 1", "Section 2", "Section 10"]
  );
});

test("ordering is newest year first, then grade order, then section number", () => {
  const rows = [
    section({ name: "Section 1", number: 1, academicYear: "2026-2027" }),
    section({ name: "Section 1", number: 1, academicYear: "2028-2029", sortOrder: 9 }),
    section({ name: "Section 1", number: 1, academicYear: "2028-2029", sortOrder: 7 })
  ];
  const sorted = [...rows].sort(compareStudentSections);
  assert.deepEqual(
    sorted.map(s => `${s.academicYear}/${s.gradeLevel.sortOrder}`),
    ["2028-2029/7", "2028-2029/9", "2026-2027/10"]
  );
});

test("pagination slices by page, reports totals, and clamps out-of-range pages", () => {
  const rows = Array.from({ length: STUDENT_SECTIONS_PAGE_SIZE + 1 }, (_, i) => i + 1);
  const first = paginateStudentSections(rows, 1);
  assert.equal(first.total, STUDENT_SECTIONS_PAGE_SIZE + 1);
  assert.equal(first.pageCount, 2);
  assert.equal(first.rows.length, STUDENT_SECTIONS_PAGE_SIZE);
  assert.deepEqual(paginateStudentSections(rows, 2).rows, [STUDENT_SECTIONS_PAGE_SIZE + 1]);
  assert.equal(paginateStudentSections(rows, 99).page, 2);
  assert.equal(paginateStudentSections([], 3).page, 1);
  assert.deepEqual(paginateStudentSections([], 1).rows, []);
});
