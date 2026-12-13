---
version: 1
slug: "src-app-protected-admin-page-tsx"
primary_target: "src/app/(protected)/admin/page.tsx"
related_targets: ["src/app/(protected)/admin/[path]/page.tsx"]
---

# Admin surface brief — unified admin workspace (shape, 2026-12-10)

Status: **Confirmed 2026-12-10** (explicit confirmation in shape session). Building per ADR 0001 plan.
Authority: ADR 0001 (`docs/decisions/0001-unified-admin-domain-model.md`, Accepted)
+ glossary (`docs/glossary.md`) + confirmed answers below (OPEN-1..4).
Visual authority: incumbent `DESIGN.md` — "The Class Register", square-on-the-
primitive, Register Indigo reserved for the one primary action/active state.
Mode: **Operate** (desktop/laptop, task completion outranks expression).

## 1. Job and audience

- Everyday Administrator (single role `admin`, verified, not banned) arrives
  from the main nav or `/home` redirect to clear a pending queue and run the
  school's user/subject administration. Success = pending triaged oldest-first,
  every consequential action audited once, no history destroyed.

## 2. Outcome and proof

- One workspace, one shell: **Reviews | Users | Subjects | History**, landing
  on Reviews with pending counts. `/admin` (reviews) and `/admin/users`
  (Better Auth users) cease to be two surfaces with two rulebooks.
- Every role grant/change goes through one audited transaction; no silent
  `set-role` bypass from the UI. Proof targets: tests for reversal-with-reason,
  re-request (REJECTED → PENDING, rejected teacher may choose Student),
  reassign-subjects-first, last-active-admin guard, guarded delete.

## 3. Selected direction

- **Refinement inside the established world, not a replacement.** No concept
  roll, no new palette/type/radius. The imported Better Auth users dialect
  (rounded containers, duplicate shell/header/sign-out on `/admin/users`)
  is removed; shared square register primitives replace it.
- Sequence: pending counts → paged pending-first queue (search/filter,
  oldest first, one-by-one, expected-status guard kept, **no bulk**) →
  decision (one click from PENDING; **reversal = confirmation + internal
  reason**) → Users (audited role/ban/impersonate/set-password/revoke,
  guarded delete) → Subjects (create + assign) → History (searchable,
  `Asia/Manila` display, stored UTC).

## 4. Scope and boundaries

- **In:** both admin surfaces unified; Admin link in `DashboardNav`; subject
  creation by admin; unified `AuditEvent`; single-role migration; re-request
  transitions; spec fixes (ACC-02/03/04, stale `/dashboard/admin`).
- **Out / untouched:** student & teacher dashboards, grading/finalization,
  curriculum workflow, onboarding copy beyond re-request paths, notifications
  (none introduced), school-ID/domain gates (explicitly rejected, ADR §2).
- Anti-goals: bulk approve/reject; showing internal reasons to applicants;
  treating stored role string as permission (effective role stays derived).

## 5. States and ranges

- Teacher queue + enrollment queue independently, each paged; empty-queue,
  no-results-filter, stale-form ("changed, refresh"), and blocked-action
  (reassign-first / last-admin / guarded-delete) states are first-class.
- Scale assumption: school-sized rosters (hundreds, not millions) — paging
  is about scanability and unbounded-query removal, not horizontal scale.
  Exact page size is a builder detail, not policy.

## 6. Interaction and layout

- Section nav persists across Reviews/Users/Subjects/History; pending counts
  visible on Reviews nav item. History filters by person, subject, action.
- Reversal and guarded-delete are the only confirmation+reason moments;
  guarded delete names its blockers (subjects, submissions as student or
  grader, TermGrades, finalized terms, enrollments with progress) and
  steers to Ban. Impersonate never targets admins (already server-blocked).

## 7. Constraints and resolved opens (builder must not re-decide)

- **OPEN-1 — Highest privilege wins:** `admin > teacher (only if
  teacherReview=APPROVED) > student > first parseable`; `teacherReview`
  kept only when teacher survives, else `null`.
- **OPEN-2 — Draft minimal subjects:** title, optional description,
  gradeLevel (7–10, default 10), exactly one approved teacher; starts
  unpublished; `juniorHighWorkflow` designated later via existing
  subject-workspace manager action (CUR-04), not at creation.
- **OPEN-3 — Copy once, legacy frozen:** migration SQL copies
  `AccessDecision` → `AuditEvent` (decision → action e.g.
  `TEACHER_APPROVED`; reason/before = null); table kept read-only, new
  writes only to `AuditEvent`. No dual-write, no permanent union.
- **OPEN-4 — Block delete on any academic history:** subjects, submissions
  (student or grader), TermGrades, finalized terms, enrollments with
  LessonProgress/submissions block; bare PENDING/REJECTED enrollments
  without progress do not.
- Bootstrap exception unchanged: `scripts/set-role.ts` creates the first
  admin only. Last active admin (verified, not banned) cannot be demoted,
  banned, or deleted.
- Accessibility: WCAG 2.2 AA patterns already incumbent (landmarks, labels,
  visible focus) preserved and extended; no conformance claim.

## Build order (for the later build step, per ADR Consequences)

1. Schema: `AuditEvent` + copy migration + single-role migration (OPEN-1).
2. Domain: audited role path, reversal/re-request, reassign-first,
   last-admin guard, guarded delete.
3. Server queries: paged pending-first queues; filtered history.
4. UI: one shell + section nav, Admin nav link, subject creation,
   Manila timestamps, square styling, double-shell removal.
5. Docs: amend ACC-02/03/04, fix `/dashboard/admin`, record in `PROGRESS.md`.
   Production-build test only against a disposable database.

## Direction contract

- THESIS: One register for the school's people: pending names first, every consequential act written once in the same ledger. Refuses the two-desk arrangement (reviews at one desk, user powers at another, neither seeing the other).
- OWN-WORLD: The Class Register as-is: square-on-the-primitive shared components, hairline borders, Register Indigo spent only on the single primary action or active section, tabular numbers for counts and dates. No new palette, type, or radius.
- STORY: The administrator lands on Reviews, sees pending counts, and works the oldest waiting names one by one. Reversals pause for a reason kept only in the ledger. Users, Subjects, and History are the same desk turned sideways.
- FIRST VIEWPORT: Staff column (max-w-5xl): shell header, section nav with Reviews active and pending counts, queue selector with status chips and search, then the first pending rows with Approve/Reject at the right edge. A reversal opens its reason dialog in place.
- FORM: seed: none (pinned) "one shell with section navigation: Reviews | Users | Subjects | History" (ADR 0001 §1) inside "The Class Register" (DESIGN.md): link-paged queues, chip filters, square dialogs.
- FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
