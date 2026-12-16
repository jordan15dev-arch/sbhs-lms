# Student Dashboard — Next-Action Refresh (Design)

**Date:** 2026-12-16
**Status:** Approved approach (Option 1, 2026-12-16) — awaiting design-doc approval
**Size:** Small change — one route, presentational components only. No data, query, authorization, schema, dependency, font, or theme-token changes.

## Intent

The Student dashboard (`/student`) already contains the right information and one strong feature — the Continue learning band deep-linking to the next lesson. The problem is hierarchy: four equally weighted, tall stat cards dominate the page, the actionable "due soon" count is buried as the fourth card, and subject cards are cramped (four per row in a ~1050px content column).

Redesign the page so a student lands, immediately sees (1) what to do next and (2) anything due soon, then scans the summary and subjects. Keep the school-wide visual identity (square corners, muted surfaces, oklch tokens in `src/app/globals.css`, existing sans font, light/dark themes).

## Goals

- Continue learning is the first, clearest action; Resume is a single prominent CTA.
- Due-soon is impossible to miss when it is non-zero, and calmly visible when zero.
- Summary information fits in one compact strip instead of four 140px cards, so subjects appear sooner.
- Subject cards get room to breathe (three per row on xl) with an explicit text status next to progress.
- Search-no-results and no-enrollment states are helpful panels with a next action, not plain text.
- Everything scales cleanly from 375px to 1440px, keyboard-only use included.

## Non-goals

- No new data, widgets, charts, calendar previews, grades display, streaks, or gamification. Learning completion stays separate from grades.
- No changes to `getStudentDashboard`, `academicPageSession`, the student shell/header search, navigation, or any Prisma model.
- No changes to Teacher or Admin dashboards, shared `StatCard` defaults, theme tokens, or fonts.
- No subject re-sorting/grouping/filtering beyond the existing `?q` title filter; enrollment-descending order is preserved in this change.
- No new dependencies (in particular, no GSAP/animation library) and no client JavaScript added to the page.

## Anti-goals

- Burying Continue learning below summary statistics.
- Conveying status by colour alone.
- A playful rebrand (claymorphism, rounded bubbly cards, display fonts) that diverges from Teacher/Admin.
- Duplicated or newly invented numbers that disagree with the existing query.

## Constraints

- Project rules: reuse the role dashboards and shared UI; authorize on the server as today; preserve historical records.
- Current stack: Next 16.4.6, React 19, Tailwind 4, shadcn/ui, Lucide icons. Pages are Server Components; keep client code absent (or leaf-only if ever needed).
- Existing accessibility behaviours must be retained: `progressbar` roles with `aria-label`/`aria-valuenow`, visible focus-visible rings, skip-link/tab order from `DashboardShell`, heading order (h1 greeting → h2 sections → h3 subject titles).

## Approaches considered

### Option 1 — Next-action refresh in place (chosen)

Keep `DashboardShell`, tokens, square styling, and all data. Reorder and refine only the Student page and its presentational components: slimmer header with conditional due-soon callout, refined Continue band (plus a "caught up" panel when there is no continue item but subjects exist), compact summary strip, roomier subject grid with derived status labels, proper empty/no-results panels.

*Why chosen:* lowest risk, no new data or dependencies, preserves school-wide consistency, directly fixes the hierarchy problems. Approved by the project owner 2026-12-16.

### Option 2 — Subject list/queue (rejected for now)

Replace cards with dense rows (title, teacher, up next, progress, arrow), following the UI/UX Pro Max "App Shell + data table" pattern literally.

*Rejected because:* faster scanning for many subjects, but feels admin-like, discards the card affordance students already know, and is a bigger component change. Can be revisited if subject counts grow large.

### Option 3 — Playful rebrand from skill defaults (rejected)

Claymorphism, Baloo 2/Comic Neue, teal/orange palette — the default output of `--design-system "education LMS dashboard"`.

*Rejected because:* breaks consistency with Teacher/Admin and the current theme, is flagged conditional for dark mode/accessibility, and amounts to a school-wide rebrand rather than a dashboard improvement. The skill's *structural* guidance (Minimalism/Swiss, App Shell hierarchy, density, progress/empty-state rules) is adopted; its palette/typography/motion suggestions are not.

## The design (as approved in conversation, 2026-12-16)

Page order on `src/app/(protected)/student/page.tsx`:

1. **Slim header (unchanged data).** Date eyebrow + greeting h1 + subtext, as today. When `stats.dueSoon > 0`, a link beside the greeting: "N due in the next 7 days" → `/student/calendar`, tabular numerals, visible focus ring. When zero, no callout (the summary strip still shows 0).
2. **Continue learning band.** Refine `src/components/dashboard/continue-card.tsx` internals only (public `{item}` API unchanged):
   - Eyebrow: badge + `{subject} · Module {module}`; lesson title as h2.
   - Existing progressbar retained verbatim (role, aria-label, "X of Y lessons complete").
   - Single CTA "Resume lesson" linking to `item.href`, minimum ~44px target height.
   - Smaller/less dominant icon treatment; reduced minimum height so the band reads as a band, not a hero.
   - **New:** if `continueItem` is null but subjects exist (e.g. term finalized or all lessons done), render a calm panel in the same slot — heading "Continue learning", text that there is nothing new to resume this term and to pick a subject below. If no subjects, existing `NoEnrollments` remains the only panel (unchanged).
3. **Summary strip.** One bordered strip (section `aria-label="Summary"` retained) with four divided segments: Subjects enrolled, Lessons completed, Average progress, Due soon (segment links to `/student/calendar`). Rendered page-locally in the Student page from the same `data` values; shared `StatCard` is **not** modified, so Teacher/Admin are unaffected. Tabular numerals; wraps 2×2 on small screens.
4. **Your subjects.** Heading row unchanged (title, helper/results text, View all / Clear search). Grid changes from `xl:grid-cols-4` to `xl:grid-cols-3` (`sm:grid-cols-2` retained).
   - `SubjectCard` refinements (public API unchanged): slimmer header row (term badge + icon, no fixed 84px banner), title + grade level · teacher, "Up next" block unchanged, progress bar retained.
   - **New derived status label** from existing fields only, shown as text beside/above the percentage: `percent === 0` → "Not started"; `percent >= 100` → "Term complete"; otherwise "In progress". Never colour alone. The progressbar aria-label may include the status.
   - Whole-card link and focus ring retained.
5. **Search no-results.** When `?q` is non-empty and nothing matches, replace the plain status paragraph with a bordered panel (existing `Empty` primitives, as in `NoEnrollments`): icon, "No subjects match “{q}”", and a Clear search link to `/student`. The no-enrollments case keeps precedence via the existing ternary.

Unchanged: sidebar/top-bar/header search (`student-shell.tsx`), navigation items, greeting computation (Asia/Manila), `?q` semantics, all queries and authorization, dark mode tokens.

Responsive behaviour: single column at 375px in the same order (header → continue → strip → subjects); strip 2×2 below `lg`, one row from `lg` up (per plan); subjects 1 → 2 → 3 columns.

## UX guidance applied / rejected (UI/UX Pro Max, verified by search)

- Adopted: App Shell hierarchy (search → KPI strip → primary content), Minimalism/Swiss, density-8 spacing intent; progress indicators; helpful empty/no-result states with actions; visible focus rings; 375/768/1024/1440 responsive checks; Lucide icons only (no emoji icons).
- Rejected: claymorphism (Option 3 above), teal `#0D9488`/orange palette and Baloo 2/Comic Neue typography (school-wide identity), GSAP ScrollReveal (client JS for decoration on a server dashboard; hover transitions only, existing `motion-safe` conventions).

## Files in scope

| File | Change |
|---|---|
| `src/app/(protected)/student/page.tsx` | Header callout, summary strip markup, caught-up panel conditional, grid columns, no-results panel |
| `src/components/dashboard/continue-card.tsx` | Internal refinement only |
| `src/components/dashboard/subject-card.tsx` | Slimmer header, derived status label |
| `src/components/dashboard/no-enrollments.tsx` | Unchanged (reference pattern only) |
| `src/components/dashboard/stat-card.tsx` | **Unchanged** |
| Queries, shells, layouts, `globals.css`, Teacher/Admin | **Unchanged** |

## Left to the builder (minor calls, already settled as "builder's discretion")

- Exact spacing/icon sizes/copy polish within the rules above (8px spacing scale; match existing copy tone).
- Final caught-up panel wording, subject to saying there is nothing to resume *this term* only when subjects exist.
- Whether the strip uses `<dl>` semantics or list markup, provided labels/values remain programmatically associated.
- Screenshot-driven fine-tuning at the four breakpoints in light and dark mode.

## Verification

1. `npm run lint` and `npm test`.
2. Browser a11y/visual tests (`tests/browser/a11y-visual.spec.ts`) — confirm `/student` coverage; add/adjust only if the existing spec pattern requires it.
3. Manual checks: keyboard tab order (due link → Resume → subject cards), focus visibility, screen-reader progress announcements, 375/768/1024/1440 screenshots in light and dark.
4. Data spot-checks against the existing query: due callout appears only when `dueSoon > 0`; Continue band deep-link unchanged; status label matches `percent`; search no-results only with non-empty `?q`; no-subjects state unchanged.
5. Production build only against a disposable database (`npm run build` runs `prisma migrate deploy`).

## Risks

- Derived status label must not mislabel edge cases (finalized terms, non-Junior-High workflow where `next` logic differs) — derive strictly from `percent` as specified and verify against both workflows.
- Caught-up panel must not imply completion where the term is merely finalized; wording says "this term" and offers subjects below.
- Grid 4→3 columns changes Teacher-parity expectations only if later rolled out there; this change is Student-only by design.
