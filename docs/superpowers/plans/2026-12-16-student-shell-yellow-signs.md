# Student shell Yellow Signs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the student sidebar + top bar with a Yellow Signs terminal sign bar and always-visible destinations, student workspace only.

**Architecture:** Rewrite `StudentShell` internals (props unchanged) to render its own sign bar/search/account cluster and one responsive `<nav>`, carrying the `--sign-*` tokens on its root; move tokens off the dashboard page; switch the Settings student branch to `StudentShell`; additive `sign` variants on shared `BrandMark`/`ThemeToggle` keep Teacher/Admin untouched.

**Tech Stack:** Next.js (see `node_modules/next/dist/docs/01-app/01-getting-started/03-layouts-and-pages.md`), Tailwind arbitrary properties for `--sign-*` (Turbopack drops variable-only CSS rules — verified in the Yellow Signs build), Lucide icons, playwright-core with local Chrome for Testing.

**Spec:** `docs/superpowers/specs/2026-12-16-student-shell-yellow-signs-design.md`

## Global Constraints

- Yellow `#FFCC00` = wayfinding only: next band, due band, current destination.
- WCAG 2.2 AA light+dark; 44px targets on coarse pointers; visible focus rings; text carries meaning, never color alone.
- No changes to Teacher/Admin shells, routes, queries, or authorization.
- Production build only against a disposable database; demo work on port 3001 only.

## Review Focus

- Dual-role viewer (teacher/admin browsing `/student/*`): no search, workspace chips present, effective role label shown.
- Phone notch devices: fixed bottom nav must not cover content (safe-area padding both sides).
- Settings as student: same shell, no active destination, role label still "Student".
- Keyboard focus order: skip link → brand → search → workspace/theme/account/sign-out → nav → main.
- Long student names / avatar images: tile must not overflow or push the cluster off-screen.

---

### Task 1: Sign variants on shared BrandMark / ThemeToggle

**Files:**
- Modify: `src/components/layouts/brand-mark.tsx`
- Modify: `src/components/layouts/theme-toggle.tsx`

**Interfaces:**
- Produces: `BrandMark({ href, compact?, variant?: "default" | "sign" })` — default output byte-identical to today; `sign` renders seal on white square tile, paper text, Fira display SBHS.
- Produces: `ThemeToggle({ variant?: "default" | "sign" })` — default identical; `sign` is paper-on-panel, hover yellow fill/black icon, yellow focus ring, 44px.

- [ ] **Step 1:** Add variants (conditional class strings only; keep default strings verbatim).
- [ ] **Step 2:** `npx tsc --noEmit` clean.

### Task 2: StudentShell rewrite + nav label rename

**Files:**
- Modify: `src/components/layouts/student-shell.tsx` (full rewrite of internals; exported props unchanged)
- Modify: `src/components/layouts/workspace-config.ts:49` (`Browse subjects` → `Subjects` in `STUDENT_NAV_ITEMS` only)

**Interfaces:**
- Consumes: `SearchField`/`SearchFallback` behaviour verbatim (only classes change); `workspaceLinksForRoles(roles)` filtered `!href.startsWith("/student")`; nav active logic copied from `ShellNavItem` (`dashboard-shell.tsx:110-117`); initials logic copied from `dashboard-shell.tsx:142-148`.
- Produces: shell root `<div>` carrying all `--sign-*` arbitrary properties (copied from `student/page.tsx:59`), skip link, static `<header>` sign bar, one `<nav aria-label="Student">` (fixed bottom on `<sm`, static strip on `sm+`), content container `mx-auto w-full max-w-[1328px] px-4 py-6 pb-[calc(6rem_+_env(safe-area-inset-bottom))] sm:px-8 sm:pb-6`.

- [ ] **Step 1:** Rewrite per spec contract (icon maps: overview→Home, subjects→Book, calendar→CalendarDays, help→CircleHelp; workspace learning→BookOpen, teaching→GraduationCap, admin→ShieldCheck).
- [ ] **Step 2:** Rename label in `STUDENT_NAV_ITEMS`.
- [ ] **Step 3:** `npx tsc --noEmit` + ESLint on touched files clean.

### Task 3: Token move + Settings student branch

**Files:**
- Modify: `src/app/(protected)/student/page.tsx:59` (drop bleed/token classes from `<main>`, keep `id="main-content"`)
- Modify: `src/app/(protected)/settings/[path]/page.tsx` (student branch renders `StudentShell`; other branches keep `DashboardShell`)

**Interfaces:**
- Consumes: `StudentShell({ user, roles, children })` from Task 2 (settings watcher props already match).

- [ ] **Step 1:** Strip page `<main>` classes; verify unit test assertions (`--sign-yellow` on ContinueCard) unaffected.
- [ ] **Step 2:** Settings ternary: `role === "student"` → `StudentShell`, else existing `DashboardShell` block unchanged.
- [ ] **Step 3:** `npx tsc --noEmit`, ESLint, `npx tsx --test tests/unit/student-dashboard.test.ts` → 8/8.

### Task 4: Browser assertions + detector

**Files:**
- Modify: `tests/browser/shell-visual.spec.ts` (Subjects label on settings; student mobile: bottom-nav links visible, no sidebar toggle)

- [ ] **Step 1:** Update assertions per spec Verification.
- [ ] **Step 2:** `./.opencode/skills/impeccable/scripts/impeccable detect --json <touched files>` → `[]`.

### Task 5: Demo render + Chrome screenshots + finish review

- [ ] **Step 1:** Commit on `student-dashboard-polish`; fast-forward demo worktree `/tmp/opencode/demo-app` to HEAD.
- [ ] **Step 2:** Sign in on `http://localhost:3001`, capture phone (390×844) + desktop (1280×800) × light/dark `/student` and one subpage with Chrome for Testing via playwright-core (`executablePath=/home/jules/chrome/linux-159.0.8154.107/chrome-linux64/chrome`).
- [ ] **Step 3:** Fix anything screenshots show (overflow, contrast, spacing); re-capture.
- [ ] **Step 4:** Fresh-eyes finish-review subagent (verdict pass pattern from Yellow Signs build); apply scored fixes.
- [ ] **Step 5:** `npm test` (expect 59/1 pre-existing), `graphify update .`, final two-level report.
