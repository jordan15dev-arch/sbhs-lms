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
**Superseded 2026-12-24 (owner-approved):** the Student canon design
(PR #6, deployed) is now the authoritative visual standard for the
Teacher workspace. Phased parity migration (approve-all-phases with a
Phase 1 shell checkpoint) — see the 2026-12-24 amendment at the end
of this brief. The Yellow Signs direction contract below is retained
as history until Phase 5 finalizes DESIGN.md.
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

---

# Amendment — Canon student parity (owner-approved 2026-12-24)

Mode: **Operate** (unchanged). The Student canon world (deployed
PR #6) is the authoritative reference; Teacher has parity of tokens,
shape, type, and chrome grammar while keeping its sidebar IA.

## Decisions (owner-approved with the plan)

1. **Accent model — hybrid:** shell accent is the neutral Grade 10
   blue default theme (`gradeThemeTokensClass(null)`); subject
   contexts re-declare the subject's grade theme at subject
   boundaries (precedent: student ContinueCard hero / exam dialog).
   No teacher-modal grade.
2. **Shell model:** new `canon` variant of the shared
   `DashboardShell` (collapsible sidebar, subjects list, contextual
   Terms group, mobile sheet preserved). No bottom-tab bar for
   Teacher (dynamic subject destinations). Admin's `default` variant
   is untouched.
3. **Yellow reservation retired:** awaiting-grading becomes an
   `--ov-tint` banner with accent CTA; yellow survives only
   categorically (Grade 8 band/tile via `gradeColor`).
4. **Settings:** canon shell parity only; copied auth-UI bodies stay
   Register (student-settings precedent).

## Phases and checkpoint gate

- **Phase 0 (done):** this amendment + baseline captures
  (`teacher-visual.spec.ts`).
- **Phase 1:** `canon` DashboardShell variant (`canonSidebarClass`
  remapping `--sidebar-*` onto `--ov-*`; legacy `--sign-*`
  declarations retained on the root during migration, student-shell
  precedent), `TeacherShell` + teacher Settings switched.
  **Checkpoint:** side-by-side Student/Teacher screenshots
  (desktop/mobile × light/dark) for owner visual approval.
  **Stop here until approved.**
- **Phase 2:** dashboard + subject management (`GradeBand` bands,
  canon stat tiles, tint awaiting banner, `TermNav` pills).
- **Phase 3:** content authoring pages/forms (`sign*` → `canon*`
  constants, 1:1).
- **Phase 4:** grading surfaces (submissions table, grade/weights/
  finalize forms); oversight read-only verified.
- **Phase 5:** teacher `loading.tsx`, empty/error sweep, responsive +
  dark + axe verification, `DESIGN.md` finalization (Teacher moves
  from Yellow Signs extension to canon scoped extension; `--sign-*`
  root declarations removed when grep reaches zero).

Preserved throughout: all workflows, permissions (`requireSubjectManager`,
readOnly/finalized/oversight branches), server actions, and business
rules. Presentation-only changes; no schema changes.

**Status 2026-12-24:** Phases 1–5 implemented and approved for local
commit. Push and deployment require separate approval. Phase 1 checkpoint screenshots
approved by the owner before Phases 2–5 proceeded. Legacy `--sign-*`
declarations removed from the canon shell root once the Teacher
sign-token grep reached zero; the now-unused `SignGradeTile` was
deleted. `DESIGN.md` finalized in Phase 5.
