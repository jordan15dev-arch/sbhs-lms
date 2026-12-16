# Teacher Dashboard and Navigation — As-Built Verification Plan

> **As-built plan (written 2026-12-16, after implementation).** This plan
> records how the behavior in
> `../specs/2026-12-16-teacher-dashboard-and-navigation-design.md` was
> verified against the shipped code. It is not a historical execution
> record and invents no implementation history; task outcomes cite the
> evidence actually gathered during the 2026-12-16 alignment work.

## Global Constraints

- Documentation only; `academic-workflows.md` stays the single functional authority (cross-reference `ACC-*`, never restate rules).
- Evidence must come from current code/tests, not from the 2026-12-04 design or superseded PROGRESS entries.
- Browser verification only on the disposable Phase 5 environment; production data untouched.

## Review Focus

- Dashboard figure semantics match `teacher-queries.ts` (especially “enrollments, not unique students”).
- Sidebar context resolution covers nested routes without subject segments (`getTeacherNavContext` id maps).
- Viewer-role shell selection holds for student routes, settings, and staff workspaces; student-only routes enforce server-side.

### Task 1: Dashboard and query evidence

- Read `teacher/page.tsx` + `getTeacherDashboard` / `pendingGradingQueue` / `recentTeachingActivity`; confirm totals, anchor links, yellow-band condition (awaiting > 0), and empty-state copy.
- Confirm `TeacherSubjectCard` fields (grade tile, counts, finalized x-of-3) and that progress is labeled a term count, never a grade.

### Task 2: Navigation and shell-selection evidence

- Trace `TeacherShell.resolveContext` (pathname segments + server id maps) and `DashboardShell` nav groups/badges/`aria-current`.
- Trace shell selection in `student/layout.tsx` and `settings/[path]/page.tsx` (student → StudentShell, teacher → sign shell, admin → default shell) and `workspaceLinksForRoles` filtering.

### Task 3: Browser verification (recorded outcomes)

- `teacher.spec.ts` — overview stats, sidebar/term navigation, catalogue in Teacher shell (no Deadlines/Help), role-aware direct-URL redirects, teacher deadline fields present.
- `unified-shell.spec.ts` — admin catalogue shell, direct calendar/help redirects.
- `shell-visual.spec.ts` — student shell/navigation unchanged.
- Teacher Yellow Signs Phase 3 run: dashboard desktop/mobile/dark captures inspected; three screenshot defects fixed and re-verified (commit `1352d5b`).
