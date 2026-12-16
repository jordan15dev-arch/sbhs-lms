# Student Subjects Yellow Signs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign the subjects catalogue and subject detail page into the Yellow Signs world, presentation only.

**Architecture:** Catalogue becomes sign cards with grade tiles and a restyled catalogue-only `EnrollButton`; detail becomes sign panels/rows with local sign progress bars in student-only components. All copy, hrefs, statuses, and query shapes preserved (only `gradeLevel` type plumb, already landed).

**Tech Stack:** Next.js server/client components as-is, Tailwind `--sign-*` arbitrary properties from the shell root, Lucide icons, Chrome for Testing screenshots + axe via playwright-core.

**Spec:** `docs/superpowers/specs/2026-12-16-student-subjects-yellow-signs-design.md`

## Global Constraints

- Yellow = wayfinding (bands/destination) + Grade 8 categorical tile/swatch; grade color always paired with grade text.
- WCAG 2.2 AA both modes; 44px targets; visible sign focus rings; no unicode glyph icons.
- No Teacher/Admin changes; shared `ui/*` primitives untouched.
- Demo verification on port 3001 disposable DB only.

## Review Focus

- Dual-role catalogue viewers (teacher/admin read-only): enrollment footer states still render correctly with sign chips.
- Long subject titles/descriptions and zero-lesson subjects on catalogue cards (wrap, no overflow).
- Detail page at 320px: grade tile + monumental title + tabs must not squeeze meta text illegibly.
- `details/summary` modules: keyboard operable, focus visible on summary.
- Empty states (no modules, no exam, no grade, empty score history) remain sign-styled and readable.

---

### Task 1: Catalogue sign redesign

**Files:**
- Modify: `src/app/(protected)/student/subjects/page.tsx`
- Modify: `src/components/lms/student/enroll-button.tsx` (sign classes + ArrowRight; pending label preserved)

**Interfaces:**
- Consumes: `gradeColor(gradeLevel)` tile/swatch classes; `gradeLevelLabel`.
- Produces: filter chips (active grade = tile fill, swatch only when inactive; All active = panel), subject cards (`<article>` grade tile + content + sign status chip + footer), sign empty state.

- [ ] **Step 1:** Rewrite header/chips/cards/footer per spec; drop `Card*`/`Badge` imports from the page.
- [ ] **Step 2:** Restyle `EnrollButton`.
- [ ] **Step 3:** tsc + ESLint clean; screenshot desktop/mobile.

### Task 2: Detail header + term tabs + notice banner

**Files:**
- Modify: `src/app/(protected)/student/subjects/[subjectId]/page.tsx` (header block)
- Modify: `src/components/lms/student/term-tabs.tsx` (sign chips; Lucide Check for finalized)
- Modify: `src/components/lms/student/notice-banner.tsx` (sign bordered panel)

**Interfaces:**
- Consumes: `data.subject.gradeLevel` (landed), `gradeColor`.

- [ ] **Step 1:** Header: grade tile + monumental title + sign status chip; meta line unchanged text.
- [ ] **Step 2:** Tabs/banner sign classes; min-h-11; inset focus rings.
- [ ] **Step 3:** tsc + ESLint clean.

### Task 3: Detail panels and rows

**Files:**
- Modify: detail page (Modules panel, filter chips, module details/summary, lesson rows, exam card shell, score history section)
- Modify: `assessment-list.tsx` (empty text token), `assessment-row.tsx` (sign row/link/meta)
- Modify: `grade-card.tsx` (sign panel, monumental numeral), `category-breakdown.tsx` (local sign progress bars)
- Modify: `exam-eligibility-panel.tsx` (sign progress bar, muted tokens, row borders/links)

**Interfaces:**
- Produces: sign progressbar markup with `role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow` replacing shared `Progress` in the two student components only.

- [ ] **Step 1:** Modules panel + rows (Lucide Check icons replace ✓, sr-only retained; all copy/hrefs identical).
- [ ] **Step 2:** Exam panel + grade card + score history sections.
- [ ] **Step 3:** tsc + ESLint clean.

### Task 4: Verify + review

- [ ] **Step 1:** Unit tests + `npm test` (expect 61 pass / 1 known failure), detector clean on touched files.
- [ ] **Step 2:** Screenshots catalogue+detail × phone/desktop × light/dark; axe on both pages light+dark = 0.
- [ ] **Step 3:** Fresh finish-review subagent; apply material fixes; verdict pass.
- [ ] **Step 4:** Docs (DESIGN.md exception, surface brief scope), `graphify update .`, two-level report.
