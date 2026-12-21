# ADR 0001 — One audited admin: unified scope, single role, unified audit event

- **Status:** Accepted (grilling session, 2026-12-10). Implemented 2026-12-10 on the working branch; migrations applied to the configured database 2026-12-10 after a verified backup (application code not yet deployed). Plan: `docs/superpowers/plans/2026-12-10-unified-admin.md`; surface brief: `.impeccable/surfaces/src-app-protected-admin-page-tsx.md`.
- **Amended 2026-12-14** (owner-approved decisions 1A/2A/3A): presentation and routing only — see the amendment at the end. Domain decisions §§2–7 are unchanged.
- **Amended 2026-12-16** (owner-approved Option C): read-only Academic Oversight for administrators; teaching writes are assigned-teacher-only and blocked during impersonation; self-service deletion disabled — see the second amendment at the end.
- **Deciders:** Product owner, via grill-with-docs interview (4 rounds, 16 decisions).
- **Amends:** `ACC-02`, `ACC-03`, `ACC-04` in
  [academic-workflows.md](../specifications/academic-workflows.md#acc--academic-access-and-authorization)
  (amended in the same change that implements this ADR).

## Context

Admin today is two disconnected surfaces with contradictory domain rules
(all statements verified in code, 2026-12-10):

| Evidence | Contradiction |
| --- | --- |
| `/admin` (`admin/page.tsx`) approves teachers/enrollments via `reviewAccess()` and writes `AccessDecision` rows | `/admin/users` (`admin-users.tsx`, Better Auth) sets roles with **no** `AccessDecision`, and never sets `teacherReview`, so the domain silently denies access the UI claims to grant |
| `src/components/providers.tsx:58` `allowMultipleRoles: false`; `admin-users.tsx:161` truncates `slice(0, 1)` | `roles.ts` parses comma-separated roles, `access-review.ts:42` **appends** `teacher` on approval, schema comment says a user "may hold both roles", tests use `admin,teacher`, and `scripts/set-role.ts` overwrites with one role |
| `admin/page.tsx:21-22` shows Approve/Reject on every row | A granted teacher/enrollment can be flipped APPROVED↔REJECTED in one click, no confirmation, no reason; `AccessDecision` has no kind, previous-status or reason fields |
| `admin/page.tsx:30-41` loads all teachers, enrollments and decisions unbounded; history prints raw UTC ISO strings (line 56) | No pending-first queue, search, filter or pagination; school time is `Asia/Manila` everywhere else |
| `dashboard/nav.tsx` links Overview/Browse/Teaching only | No Admin link exists; admin-only accounts reach `/admin` only via the `/home` redirect |
| `admin/layout.tsx` wraps with the academic shell, and `admin/[path]/page.tsx:57-76` adds a second shell + header (Dashboard / Academic access reviews / Sign Out) | `/admin/users` is double-shelled with duplicated sign-out |
| `teacher/page.tsx:38` "Subjects are created from the admin panel" | No subject-creation UI exists anywhere; only `prisma/seed.ts` creates subjects |
| `onboarding/role/actions.ts:27-31` requires `teacherReview: null` | A REJECTED teacher applicant cannot re-apply or choose Student — the account is parked at "Contact an administrator" |
| `student/subjects/actions.ts:44` upserts REJECTED enrollments with `update: {}` | A rejected enrollment can never return to PENDING |
| Schema cascades: `Subject.teacher` (201), `Enrollment.student/subject` (249-250), `Submission.student` (423), `TermGrade.student` (444) | Better Auth "Delete User" destroys subjects, submissions and grade snapshots, against the preserve-history rule |
| Sign-up has no email-domain restriction and no school-ID field exists | Anyone can request Teacher; the review row shows only an email address to judge by |
| Specs/ROADMAP say `/dashboard/admin` (`academic-workflows.md:39`) | Actual route is `/admin`; the stale path is documentation drift |
| Better Auth `adminAc` excludes the `impersonate-admins` permission | Admins already **cannot** impersonate other admins server-side; students/teachers can be impersonated, and only `Session.impersonatedBy` records it |

## Decision

### 1. Scope — one admin, both surfaces, plus subjects

The admin redesign covers **both** surfaces as one workspace —
access reviews (`/admin`) and platform user management (`/admin/users`) —
inside **one shell with section navigation: Reviews | Users | Subjects | History**.
Landing is on Reviews with pending counts. The double shell on `/admin/users`
goes away; the main nav gains an Admin link for admins (today there is none).
Admin also **creates subjects** (title, an approved teacher assignment, grade
level), resolving the false "created from the admin panel" claim by making it true.
Exact creation-field set and publish/designation timing remain open (see below).

### 2. People — everyday full admin, single role

- The Administrator is an **everyday school role**, not break-glass: create
  users, set roles, ban/unban, revoke sessions, set passwords, impersonate,
  approve/reject teachers and enrollments, create/assign subjects.
- **Exactly one role per person**: `student` XOR `teacher` XOR `admin`.
  Teacher approval remains the separate `teacherReview` gate that must read
  `APPROVED` for teacher authority to be *effective* (existing
  `academicRoles()` derivation: verified email, not actively banned, and
  teacher ⇒ `teacherReview = APPROVED`).
- Identity evidence for approvals is **name + email, full stop** — the admin
  recognises people out-of-band. No school-ID capture, no email-domain gate.
  (Accepted risk, recorded below.)
- Switching a teacher away to another role is **blocked until every subject
  they own is reassigned** to an approved teacher. Promoting a student to
  teacher ends their student access; their submissions and grade snapshots
  are preserved untouched.

### 3. Decisions — one audited path, deliberate reversals, re-request allowed

- **One canonical path:** every role grant/change, wherever initiated in the
  UI, goes through the same audited transaction as the Reviews screen.
  No silent Better Auth `set-role` bypass (except §6 bootstrap).
- Approving/rejecting a **pending** request stays one click. **Reversing** a
  decided request requires confirmation and a recorded reason.
- Reasons are **admin-internal**: stored in the audit record, never shown to
  the applicant (who keeps seeing the generic status copy). No notification
  system is introduced.
- **Re-request is allowed.** A rejected teacher applicant may re-apply
  (back to PENDING) or choose Student; a rejected enrollment re-request
  returns to PENDING. Prior decisions remain in history. (Today both are
  dead ends; building this is part of the work, not a restyle.)

### 4. Dangerous powers — kept, guarded, audited

- Impersonate (never admins — already permission-blocked), ban/unban,
  revoke sessions and set-password **all stay**, and **every use writes an
  audit record**.
- **Guarded delete:** Delete User is refused when the person has subjects,
  submissions or grades; otherwise it requires strong confirmation. Ban,
  not delete, is the ordinary way to cut access. (This resolves the cascade
  conflict without removing the capability the platform UI provides.)

### 5. Audit — one unified event log

- A **unified audit event** supersedes `AccessDecision` as the record of
  admin action: actor, action, target, subject (when relevant), internal
  reason, before/after, timestamp. Existing `AccessDecision` rows are
  **preserved/migrated**, never deleted or rewritten.
- `AccessDecision`'s defects are what force this: `decision` is the
  `ReviewStatus` enum and cannot represent ban/impersonate/set-password/
  subject-create; there is no kind, previous-status or reason field.
- History is searchable/filterable by person, subject and action, and
  timestamps display in `Asia/Manila` (stored UTC, as everywhere else).

### 6. Bootstrap & lockout

- `scripts/set-role.ts` remains the **sanctioned bootstrap exception**: the
  only way to create the *first* admin, unaudited by necessity (nobody exists
  to audit it). Documented as such; thereafter UI grants are audited (§3).
- The system **refuses to demote, ban or delete the last active admin**.
  Existing not-yourself guards in the users UI are necessary but not
  sufficient (a second admin could still strand the system).

### 7. Queue — paged, pending-first, no bulk

Reviews are a **paged queue**: pending counts, search/filter, pagination,
oldest-pending-first triage, one-by-one decisions (each keeps its
expected-status optimistic guard). **No bulk approve/reject.**

## Consequences

Build work implied by this ADR — implemented 2026-12-10:

1. Schema: unified audit event (+ migration preserving `AccessDecision`);
   internal reason storage; single-role migration of any legacy
   comma-separated `role` values (precedence rule: **open**, below).
2. Domain: role changes routed through the audited path incl. the
   reassign-subjects-first block; guarded-delete blocker check;
   re-request transitions (REJECTED → PENDING, rejected teacher may choose
   Student); last-admin guard.
3. Server queries: paged, pending-first review queues (replacing the three
   unbounded `findMany`s); audit history query with filters.
4. UI (impeccable `shape` is the next step, Operate mode): one admin shell
   and section nav, Admin link in `DashboardNav`, removal of the double
   shell on `/admin/users`, square-cornered register styling per `DESIGN.md`
   (the imported Better Auth users table/dialogs currently use `rounded-lg`
   containers, against The Square-on-the-Primitive Rule), Manila-formatted
   history, subject creation.
5. Docs: amend ACC-02/03/04, fix the stale `/dashboard/admin` references,
   and record the build in `PROGRESS.md` when it lands.

## Accepted risks (chosen knowingly in the grilling)

- **Name + email identity:** with open sign-up, a convincing stranger's
  teacher request looks identical to a real teacher's until a human
  recognises the name/email out-of-band. Mitigation is vigilance, not data.
- **Everyday impersonation of students (minors):** retained as a support
  power; accountability rests entirely on the audit record.
- **Internal-only reasons:** rejected applicants learn outcomes without
  explanations and may re-apply blindly; the school accepts the follow-up cost.

## Open details — resolved in the shape step (2026-12-10)

Recorded in the surface brief §7; builder must not re-decide:

- **OPEN-1** Highest privilege wins: `admin > teacher (only if
  teacherReview = APPROVED) > student > first parseable`; `teacherReview`
  kept only when teacher survives, else cleared.
- **OPEN-2** Draft minimal subjects: title, optional description,
  gradeLevel (7–10, default 10), exactly one approved teacher; starts
  unpublished (admin publishes later from the Subjects screen);
  `juniorHighWorkflow` designated later via the subject workspace (CUR-04).
- **OPEN-3** Copy once, legacy frozen: migration SQL copies
  `AccessDecision` → `AuditEvent`; the legacy table stays read-only and new
  writes go only to `AuditEvent`.
- **OPEN-4** Block delete on any academic history: subjects, submissions
  (as student or grader), TermGrades, finalized terms, and enrollments with
  learning progress block; bare PENDING/REJECTED enrollments do not.

## Amendment — 2026-12-14: shared dashboard shell, Overview landing

Approved by the product owner (1A/2A/3A). This amendment supersedes only the
presentation/routing parts of §1 (landing and section-nav form); the domain,
audit, and authorization decisions are untouched.

- **One shell.** Admin adopts the extracted shared `DashboardShell`
  (collapsible sidebar, SBHS branding, top bar with theme toggle, account
  footer) originating in the student workspace — the same application shell
  across roles, styled through the existing square token system
  (`DESIGN.md`, decision 1A). The legacy academic column remains for
  not-yet-migrated surfaces. Rollout is Admin first, then Teacher, then
  Student (3A); only the Admin step is in this change.
- **Routing (2A).** `/admin` becomes the **Overview** landing (real counts:
  pending teacher requests, pending enrollments, published/draft subjects,
  oldest waiting requests, recent audit activity — all via authorized
  read-only queries). The Reviews queue moves to **`/admin/reviews`**;
  legacy `/admin?queue=…&status=…&q=…&page=…` URLs redirect there with the
  query preserved. Section navigation (Overview | Reviews | Users |
  Subjects | History) lives in the sidebar with the combined pending count
  on Reviews, replacing the chip row and the duplicate `DashboardNav` row
  on Admin pages. `/admin/users`, `/admin/subjects`, and `/admin/history`
  are unchanged as routes.
- **Safeguards unchanged.** Server-side role gates, the audited domain
  transactions, reversal-with-reason, guarded delete, last-admin and
  reassign-first guards, and Asia/Manila audit display are exactly as
  implemented in Phases 1–5. Sidebar cross-workspace links are shown only
  when the verified roles permit them; no access policy changes.
- **Teacher adoption (2026-12-15, decisions 1A/2A approved for Teaching):**
  `/teacher/*` renders the same `DashboardShell` with Teaching / Subjects /
  contextual Terms sidebar groups; subject and term context resolves on
  nested module, lesson, and assessment routes from server-built id maps
  scoped by the existing dashboard authorization (owned subjects; all
  subjects for admins, whose account label stays “Administrator”). The
  Teacher home becomes an Overview (subjects, approved-enrollment rows —
  labelled as enrollments, not unique students — awaiting grading, terms
  finalized, oldest ungraded submissions, recent activity) fed only by
  read-only teacher queries. Settings (bare) and the Student shell
  generalization remain the next two steps; `AcademicShell` is deleted
  only at that final cutover.
- **Final unification (2026-12-15, Phases A–C approved):** Settings pages
  render in the active authorized workspace's shell (static per-role nav
  from `workspace-config.ts`, no extra queries); `StudentWorkspace` is
  replaced by `StudentShell` on `DashboardShell` for every academic role
  (enrolled-subjects search preserved for students only; Browse Subjects
  is read-only for non-students with enrollment authorization unchanged);
  workspace switching is centralized in `workspaceLinksForRoles()`. With
  zero remaining code references (grep-verified + browser specs per role),
  `AcademicShell` and `DashboardNav` are deleted. Every authenticated
  workspace surface now shares the one shell; onboarding/auth remain the
  intentional bare exceptions.

## Amendment — 2026-12-16: read-only Academic Oversight (Option C)

Owner-approved. Strict separation of administrative and teaching responsibilities,
preserving the single-role architecture and the unified `DashboardShell`:

- **Administrators have read-only Academic Oversight** of every subject: progress,
  assessments, grading queues, examination configurations, and finalized results
  are visible school-wide. Administrators must not author curriculum, create
  assessments, grade submissions, configure examinations, change grading weights,
  or finalize terms — enforced server-side at the viewer/writer authorization
  split (`requireSubjectTeacher`) **and** inside the term transaction
  (`lockSubjectAccess` manager branch is teacher-owner only), not by navigation
  visibility alone. This supersedes only the write scope of the teacher-adoption
  paragraph above ("all subjects for admins" now means all subjects *readable*);
  §§2–7 domain decisions are otherwise unchanged, and ACC-05 is amended to match.
- **Academic writes are blocked during impersonation** (teacher and student
  sessions alike), at the action gates and inside the transaction
  (`Actor.impersonated`); read-only support while impersonating remains permitted.
  Impersonation is not a routine workaround for teaching restrictions.
- **Oversight reads never write:** subjects seed all three `SubjectTerm` rows
  transactionally at creation; legacy missing-term oversight reads synthesize
  defaults without persisting.
- **Self-service account deletion is disabled entirely** (server endpoint and
  settings UI); closure goes through the guarded Administrator delete, which now
  also refuses to delete the last active administrator under the shared guard lock.
- Prerequisite hardening landed with this amendment: stored-state
  reassign-first checks (banned/unverified teachers included), teacher-row
  `FOR SHARE` eligibility locking on subject create/reassign, publish-time
  teacher revalidation, and the reassign form's ineligible-current-teacher option.

## Amendment — 2026-12-21: section-based enrollment (specification revision; implementation pending)

Owner instruction superseding the proposed OD-SEC-3(a) independence model
(section spec §13). **Specification revision only — no code or database
change has landed under this amendment;** current behavior remains §3's
individual subject requests until the phased implementation (roadmap
Phase 2′) ships and the Phase 5 docs cutover runs.

- **Enrollment path:** students request a **section** (the only
  student-facing enrollment method); administrators assign published,
  grade-matching subjects to sections and approve/reject/reverse section
  requests through the same audited transaction pattern (§§3/5:
  expected-status guards, reversal-with-reason, `AuditEvent` in-tx).
  Approval atomically creates the membership plus APPROVED subject
  enrollments — the ACC-04 APPROVED gate itself is unchanged.
- **Provenance & lifecycle:** enrollments record their origin
  (`SECTION_APPROVAL` attributed to the granting request vs
  `LEGACY_INDIVIDUAL` for pre-migration rows). Transfers, unassignment, and
  approval reversal revoke solely-section access to a new **REVOKED**
  status (distinct from REJECTED), preserve subjects shared between
  sections, and never delete enrollments, submissions, grades, or progress.
- **Safeguards unchanged:** single role (§2), guarded delete (§4), unified
  audit (§5), last-admin/bootstrap (§6), paged one-by-one queues with no
  bulk decisions (§7) — section requests join Reviews as a third queue.
  Details: [section management](../specifications/2026-12-20-section-management.md)
  SEC-11…17. **Phase 1b (2026-12-21, proposed):** grade levels become
  administrator-configured (not Grade-10-only); reusable subject definitions
  are distinguished from per-section offerings (the existing `Subject` row,
  own teacher/curriculum/enrollments); grade templates provision new
  sections snapshot-only (SEC-18/19/20, OD-GRD-1…6 pending owner approval).

## Glossary pointers

Terms introduced or sharpened here are defined in [../glossary.md](../glossary.md):
Administrator, Single role, Teacher request, Enrollment request, Reversal,
Re-request, Guarded delete, Audit event, Bootstrap exception, Last active admin.
