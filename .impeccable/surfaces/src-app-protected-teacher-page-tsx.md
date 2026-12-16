---
version: 1
slug: "src-app-protected-teacher-page-tsx"
primary_target: "src/app/(protected)/teacher/page.tsx"
related_targets:
  - "src/app/(protected)/teacher/subjects/[subjectId]/terms/[term]/page.tsx"
  - "src/app/(protected)/teacher/modules/[moduleId]/page.tsx"
  - "src/app/(protected)/teacher/lessons/[lessonId]/page.tsx"
  - "src/app/(protected)/teacher/assessments/[assessmentId]/page.tsx"
---

# Teacher workspace surface brief — Yellow Signs alignment (impeccable, 2026-12-16)

Status: Direction approved by owner 2026-12-16 (Option 1: extend the
Student Yellow Signs system to Teacher). Spec:
`docs/superpowers/specs/2026-12-16-teacher-yellow-signs-design.md`.
Mode: **Operate** (desktop task completion; world lends type, palette,
density, one signature move only — same contract as the student brief).

## Scope and boundaries
- In: `/teacher/*` pages (dashboard, term, module, lesson, assessment),
  the teacher sign shell variant of `DashboardShell`, teacher settings
  shell branch, teacher LMS components (`subject-card`, `term-nav`,
  `submissions-table`, teacher forms, `curriculum-panel`), shared sign
  tokens/components in `src/components/sign/`, light+dark.
- Out: Student and Admin pages (StudentShell only consumes the shared
  token constant, byte-identical), data/queries (except additive
  `gradeLevel` selects), authorization, grading/finalization logic.
- Preserved: sidebar structure (groups, subjects, contextual terms,
  pending badges, footer workspace links), Academic Oversight
  read-only semantics and labelling.

## Job and audience
Teacher (desktop/laptop) opening the dashboard to grade the oldest
waiting work, then authoring modules/lessons/assessments, setting
weights, confirming curriculum readiness, and finalizing terms.
Administrator enters read-only as Academic Oversight.

## Proof targets
Baseline screenshots pre-change (done, `teacher-visual.spec.ts`);
per-stage tsc/ESLint/unit tests + detector; Phase 3 full disposable
browser run (desktop + mobile + dark + oversight), axe
serious/critical = 0 on Teacher pages, before/after visual compare.

## Constraints (builder must not re-decide)
- Yellow = wayfinding only: current sidebar destination, the
  awaiting-grading dashboard band, Grade 8 categorical tile.
- Progress is never a grade: finalized-term progress stays a labelled
  count, tabular, secondary to text.
- Oversight read-only and all server guards unchanged; text carries
  state (never colour/icon alone); visible focus; 44px targets on
  links/tabs/chips introduced by this work.
- No invented metrics, weights, or performance reporting.

## Direction contract

- **THESIS:** The teacher workspace takes the student sign system
  whole — same tokens, type, panels, and wayfinding rules — while
  keeping its sidebar of subjects and terms, because a teacher scans
  a roster of classes, not four destinations.
- **OWN-WORLD:** Schiphol yellow reserved for wayfinding, sign black,
  surface gray, grade-colour pictogram tiles, monumental humanist
  type and numerals, sentence-case labels, hairline-framed bands
  (inherited from the student surface brief).
- **STORY:** The teacher lands, follows the yellow awaiting-grading
  band to the oldest ungraded work, checks the black summary band,
  then opens a numbered grade-tile subject sign.
- **FIRST VIEWPORT:** Desktop: black sidebar with yellow current
  destination, display greeting, black summary band, sign panels.
