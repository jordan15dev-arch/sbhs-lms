# SBHS LMS documentation

Product and implementation documents live under `docs/superpowers/`.

## Current milestone

**Terms, Assessments & Grading — Science 10 vertical slice.**

The first milestone proves the complete LMS loop on one subject:

```
teacher authors term content
  → student enrolls, reads, drafts, submits
    → teacher grades
      → provisional weighted term grade updates
        → teacher finalizes
          → final grade is frozen
```

## Documents

| Document | Purpose |
| --- | --- |
| [Design spec](superpowers/specs/2026-12-04-student-dashboard-lms-design.md) | Intent, goals, non-goals, data model, status and grade rules, screens, authorization, decisions. |
| [Implementation plan](superpowers/plans/2026-12-04-student-dashboard-lms-plan.md) | Phase-by-phase build order, files, server actions, tests, risks and definition of done. |

## Reading order

1. Spec — why and what.
2. Plan — how and in what order.
3. The repository `README.md` for local setup.

## Status

- Design: approved 2026-12-04.
- Plan: ready for implementation.
- Code: not started.

## Scope reminders

In scope for this milestone:

- Eight Grade 10 subjects seeded; Science 10 fully populated.
- Three terms per subject with configurable weights.
- Lesson-level and module-level assessments, plus one term exam.
- Student submission (text + optional link), teacher grading, feedback.
- Provisional weighted term grade and frozen final grade.
- Teacher authoring and grading pages.

Out of scope:

- File uploads.
- Auto-graded quizzes.
- Notifications.
- Multiple teachers per subject, sections, attendance, report cards.
- Reopening a finalized term.
- Deletion UI.
