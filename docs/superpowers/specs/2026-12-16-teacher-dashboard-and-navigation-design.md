# Teacher dashboard and navigation (design)

Status: As-built specification, written 2026-12-16 from the current
implementation (see the paired as-built verification plan
`docs/superpowers/plans/2026-12-16-teacher-dashboard-and-navigation.md`).
Visual contract: `2026-12-16-teacher-yellow-signs-design.md` and the
scoped exception in `DESIGN.md`. Functional rules stay single-sourced
in [academic-workflows.md](../../specifications/academic-workflows.md)
(`ACC-*`); this spec describes surfaces, data, and navigation only.

## Intent

Describe what the teacher sees first and how every workspace route is
delivered to the right viewer: the `/teacher` dashboard composition,
the sign-variant sidebar and its contextual groups, and the
viewer-role shell selection that keeps student navigation out of
teacher/admin workspaces.

## Goals

- Dashboard data semantics: what each figure counts and where it links.
- Navigation structure: groups, pending badges, subject/term context
  resolution on nested routes, footer/workspace links.
- Role-aware delivery: which shell each viewer gets per route family,
  and which routes are student-only server-side (not merely unlinked).

## Non-goals

- Visual design (Yellow Signs spec owns it; `DESIGN.md` owns tokens).
- Authorization *rules* (ACC-01…05 own them; this spec only maps them
  to routes). No new performance features: Priority 5 reporting remains
  **planned, not implemented** (see § Performance surfaces).

## Design contract (as built)

- **Dashboard** (`src/app/(protected)/teacher/page.tsx`, queries in
  `src/lib/lms/teacher-queries.ts`): greeting by Manila hour; summary
  band with four figures — subjects managed (all subjects for admins),
  **approved enrollments = sum of per-subject approved rows, explicitly
  not unique students**, awaiting-grading total, finalized-term total
  (3 terms per subject). The subjects and awaiting figures anchor-link
  to `#subjects` / `#awaiting-grading`; a yellow wayfinding band renders
  only when awaiting > 0. Below: awaiting-grading queue (oldest first;
  each row links to its assessment page), recent teaching activity
  (submitted/graded events), and the managed-subjects grid
  (`TeacherSubjectCard`: grade tile, counts, finalized x-of-3 progress
  — a term count, never a grade). Empty states are sign panels.
- **Shell** (`TeacherShell` → `DashboardShell variant="sign"`): groups
  are Teaching (admins: "Academic Oversight") → Overview (exact);
  Subjects (every authorized subject — owned for teachers, all for
  admins — with tabular pending-grading badges, text-carried);
  a contextual Terms group that appears only inside a subject.
  Subject/term context resolves from the pathname on
  `/teacher/subjects/:id/terms/:term…` routes and from server-built id
  maps (`getTeacherNavContext`) on nested module/lesson/assessment
  routes whose URLs carry no subject segment; the sidebar highlights
  via `isActive`, never URL segments alone.
- **Cross-workspace links** come from `workspaceLinksForRoles()`
  (verified session roles only): Browse subjects (any academic
  viewer), Teaching or Academic Oversight, Administration, My learning
  (students only). Each shell filters out its own home.
- **Viewer-role shell selection** (chrome follows the viewer; page
  gates decide access):
  | Route family | Student viewer | Teacher viewer | Admin viewer |
  | --- | --- | --- | --- |
  | `/student/*` | `StudentShell` | Teacher sign shell | Admin `DashboardShell` (default) |
  | `/settings/*` | `StudentShell` | Teacher sign shell | Admin `DashboardShell` |
  | `/teacher/*` | — (gate → onboarding) | Teacher sign shell | Teacher sign shell, read-only (ACC-05) |
  | `/admin/*` | — | — | Admin `DashboardShell` |
  | `/student/subjects` (catalogue) | read-only rules below are n/a — enrollment available | Teacher sign shell, read-only | Admin shell, read-only |
  `/home` is the legacy dispatcher (student, then teacher, then admin
  by `includes`); layouts use `effectiveRole()` (admin > teacher >
  student). In this single-role app the two agree.
- **Student-only routes are enforced server-side**, not by hiding
  links: dashboard/calendar/help gate on `academicPageSession(["student"])`;
  subject/module/lesson/assessment pages on
  `requireSession(["student"])` plus approved-enrollment queries.
  Non-student direct URLs redirect (forbidden → onboarding dispatcher,
  which bounces approved staff onward; subject pages → sign-in).
  Student destinations (Deadlines, Help, My learning) render only for
  student viewers. The catalogue is the one shared route: any academic
  session may read it; enrollment controls render only for students
  (ACC-04), everyone else sees a read-only catalogue.
- **Performance surfaces (current, implemented):** the four dashboard
  totals, awaiting-grading count/queue, recent activity, per-subject
  finalized-term counts, and per-assessment overview counts (specified
  in the assessment spec). There is **no** teacher grade book, roster
  report, reconciliation view, report card, or transmutation —
  Priority 5 remains planned (`ROADMAP.md`).

## Behaviour preserved (checklist)

- [ ] Dashboard figures match the authorized queries for teacher and admin scopes
- [ ] Sidebar subject/term highlighting correct on nested routes without subject segments
- [ ] Pending-grading badges are text + tabular numbers, never color alone
- [ ] Teacher/admin see no Deadlines/Help/My-learning navigation anywhere
- [ ] Direct student-only URLs redirect for teacher/admin (browser-verified)
- [ ] Catalogue read-only for non-students; enrollment unchanged for students

## Verification

- `tests/browser/teacher.spec.ts` (overview stats, sidebar + term
  navigation, catalogue shell, role-aware navigation case),
  `tests/browser/unified-shell.spec.ts` (admin catalogue + direct-URL
  redirects), `tests/browser/shell-visual.spec.ts` (student shell
  unchanged), `tests/browser/teacher-visual.spec.ts` (dashboard
  captures). All on the disposable Phase 5 environment.
