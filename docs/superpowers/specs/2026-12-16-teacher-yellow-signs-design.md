# Teacher workspace — Yellow Signs alignment (design)

Status: Approved by owner 2026-12-16 (Option 1: extend Yellow Signs to
Teacher), extending the student Yellow Signs specs to the teacher
workspace. The Student UI is the authoritative visual reference; Teacher
navigation structure and workflows are retained.

## Intent

Student surfaces moved to the Yellow Signs system on 2026-12-16 while
Teacher kept the shared Register shell (`DESIGN.md` scoped exception).
This work aligns every Teacher page to the Student sign grammar —
tokens, type, panels, chips, grade tiles, focus and target sizing —
without changing any route, query, action, authorization, or workflow.

## Goals

- Teacher shell becomes a sign shell: `--sign-*` tokens on the shell
  root (same arbitrary-property mechanism and portal-redeclaration
  lesson as the student shell), black sidebar panel, yellow
  current-destination fills, sign top bar, sign ground — while
  **preserving the DashboardShell sidebar structure**: Teaching /
  Academic Oversight group, authorized Subjects list with
  pending-grading badges, contextual Terms group, workspace footer
  links, account footer, collapsible icon rail, mobile sheet.
- Dashboard, subject cards, term page, module page, lesson page,
  assessment page (grading), and the Junior High curriculum panel
  adopt sign panels, display type, grade tiles, and sign chips/links.
- Reusable sign tokens/classes live in one module
  (`src/components/sign/sign-classes.ts`) consumed by Teacher and (for
  the token string) StudentShell; no copy-pasted `panelClass` strings
  in Teacher pages.
- Light + dark parity, WCAG 2.2 AA patterns from the student surfaces
  (44px targets on links/chips/tabs, visible focus rings,
  text-carried state).

## Non-goals

- No Student or Admin page redesign. StudentShell consumes the shared
  token constant with byte-identical classes; Admin keeps the default
  DashboardShell variant.
- No route, data, query-shape, action, schema, or migration changes.
  The only query change permitted is additive `gradeLevel: true`
  selects where a Teacher header needs the grade tile (same pattern
  the student subjects spec used).
- No new performance metrics. Dashboard counts, assessment overview
  counts, and finalized-term progress are restyled, not extended
  (Priority 5 reporting remains not started).
- No change to Administrator Academic Oversight semantics: admins in
  `/teacher/*` remain read-only (`readOnly = finalized ||
  isAdminViewer`), the sidebar group remains "Academic Oversight",
  and every server action keeps its existing guards.

## Design contract (builder must not re-decide)

- **Yellow reservation (unchanged meaning):** wayfinding only — the
  current sidebar destination, the awaiting-grading band on the
  dashboard, and the Grade 8 categorical tile. Progress fills are
  sign black, never indigo-as-decoration.
- **Type:** Fira Sans via `--font-display` for display/headline type
  (page titles `text-3xl sm:text-4xl` extrabold, dashboard greeting
  `text-4xl`, section titles `text-xl` extrabold, stat numerals
  extrabold tabular). Body/meta stay `text-sm`/`text-xs` sign-muted.
- **Panels:** `border-2 border-[var(--sign-line)] bg-[var(--sign-card)]`
  with `p-4 sm:p-5` (shared `panelClass`); section description
  `text-sm text-[var(--sign-muted)]`.
- **Links/tabs/chips:** `min-h-11`, bold, `focus-visible` ring in
  `--sign-focus` with card-colour offset; current term tab =
  `--sign-panel` fill + paper text + `aria-current="page"`;
  finalized = Lucide `Check` + sr-only "(finalized)".
- **Grade tiles:** `gradeColor()` categorical fills (7 green / 8
  yellow / 9 red / 10 blue, default green), always paired with grade
  text, via the shared `SignGradeTile` component.
- **Forms/tables:** shared shadcn primitives keep their behaviour;
  inside the sign root they take sign overrides (44px, bold, black
  panel primary buttons, 2px line borders). `AssessmentStatusBadge`
  and `Markdown` remain byte-identical shared components.
- **Dense desktop surfaces stay dense:** the submissions table keeps
  `Table` semantics and horizontal-scroll containment; the
  curriculum panel keeps `<details>` per module. Restyling must not
  change tab order or control names/labels that browser specs use.

## Behaviour preserved (checklist)

- [ ] Teacher layout gate, nav-context resolution, pending badges
- [ ] Admin oversight: "Academic Oversight" group/label, read-only
      weights/finalize/curriculum/grading, legacy-term defaults
- [ ] Term page: weights validation copy, finalize guards/alerts,
      exam create/edit lock, module jump-nav + counts
- [ ] Module/lesson pages: create forms, read-only messages
- [ ] Assessment page: details lock, overview counts, grading
      (grade + re-grade until finalized), draft rows ungradeable
- [ ] Curriculum panel: slot mapping, published/required flags,
      readiness confirm/withdraw, exam opening, frozen states,
      synthesized read-only term for oversight
- [ ] Browser specs: teacher.spec assertions (headings, labels,
      URLs) unchanged except where a spec documents the old look

## Verification

- Baseline screenshots captured pre-change
  (`teacher-visual.spec.ts`, 2026-12-16) and the two previously
  failing shell specs reproduced + fixed before implementation.
- Per stage: `tsc --noEmit`, scoped ESLint, `npm test`, impeccable
  detector on changed files.
- Phase 3: full `npm run test:browser` on the disposable Phase 5
  environment; before/after screenshots desktop + mobile +
  dark + oversight; axe serious/critical = 0 on Teacher pages.
- Local checkpoint commits per stage (0, A–F). No push, no deploy.
