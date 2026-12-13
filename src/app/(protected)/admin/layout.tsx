import { connection } from "next/server";

import AcademicShell from "@/components/layouts/academic-shell";
import { AdminSectionNav } from "@/components/lms/admin/admin-section-nav";
import { academicPageSession } from "@/lib/lms/access";
import { pendingCounts } from "@/lib/lms/admin-queries";

// Reads the session cookie, so this route can't be prerendered into the
// static shell — let it block and render per request instead.
export const instant = false;

/**
 * The one admin shell (ADR 0001 §1): the shared academic shell plus the
 * Administration section nav. Every /admin/* page — reviews, users,
 * subjects, history — renders inside this single shell; the former double
 * shell on /admin/users is gone.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await connection();
  await academicPageSession(["admin"]);
  const counts = await pendingCounts();
  return (
    <AcademicShell>
      <AdminSectionNav pendingTotal={counts.teachers + counts.enrollments} />
      {children}
    </AcademicShell>
  );
}
