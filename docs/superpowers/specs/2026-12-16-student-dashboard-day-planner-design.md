# Student Dashboard — “Day Planner” Redesign

**Date:** 2026-12-16
**Status:** Superseded 2026-12-16 by `2026-12-16-student-dashboard-yellow-signs-design.md` (owner chose the Yellow Signs world via impeccable decision round)
**Scope:** Student dashboard page (`/student`) only

## Intent and why

The owner previewed the shipped “next-action refresh in place”
(`2026-12-16-student-dashboard-design.md`, branch `student-dashboard-polish`)
and judged it visually too close to the original: same shell, palette,
type scale, and card grammar, with only composition changes. The owner
then asked for a design made from scratch, without reference to the
previous design system, and approved a browser mockup of the concepts
below (“I like it”, 2026-12-16, no option click recorded — chat reply is
the approval of direction).

The retained product goal from the earlier spec still applies — the page
answers “what do I do next?” first — but the visual system is replaced
wholesale for this page: warm planner styling, one hero action, a color
and icon per subject, and due dates presented as actionable items rather
than a statistic.

## Goals

- Make the next action unmistakable within two seconds of the page
  loading, on a phone.
- Give each subject a learnable visual identity (color tint + icon +
  name), while never using color as the only carrier of meaning.
- Present due-soon work as items a student can tap, not a bare count.
- Preserve every behavioral guarantee of the current page: same data
  (`getStudentDashboard`), same authorization, same links, same
  accessibility semantics (landmarks, progressbar roles/labels, focus
  visibility), searching and empty states included.
- Ship as a scoped page redesign: Teacher, Admin, the shared shell, and
  all other student pages are visually unchanged in this iteration.

## Non-goals

- No backend/data changes in v1 (see “Due list” decision below).
- No gamification, streaks, points, or any data the system does not have.
- No redesign of the student subjects list, subject detail, calendar, or
  any Teacher/Admin surface.
- No changes to grading, progress computation, enrollment, or term rules.

## Anti-goals

- Playful at the expense of legibility: low-contrast tints, tiny text, or
  motion that cannot be reduced are failures even if the mockup “looks
  nice”.
- A second competing primary action: exactly one filled hero CTA per
  viewport state.

## Constraints (kept deliberately, everything else is free)

- Real data only, as returned today by `getStudentDashboard`
  (`src/features/performance/student.ts`, verified 2026-12-16):
  `subjects[]` (`id, title, gradeLevel, teacher, term, next?, percent`),
  `continueItem` (`title, href, subject, module, completed, total`), and
  `stats` (`enrolled, lessonsCompleted, averageCompletion, dueSoon`).
  `dueSoon` is a **count**, not a list.
- Phone-first junior-high use; WCAG 2.2 AA in light and dark mode.
- Existing Next.js/Tailwind v4/shadcn stack; Lucide icons; the current
  branch’s page structure, session handling, and query parameter search.

## Approaches considered

1. **Refresh in place (previous spec, already implemented).** Same system,
   rearranged composition. Rejected by the owner at preview: visually
   indistinguishable from the original.
2. **Expressive student dialect inside the current system.** Keep the
   Register tokens; only soften radii/colors on student surfaces.
   Rejected: still reads as the old design with decoration, and conflicts
   with `DESIGN.md` rules without gaining a new identity.
3. **Fresh “Day Planner” system, scoped to `/student` (chosen).** New
   palette, type, shape, and layout invented for this page; implemented
   with page-scoped CSS variables so no other surface changes. This is
   what the approved mockup shows.

## The design

### Layout

Phone (single column, in order):

1. Eyebrow row: date + term/grade chip.
2. Large greeting (“Good morning, Maria”) and one supporting line.
3. **Up-next hero** (when `continueItem` exists): subject eyebrow, lesson
   title at headline size, “Module N”, progress segments
   (`completed of total`), one full-width pill CTA (“Resume lesson”).
   When there is no `continueItem` but subjects exist, the hero becomes
   the caught-up panel (“Nothing new to resume this term”, CTA to
   subjects) in the same visual slot.
4. **Due this week**: count pill in v1 (see decision), items in phase 2.
5. **Your subjects**: two-column tile grid.

Desktop (`lg` and up): greeting spans the top; hero + subjects occupy
the left two-thirds; a right rail holds the term-progress ring
(`averageCompletion`, with enrolled/lesson counts) and the due list.
Subject tiles go three-across.

### Visual system (new tokens, page-scoped)

Light mode:

| Role | Value | Use |
|---|---|---|
| Canvas | `#FAF7F2` warm cream | page ground behind cards |
| Card | `#FFFFFF` | tiles, rail panels |
| Ink | `#1A2332` | primary text |
| Muted ink | `#5B6B7F` | secondary text (contrast-checked on cream/white) |
| Primary action | `#0E7C66` deep green, `#FFC24D` amber CTA on green hero | hero + primary buttons |
| Urgency | `#B4232A` on `#FDEBEC`; amber `#92580A` on `#FEF3DC` | due pills/date badges |

Dark mode: deep navy ground (`#0F1722`), panels `#1B2635`, same accent
hues softened one step; implemented with existing `dark:` variants driven
by the `.dark` class, so no new theme mechanism.

- **Type:** Plus Jakarta Sans (700/800) for greeting, hero title, tile
  names; Inter (existing) for body/meta at 14–16px. Loaded via
  `next/font/google` as a `--font-display` variable in the root layout;
  used only on this page in v1.
- **Shape/depth:** 20–24px hero radius, 16–18px tile radius, pill
  buttons/chips; soft diffuse shadows (`0 12px 26px` on hero, smaller on
  tiles). Motion: 180–250ms ease transitions, progress segments animate
  on load, all disabled under `prefers-reduced-motion`.
- **Subject identity:** title-keyword mapping with fallback rotation:

  | Subject | Tint bg | Accent | Icon (Lucide) |
  |---|---|---|---|
  | Mathematics | `#E3EFFC` | `#2F6FDE` | Calculator |
  | Science | `#E7F3EF` | `#0E7C66` | FlaskConical |
  | English | `#F1EAFB` | `#7C4DDB` | BookOpen |
  | Filipino | `#FDEBEC` | `#D64550` | Languages |
  | MAPEH | `#FDEEEC` | `#E5484D` | Palette |
  | Araling Panlipunan | `#E6F4F1` | `#0F766E` | Globe2 |
  | TLE / ICT | `#FEF3DC` | `#B97A0B` | Wrench / MonitorSmartphone |
  | Values Education | `#FFF4E0` | `#C26A00` | HeartHandshake |
  | Fallback | rotate the above by subject index | — | Book |

  Final icon choices are the builder’s, from Lucide only; tints must pass
  AA for the text placed on them (accent-colored text only at bold ≥12px
  sizes that meet 4.5:1, otherwise ink/muted text is used).

### Components

- `page.tsx`: greeting header (display size), hero slot, summary moves
  into the rail/hero-adjacent area (ring on desktop; compact strip of
  enrolled/lessons/average under the hero on phones), due-soon block,
  subjects section with search states.
- `continue-card.tsx`: `ContinueCard` becomes the green Up-next hero;
  `CaughtUpCard` becomes its caught-up variant. Segmented progress
  (one segment per lesson in the module, completed filled amber) replaces
  the thin bar; the text equivalent (“1 of 3 lessons complete”) remains.
- `subject-card.tsx`: becomes the colored tile — tinted icon square,
  bold name, teacher · term meta, thick rounded progress bar in the
  subject accent, status pill with text from the existing
  `subjectStatusLabel` helper (Not started / In progress / Term complete).
- New `subject-theme.ts`: pure title→{tint, accent, icon} mapping +
  unit tests. Unknown titles fall back deterministically.
- `no-enrollments.tsx` and the search no-results `Empty` panel: restyled
  to the planner palette/type, behavior unchanged.

### States (all must be designed, none may regress)

- `continueItem` present / absent-with-subjects / no subjects.
- `dueSoon` = 0 (block hidden or shown as “Nothing due this week” —
  builder’s call, must not render a misleading zero hero) / > 0.
- Search with matches / no matches (`Empty` panel, `role="status"`).
- Percent 0 / partial / 100; finalized-term wording limitation from the
  previous spec is **unchanged** (percent-derived label), as fixing it
  needs a data change outside this design.
- Dark mode for every state above.

### Decisions made by the builder (flagged for owner during review)

1. **Scoped tokens, not global replacement.** New colors live in
   page-scoped CSS variables/classes on `/student`; global tokens,
   Teacher, Admin, and the shell are untouched. A short `DESIGN.md`
   amendment records this page as a deliberate scoped exception so the
   docs do not contradict the code.
2. **Due list deferred.** The mockup shows dated items; v1 ships the
   existing count as a tappable pill/bar linking to the calendar.
   Turning `countDueSoon` into items (title, due date, subject) is a
   small follow-up data change, proposed as phase 2, not bundled here.
3. **Summary strip placement.** Phone: a compact three-number row under
   the hero. Desktop: the ring panel in the rail. No stat is dropped.

## Files expected to change

- `src/app/(protected)/student/page.tsx`
- `src/components/dashboard/continue-card.tsx`
- `src/components/dashboard/subject-card.tsx`
- `src/components/dashboard/no-enrollments.tsx`
- new `src/components/dashboard/subject-theme.ts`
- `src/app/globals.css` (page-scoped variables/utilities only)
- `src/app/layout.tsx` (Plus Jakarta Sans variable)
- `tests/unit/student-dashboard.test.ts`, `tests/browser/shell-visual.spec.ts`
- `DESIGN.md` (scoped-exception note)

No changes to data fetching, session/authorization, Prisma schema, or
routes. `subject-status.ts` is reused as-is.

## Verification

- Unit/SSR tests for hero, caught-up, tile + theme mapping, search
  empty state; `tsc --noEmit` and ESLint on touched files.
- Browser spec on a Windows machine (existing harness limitation), plus
  manual preview on the disposable demo stack (port 3001) in light/dark
  and phone widths before merge.
- Contrast check for every tint/accent/text combination used.

## Left to the builder

Exact spacing scale, segment counts for long modules (cap visual
segments and rely on text), icon picks within Lucide, phase-2 due-list
proposal, and screenshot updates in the browser spec.
