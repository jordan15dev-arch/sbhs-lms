/**
 * Pure ordering/pagination helpers for the student Sections browser.
 * Kept free of database imports so ordering rules stay unit-testable.
 */

/** Page size for the student section browser (matches PAGE_SIZE in admin-queries). */
export const STUDENT_SECTIONS_PAGE_SIZE = 20;

/**
 * Numeric key for section ordering: the SEC-24 `number` when present,
 * falling back to a trailing integer in legacy/manual names ("Section 3"),
 * so Section 1, 2, 3 … 20, 21 never sort lexicographically (Section 10
 * before Section 2). Unnumbered names sort last within their group.
 */
export function sectionNumberKey(section: { number: number | null; name: string }): number {
  if (section.number !== null) return section.number;
  const trailing = /(\d+)\s*$/.exec(section.name.trim());
  return trailing ? Number(trailing[1]) : Number.MAX_SAFE_INTEGER;
}

export type StudentSectionSortable = {
  academicYear: string;
  gradeLevel: { sortOrder: number };
  number: number | null;
  name: string;
};

/** Newest academic year first, then grade order, then numeric section order. */
export function compareStudentSections(a: StudentSectionSortable, b: StudentSectionSortable): number {
  if (a.academicYear !== b.academicYear) return a.academicYear < b.academicYear ? 1 : -1;
  if (a.gradeLevel.sortOrder !== b.gradeLevel.sortOrder) {
    return a.gradeLevel.sortOrder - b.gradeLevel.sortOrder;
  }
  const byNumber = sectionNumberKey(a) - sectionNumberKey(b);
  if (byNumber !== 0) return byNumber;
  return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
}

/** Clamp-and-slice pagination over an already-sorted list. */
export function paginateStudentSections<T>(
  rows: T[],
  page: number,
  pageSize: number = STUDENT_SECTIONS_PAGE_SIZE
): { rows: T[]; total: number; page: number; pageCount: number } {
  const total = rows.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const clamped = Math.min(Math.max(1, page), pageCount);
  return {
    rows: rows.slice((clamped - 1) * pageSize, clamped * pageSize),
    total,
    page: clamped,
    pageCount
  };
}
