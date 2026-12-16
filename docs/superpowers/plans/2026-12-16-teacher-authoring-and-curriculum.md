# Teacher Authoring and Curriculum — As-Built Verification Plan

> **As-built plan (written 2026-12-16, after implementation).** Records
> how the behavior in
> `../specs/2026-12-16-teacher-authoring-and-curriculum-design.md` was
> verified. Not a historical execution record; outcomes cite evidence
> actually gathered during the 2026-12-16 alignment work.

## Global Constraints

- Documentation only; curriculum/exam *rules* remain single-sourced as `CUR-*` / `EXM-*` in `academic-workflows.md` — this plan verifies surfaces against them, never restates them as new requirements.
- Preserve historical records: synthesized oversight terms must still persist nothing (verified, not assumed).

## Review Focus

- Term-page section order and the single `readOnly = finalized || isAdminViewer` derivation.
- Module/lesson page forms and read-only substitutions (including the oversight raw-content rendering on lessons).
- Curriculum-panel states: undesignated, designated, frozen (exam-started / term-exam submission / finalized), synthesized legacy term.

### Task 1: Term/module/lesson surface evidence

- Read term, module, and lesson pages plus `teacher-queries.ts` page loaders; confirm current-term redirect, jump-nav condition (>1 module), pending-count aggregation, and create-form hiding under read-only.

### Task 2: Curriculum-panel evidence

- Read `curriculum-panel.tsx` end-to-end: designation gate, per-position details (missing modules), slot compatibility options, published/required defaults, schedule + readiness forms, `effectiveReadOnly`/`frozen` derivation, synthesized-term branch (no persisted row → defaults only).

### Task 3: Browser verification (recorded outcomes)

- `teacher.spec.ts` — term navigation between terms; oversight term read-only (weights disabled, no finalize/create/curriculum controls, undesignated note); legacy FINALS oversight renders defaults and persists nothing across refresh; impersonated-teacher weights submit refused with stored weights unchanged.
- PostgreSQL workflow cases for CUR-01…06 (workflows §8) — slot constraints, stale readiness, concurrent exam starts.
- `teacher-visual.spec.ts` — term/module/lesson/curriculum captures before/after the Yellow alignment.
