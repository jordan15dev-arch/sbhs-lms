# Student Dashboard Next-Action Refresh Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reorder and refine the Student dashboard (`/student`) so Continue learning and due-soon work come first, summary fits one compact strip, and subject cards gain a text status label and roomier grid — with no data, authorization, shell, or theme changes.

**Architecture:** Server Components only. Three presentational changes land independently: (1) a pure status-derivation helper consumed by `SubjectCard`, (2) internal refinements to `ContinueCard` plus a new `CaughtUpCard` in the same file, (3) page-level composition in `student/page.tsx` (conditional due callout, page-local summary strip, caught-up conditional, no-results panel, 3-column grid). Shared `StatCard`, queries, shells, and tokens are untouched.

**Tech Stack:** Next 16.4.6 (App Router, Server Components), React 19, Tailwind CSS 4, shadcn/ui primitives, Lucide icons, `node:test` via `tsx`, Playwright + axe-core for browser checks.

**Spec:** `docs/superpowers/specs/2026-12-16-student-dashboard-design.md`

## Global Constraints

- No new data, widgets, charts, grades display, subject re-sorting/grouping, shell/nav changes, dependencies, fonts, or theme-token changes; Teacher/Admin dashboards untouched.
- Learning completion stays separate from grades; subject order remains enrollment-descending (`enrolledAt desc`), and `?q` title-filter semantics are unchanged.
- `getStudentDashboard`, `academicPageSession`, `student-shell.tsx` header search, Prisma models, and `src/app/globals.css` tokens must not be modified.
- Keep square styling (`rounded-none`), existing oklch tokens, existing sans font, light/dark parity; status must be text + progressbar, never colour alone.
- Retain heading order (h1 greeting → h2 sections → h3 subject titles), all `progressbar` roles/`aria-label`/`aria-valuenow`, and visible focus-visible rings; Resume CTA minimum ~44px target (`min-h-11`).
- Read `node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md` and `04-linking-and-navigating.md` before modifying the page (project rule for this Next version).
- Production build (`npm run build`, which runs `prisma migrate deploy`) only against a disposable database; never against production.
- Commits: if git reports "Author identity unknown", stop and ask the owner — do not invent an identity. The working tree has pre-existing uncommitted changes to `.gitignore`, `package-lock.json`, and `package.json` test-script area may be affected: never stage whole files that contain pre-existing owner changes; stage only this plan's hunks (`git add -p`) or leave them unstaged and report.

## Review Focus

1. `percent` edge values (0, 99, 100) across Junior High (component-based) and non-JH (lesson-based) workflows, and finalized current terms where `next` is null — the status label must never contradict the "Up next" text. Pinned by Task 1 unit tests and Task 3 browser assertions.
2. `continueItem === null` has three distinct causes (all lessons complete, term finalized, no enrollments) — the caught-up panel must show only when subjects exist and must say "this term", never implying grades/completion beyond the term. Pinned by Task 2 render test and Task 3 conditional browser assertion.
3. `dueSoon === 0` vs `> 0` — header callout appears only when non-zero, while the strip always shows the count (including 0); the two must never disagree. Pinned by Task 3 browser test.
4. `?q` search states: no-results panel only for a non-empty query with zero matches; the no-enrollments state keeps precedence when there are no subjects at all. Pinned by Task 3 browser test (`?q=zzz-no-match`).
5. New interactive elements (due callout, Due-soon strip segment, Clear search) in dark mode and by keyboard — contrast/focus/target-size regressions. Pinned by Task 3 axe scan, 24px-minimum assertions pattern, and Task 4 screenshot checks light + dark.

## File Structure

| File | Responsibility | Action |
|---|---|---|
| `src/components/dashboard/subject-status.ts` | Pure `subjectStatusLabel(percent)` derivation | Create (Task 1) |
| `src/components/dashboard/subject-card.tsx` | Subject card render; consumes the helper | Modify (Task 1) |
| `src/components/dashboard/continue-card.tsx` | `ContinueCard` refinements; new `CaughtUpCard` export | Modify (Task 2) |
| `src/app/(protected)/student/page.tsx` | Page composition: header callout, summary strip, caught-up conditional, grid, no-results panel | Modify (Task 3) |
| `tests/unit/student-dashboard.test.ts` | Unit tests: status helper; SSR markup tests for both cards | Create (Tasks 1–2) |
| `tests/browser/shell-visual.spec.ts` | Student-session browser assertions + screenshots (existing Phase5 student sign-in pattern) | Modify (Task 3) |

Explicitly unchanged: `src/components/dashboard/stat-card.tsx`, `no-enrollments.tsx` (reference pattern only), `src/features/performance/student.ts`, all layouts/shells, `workspace-config.ts`, `globals.css`, Teacher/Admin pages.

---

### Task 1: Subject status derivation and SubjectCard label

**Files:**
- Create: `src/components/dashboard/subject-status.ts`
- Modify: `src/components/dashboard/subject-card.tsx` (header row ~line 9; progress row ~lines 18–19)
- Test: `tests/unit/student-dashboard.test.ts`

**Interfaces:**
- Consumes: existing `SubjectCardData` (`src/features/performance/student.ts:6-14`) — `percent: number` is the only new input.
- Produces: `subjectStatusLabel(percent: number): "Not started" | "In progress" | "Term complete"` from `@/components/dashboard/subject-status`. Task 3 relies on `SubjectCard` rendering this label as text.

- [ ] **Step 1: Write the failing test**

Create `tests/unit/student-dashboard.test.ts` (mirroring `tests/unit/terms.test.ts` style — `node:test` + `node:assert/strict`):

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { SubjectCard } from "@/components/dashboard/subject-card";
import { subjectStatusLabel } from "@/components/dashboard/subject-status";

test("0% is Not started", () => {
  assert.equal(subjectStatusLabel(0), "Not started");
});

test("partial progress is In progress", () => {
  assert.equal(subjectStatusLabel(1), "In progress");
  assert.equal(subjectStatusLabel(57), "In progress");
  assert.equal(subjectStatusLabel(99), "In progress");
});

test("100% is Term complete", () => {
  assert.equal(subjectStatusLabel(100), "Term complete");
});

test("SubjectCard renders the status label as text and in the progressbar name", () => {
  const html = renderToStaticMarkup(
    createElement(SubjectCard, {
      subject: {
        id: "s1",
        title: "Mathematics",
        gradeLevel: "GRADE_7",
        teacher: "Teacher One",
        term: "PRELIM",
        next: "Fractions",
        percent: 57,
      },
    }),
  );
  assert.match(html, /In progress/);
  assert.match(html, /Term progress 57% \(In progress\)/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test tests/unit/student-dashboard.test.ts`
Expected: FAIL — module `@/components/dashboard/subject-status` not found.

- [ ] **Step 3: Implement the helper and wire it into SubjectCard**

Create `src/components/dashboard/subject-status.ts`:

```ts
export function subjectStatusLabel(
  percent: number,
): "Not started" | "In progress" | "Term complete" {
  if (percent <= 0) return "Not started";
  if (percent >= 100) return "Term complete";
  return "In progress";
}
```

In `subject-card.tsx`: import the helper; compute `const status = subjectStatusLabel(subject.percent)`; in the existing "Term progress" row add the status as visible text next to the percentage (e.g. `<span>{status}</span>` before `<b>{subject.percent}%</b>`); change the progressbar `aria-label` to `` `Term progress ${subject.percent}% (${status})` `` keeping `role="progressbar"`, `aria-valuemin/max/now` unchanged. Slim the header: replace the fixed `h-[84px]` banner classes with a compact row (`flex items-center justify-between bg-muted px-4 py-3`), keeping the term badge and `Book` icon. Nothing else in the card changes.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx tsx --test tests/unit/student-dashboard.test.ts`
Expected: PASS (4 tests, including the SubjectCard render test).

Run: `npx eslint src/components/dashboard/subject-status.ts src/components/dashboard/subject-card.tsx tests/unit/student-dashboard.test.ts`
Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/components/dashboard/subject-status.ts src/components/dashboard/subject-card.tsx tests/unit/student-dashboard.test.ts
git commit -m "feat(student-dashboard): subject status label from term percent"
```

(If git identity is missing, stop and ask the owner per Global Constraints.)

---

### Task 2: ContinueCard refinement and CaughtUpCard

**Files:**
- Modify: `src/components/dashboard/continue-card.tsx`
- Test: `tests/unit/student-dashboard.test.ts` (append)

**Interfaces:**
- Consumes: existing `ContinueItem` type (`src/features/performance/student.ts:16-23`) — `ContinueCard({ item }: { item: ContinueItem })` signature unchanged.
- Produces: `CaughtUpCard()` (no props) exported from `@/components/dashboard/continue-card`, consumed by Task 3.

- [ ] **Step 1: Write the failing test**

Append to `tests/unit/student-dashboard.test.ts`:

```ts
import { CaughtUpCard, ContinueCard } from "@/components/dashboard/continue-card";

test("ContinueCard keeps progressbar semantics and a 44px Resume target", () => {
  const html = renderToStaticMarkup(
    createElement(ContinueCard, {
      item: { title: "Fractions", href: "/student/subjects/s1/modules/m1/lessons/l1", subject: "Mathematics", module: 4, completed: 3, total: 6 },
    }),
  );
  assert.match(html, /role="progressbar"/);
  assert.match(html, /aria-valuenow="3"/);
  assert.match(html, /Resume lesson/);
  const resumeClass = html.match(/<a[^>]*class="([^"]*)"[^>]*>[\s\S]*?Resume lesson/)?.[1] ?? "";
  assert.match(resumeClass, /min-h-11/);
});

test("CaughtUpCard says nothing new to resume this term and links to subjects", () => {
  const html = renderToStaticMarkup(createElement(CaughtUpCard));
  assert.match(html, /nothing new to resume this term/i);
  assert.match(html, /href="\/student\/subjects"/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test tests/unit/student-dashboard.test.ts`
Expected: FAIL — `CaughtUpCard` is not exported (and/or Resume link has no `min-h-11`).

- [ ] **Step 3: Implement**

In `continue-card.tsx`:
- `ContinueCard`: keep props, section `aria-label="Continue learning"`, progressbar markup/aria, and href. Reduce visual weight: icon tile `size={56}` → smaller (e.g. `size={40}` with `p-3`), section `min-h-[168px]` → remove fixed minimum (keep `p-6`, `flex-wrap`, `gap-5`), eyebrow/badge/title markup otherwise unchanged. Add `min-h-11` to the Resume `Link` classes (keep existing padding/colours/focus classes).
- Add `export function CaughtUpCard()` rendering a `section` with `aria-label="Continue learning"` and the same outer classes as `ContinueCard` minus the icon: badge text "Continue learning", heading text containing "nothing new to resume this term" (e.g. "You're all caught up — there is nothing new to resume this term."), supporting sentence pointing at the subjects below, and one link styled like the Resume CTA (`min-h-11`) to `/student/subjects` labelled "Browse subjects". No progressbar (there is no next lesson).

- [ ] **Step 4: Run test to verify it passes**

Run: `npx tsx --test tests/unit/student-dashboard.test.ts`
Expected: PASS (all tests including Task 1).

Run: `npx eslint src/components/dashboard/continue-card.tsx tests/unit/student-dashboard.test.ts`
Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/components/dashboard/continue-card.tsx tests/unit/student-dashboard.test.ts
git commit -m "feat(student-dashboard): refine continue band, add caught-up panel"
```

---

### Task 3: Student page composition and browser verification

**Files:**
- Modify: `src/app/(protected)/student/page.tsx` (header ~lines 24–29, summary ~lines 31–36, subjects ~lines 37–49)
- Modify: `tests/browser/shell-visual.spec.ts` (student section ~lines 48–63, inside the existing Phase5 student context)

**Interfaces:**
- Consumes: `ContinueCard`, `CaughtUpCard` (Task 2), `SubjectCard` with status label (Task 1), existing `data` from `getStudentDashboard` (`{ subjects, continueItem, stats: { lessonsCompleted, averageCompletion, dueSoon } }`), existing `NoEnrollments`, existing `Empty` primitives (`@/components/ui/empty`), `Clock` icon already imported.
- Produces: no new exports; default `StudentDashboardPage` signature unchanged.

- [ ] **Step 1: Read the required Next docs**

Read `node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md` and `04-linking-and-navigating.md`; confirm nothing in this task requires client components (it must not add any).

- [ ] **Step 2: Write the failing browser test**

In the existing student-context block of `shell-visual.spec.ts`, after the greeting assertion and before the desktop screenshot, add (new import at top: `import AxeBuilder from "@axe-core/playwright";`):

```ts
// Refreshed student dashboard: summary strip replaces the 4 StatCards.
const summary = studentPage.getByRole("region", { name: "Summary" });
await expect(summary.getByText("Subjects enrolled")).toBeVisible();
await expect(summary.getByText("Lessons completed")).toBeVisible();
await expect(summary.getByText("Average progress")).toBeVisible();
await expect(summary.getByText("Due soon")).toBeVisible();

// Exactly one continue state: Resume link, caught-up panel, or no subjects.
const continueStates = studentPage
  .getByRole("link", { name: /Resume lesson/ })
  .or(studentPage.getByText(/nothing new to resume this term/i))
  .or(studentPage.getByText("No subjects yet"));
await expect(continueStates.first()).toBeVisible();

// Due callout in the header appears iff the strip count is non-zero.
const dueText = await summary.getByText("Due soon").locator("..").innerText();
const dueCount = Number(dueText.match(/\d+/)?.[0] ?? "-1");
const dueCallout = studentPage.getByRole("link", { name: /\d+ due in the next 7 days/i });
if (dueCount > 0) {
  await expect(dueCallout).toBeVisible();
  await expect(dueCallout).toHaveAttribute("href", "/student/calendar");
} else {
  await expect(dueCallout).toHaveCount(0);
}

// Axe: no serious/critical violations on /student (same tags as a11y-visual.spec.ts).
const results = await new AxeBuilder({ page: studentPage })
  .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
  .analyze();
expect(
  results.violations.filter((v) => v.impact === "serious" || v.impact === "critical"),
).toEqual([]);

// No page-level horizontal overflow at desktop width.
const overflow = await studentPage.evaluate(() => {
  const el = document.scrollingElement;
  return el ? { scrollWidth: el.scrollWidth, clientWidth: el.clientWidth } : null;
});
if (overflow) {
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);
}

// Search no-results panel (new behaviour; fails against the old plain paragraph).
await studentPage.goto("/student?q=zzz-no-match");
await expect(studentPage.getByRole("heading", { name: /No subjects match/ })).toBeVisible();
await expect(studentPage.getByRole("link", { name: /Clear search/ }).first()).toBeVisible();
await studentPage.goto("/student");
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx playwright test tests/browser/shell-visual.spec.ts`
Expected: FAIL (requires the Phase5 browser harness per `tests/browser/env-setup.ts`; if the harness/database is unavailable, record that and proceed to Step 4 only with owner approval, keeping this test for Task 4).

- [ ] **Step 4: Implement page composition**

In `student/page.tsx` only (data fetching, `connection()`, `academicPageSession(["student"])`, greeting computation, and `?q` handling unchanged):

1. **Header:** keep date/greeting/subtext; when `data.stats.dueSoon > 0`, render a link styled like existing text links (`font-semibold underline-offset-4 hover:underline focus-visible…ring`) with `Clock` icon aria-hidden and text `` `${dueSoon} due in the next 7 days` `` to `/student/calendar`, placed beside the greeting (flex wrap row).
2. **Continue slot:** `{data.continueItem ? <ContinueCard item={data.continueItem} /> : data.subjects.length > 0 ? <CaughtUpCard /> : null}` — the existing `NoEnrollments` ternary below keeps precedence for zero subjects.
3. **Summary strip:** replace the 4-`StatCard` grid with one `section` (`aria-label="Summary"`, `border bg-card`, `grid grid-cols-2 lg:grid-cols-4`): segments are label (xs muted uppercase) + value (2xl/3xl tabular-nums) for Subjects enrolled (`data.subjects.length`), Lessons completed (`data.stats.lessonsCompleted`), Average progress (`` `${data.stats.averageCompletion}%` ``), Due soon (`data.stats.dueSoon`). The Due soon segment is a `Link` to `/student/calendar` (whole segment clickable, visible focus ring, `h-full`). Remove now-unused icon imports (`Book`, `Check`, `ChartColumn`) and `StatCard` import from this page; keep `Clock` for header/strip.
4. **Subjects grid:** change `xl:grid-cols-4` → `xl:grid-cols-3`; add `id="subjects"` to the section (heading row/View all/Clear search logic unchanged).
5. **No-results:** when query non-empty and no subject matches, render an `Empty` panel (same primitives as `NoEnrollments`): title `` `No subjects match “${query}”` ``, description suggesting browsing subjects, content link "Clear search" → `/student`. Remove the old plain `<p role="status">` line.

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx playwright test tests/browser/shell-visual.spec.ts`
Expected: PASS; screenshots `shell-student-desktop.png` / `shell-student-mobile.png` regenerated under `tests/browser/screenshots/` — visually confirm order: header (+due callout if any) → continue band → strip → 3-col subjects; mobile stacks identically.

Run: `npx eslint "src/app/(protected)/student/page.tsx" tests/browser/shell-visual.spec.ts`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add "src/app/(protected)/student/page.tsx" tests/browser/shell-visual.spec.ts
git commit -m "feat(student-dashboard): next-action page composition"
```

---

### Task 4: Full verification and wrap-up

**Files:**
- Modify: none expected (fixes only, in files already listed above)
- Test: all suites below

**Interfaces:**
- Consumes: Tasks 1–3 deliverables.
- Produces: verified branch ready for review; final commit(s) only.

- [ ] **Step 1: Unit and repo tests**

Run: `npx tsx --test tests/unit/student-dashboard.test.ts`
Expected: PASS.
Run: `npm run lint`
Expected: no errors.
Run: `npm test`
Expected: PASS (existing suite; note the new unit file is not yet in the `npm test` script list — that file has pre-existing owner changes, so do not edit/commit `package.json` in this plan; flag it for the owner to add `tests/unit/student-dashboard.test.ts` to the script when reconciling).

Run: `npx tsc --noEmit`
Expected: no type errors.

Build check: only if a disposable database is available in this environment, run `npm run build` (it executes `prisma migrate deploy` first) and record the result; otherwise record "production build not run — no disposable database available" as a known gap. Never run it against production.

- [ ] **Step 2: Browser suite**

Run: `npx playwright test tests/browser/shell-visual.spec.ts`
Expected: PASS (incl. axe on `/student`, overflow, no-results panel). Teacher/Admin captures in the same spec must be visually unchanged.

- [ ] **Step 3: Manual responsive + theme check**

Using the regenerated screenshots and, if needed, the dev server session from the Phase5 harness: inspect `/student` at 375 / 768 / 1024 / 1440 widths in light and dark — no horizontal scroll, strip wraps 2×2 only on small screens, subject grid 1→2→3 columns, focus ring visible on due/Clear-search/Resume/subject links, status text readable (not colour-only). Code-inspect the continue slot in `student/page.tsx` to confirm precedence: `continueItem` → `CaughtUpCard` (only when `subjects.length > 0`) → existing `NoEnrollments` for zero subjects (the seeded browser student cannot exercise the zero-subjects branch). Record any fix as a small follow-up commit touching only the files above.

- [ ] **Step 4: Graph and status hygiene**

Run: `graphify update .`
Expected: graph refreshed. Inspect `git status --short`: commit `graphify-out/graph.json` only if it changed (`chore(graph): update knowledge graph`); confirm pre-existing owner modifications (`.gitignore`, `package-lock.json`, any `package.json` script edits) remain unstaged and untouched by this work.

- [ ] **Step 5: Final commit (only if Step 3–4 produced changes)**

```bash
git add <only the specific fixed files>
git commit -m "fix(student-dashboard): responsive/theme verification fixes"
```

Then report: commits per task, exact test results, screenshot locations, and the pending owner action (optional `npm test` script registration).
