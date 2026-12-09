# Student overview and deadlines implementation plan

**Goal:** Match the approved student overview prototype and connect its Due soon card to a usable calendar.

**Architecture:** Keep the shell and cards in the existing Next.js dashboard. Use one server-side Prisma assessment filter for the agenda and seven-day count.

**Tech stack:** Next.js App Router, React, Prisma, Tailwind CSS, Lucide.

**Spec:** [Approved student overview design](../specs/2026-12-09-student-overview-design.md)

## Global constraints

Use trusted student identity and approved enrollments. Preserve other role dashboards, exam eligibility checks, and grade snapshots. No migration or invented academic data. Only run the production build against a disposable database.

## Tasks

- [ ] **Deadlines.** In `src/features/performance/student-deadlines.ts`, share a filter for upcoming `dueAt` values in approved subjects and active terms, enforcing curriculum visibility. Exclude work already submitted or graded by this student and closed submission windows. Implement `countDueSoon(studentId, now)` over `[now, now + 7 days)` and `getUpcomingDeadlines(studentId, now)` sorted by deadline and ID. Return assessment ID, subject, title and due time. Replace the streak calculation in `src/features/performance/student.ts`. Verify boundary times, draft versus submitted work, empty results, unpublished material, and another student's enrollments using isolated fixtures.
- [ ] **Calendar.** Add `src/app/(protected)/student/calendar/page.tsx`. Require a student session, group deadlines by Philippine local date, use existing LMS time formatting, and link to `/dashboard/student/assessments/[assessmentId]`. Test an empty agenda and deadlines on either side of local midnight.
- [ ] **Overview.** Update `src/app/(protected)/student/page.tsx` and components in `src/components/dashboard/`. Keep the shared session gate in `src/app/(protected)/layout.tsx`, rendering student navigation only on student routes. Implement the reference layout, functional calendar card, real lesson resume link, subject links and empty states. Keep role-specific navigation and sign-out reachable. Check long titles, no enrollments, completed subjects and keyboard navigation.
- [ ] **Verification.** Run TypeScript, targeted ESLint and `npm test`. Compare the signed-in overview against the source PNG at its native dimensions; also inspect a 390px mobile viewport and exercise each navigation destination. Record any checks blocked by missing credentials or database access.
