# Student shell — Yellow Signs terminal bar (design)

Status: Approved by owner 2026-12-16 ("lets do what you recommend"),
extending `2026-12-16-student-dashboard-yellow-signs-design.md` from the
dashboard page to the whole student chrome.

## Intent

The Yellow Signs dashboard sits inside the old generic LMS chrome: a
220–278px collapsible sidebar plus a 70px top bar. For students that
chrome is oversized (4 destinations) and, on the phone-first audience,
the navigation is hidden behind a hamburger sheet — the opposite of
airport wayfinding, where directions are always visible. Replace the
student chrome with a terminal sign bar; keep everything else.

## Goals

- Remove the sidebar and top bar for the student workspace only.
- Slim black sign bar: school brand, enrolled-subject search, theme
  toggle, account tile, sign out, role-permitted workspace jump links.
- Always-visible destinations: a strip under the bar on `sm+`, a fixed
  bottom bar below `sm`. One `<nav>` element, repositioned by CSS.
- Move the `--sign-*` tokens from the dashboard `<main>` up to the
  student shell root so every `/student/*` page (and student Settings)
  shares the Yellow Signs ground; delete the dashboard's `-mx/-my`
  bleed hack. Container metrics (max-w 1328px, px-4/sm:px-8, py-6)
  stay byte-identical so subpages do not reflow.
- Capture real screenshots with the installed Chrome for Testing
  (phone + desktop, light + dark) and fix what they show.

## Non-goals

- Teacher/Admin shells unchanged (their sidebar carries per-subject
  grading badges and term shortcuts; Admin carries review counts).
- No route, data, query, or authorization changes. Page-level gates
  stay where they are; the shell still receives only verified-session
  props from the server layouts.
- No restyling of lesson/assessment/subject inner cards in this step —
  chrome, ground, and container only.
- Per-subject due dates remain phase 2 (unchanged).

## Approaches considered

1. **Student-only replacement (chosen).** As above. Costs: rewrite of
   `student-shell.tsx` internals (same props), token move, Settings
   student-branch switch, one nav label rename, small test updates.
2. **Reskin only** — keep sidebar/topbar, paint them black/yellow.
   Rejected: keeps the hidden-on-phone navigation and 278px-for-4-items
   waste the owner asked to remove.
3. **New shell for all roles.** Rejected: largest blast radius,
   Teacher/Admin navigation redesign buys students nothing.

## Design contract (builder must not re-decide)

- **Yellow reservation extends to wayfinding only:** yellow fills are
  the next band, the due band, and the *current destination* sign.
  Chrome is otherwise sign black / panel / card / line tokens — the
  current DESTINATION is a wayfinding state, so yellow there is the
  same reserved meaning, not decoration.
- **Sign bar:** `bg-[var(--sign-panel)]`, paper text, square corners,
  no shadow. Brand = seal on a white square tile + SBHS /
  Learning Management lockup (accessible name unchanged). Search =
  existing form verbatim (Suspense, `?q` seeding, clear button,
  `/student` action, students only) restyled as a bordered inset on
  black; full-width second row on phones. Theme toggle, account tile
  (→ `/settings/account`, name/role visible on `sm+`, sr-only name on
  phones) and Sign out (→ `/auth/sign-out`) clustered right; all ≥44px
  on coarse pointers, yellow focus rings on black.
- **Destinations:** Overview (`exact`), Subjects (renamed from
  "Browse subjects" — the long label cannot fit a phone bottom bar;
  workspace-link label in teacher/admin shells is untouched),
  Deadlines, Help. Lucide icon + visible text label always (never
  icon-only); `aria-current="page"` logic identical to `ShellNavItem`.
  Phone bar: fixed bottom, black panel, yellow top border, safe-area
  padding; content gets bottom padding so nothing hides behind it.
- **Workspace links** (Teaching/Administration for dual-role viewers):
  `workspaceLinksForRoles` filtered exactly as today, rendered as
  bordered sign chips; a full-width row of their own on phones.
- **Skip link** to `#main-content` preserved (every student page and
  student Settings already render that id).
- **Static header, persistent phone nav.** The sign bar is not sticky;
  on phones the bottom bar is the persistent navigation. Revisit only
  if screenshots show a real problem.
- **Additive shared variants:** `BrandMark` and `ThemeToggle` gain an
  optional sign variant; their default rendering is unchanged for
  Teacher/Admin/Settings shells.

## Behaviour preserved (checklist)

- [ ] Search: label, placeholder, seeding, clear, student-only guard
- [ ] Theme toggle: label, `aria-pressed`, icon pair
- [ ] Brand link accessible name "SBHS Learning Management"
- [ ] Account link → `/settings/account` with name + effective role
- [ ] Sign out → `/auth/sign-out`
- [ ] Workspace links only for role-permitted viewers
- [ ] `aria-current` on destinations; Overview exact-match only
- [ ] Teacher/Admin/Settings(non-student) shells pixel-unchanged

## Verification

- `tsc --noEmit`, ESLint on touched files, unit tests (8/8),
  `impeccable detect` clean.
- Browser assertions updated in `shell-visual.spec.ts` (Subjects label;
  student has no sidebar toggle; bottom-bar links visible on phone
  without opening any drawer).
- Demo stack (disposable DB, port 3001) sign-in render + Chrome
  screenshots: phone/desktop × light/dark of `/student`, plus one
  subpage (subjects or calendar) to prove the shell ground.
- Full `npm test` expected 59 pass / 1 known pre-existing failure.
- Windows Playwright harness still cannot run here (hardcoded
  PostgreSQL 18 paths); Chrome screenshots + assertions are the
  local evidence, noted as such.

## Distill addendum (2026-12-16, owner-requested)

The sign bar read as congested: a full search field plus separate
account and Sign out controls. Distilled:

- **Search leaves the chrome.** It only ever filtered the dashboard's
  enrolled-subject list, so it now lives in that list's header
  (`subject-search.tsx`, behaviour verbatim: `?q` seeding, clear,
  no-results state). On every other student page it previously just
  bounced to `/student?q=…` — a misleading affordance, now removed.
  The sign bar carries no search at any width.
- **One account button.** The avatar/account link and the separate
  Sign out link merge into a single menu trigger (avatar tile +
  name/role on `sm+`), following the Better Auth UI `UserButton`
  pattern already copied in this repo (`user/user-button.tsx`):
  identity label, Settings, separator, Sign out. It is sign-styled
  (black panel popup, yellow highlight = current position) and fed by
  the verified server user props — the stock component's rounded
  skin, second client session fetch, and loss of the effective role
  label were judged regressions against the pinned Yellow Signs
  world. Menu items are real anchors (`<a role="menuitem">`).
- Resulting bar: brand · workspace chips (dual-role only) · theme ·
  account menu. One row for single-role viewers at every width;
  dual-role workspace chips keep their own row below it.

## Grade color addendum (2026-12-16, owner-requested polish)

Subjects carry categorical grade colors wherever students scan them:
**Grade 7 green `#15803D`, Grade 8 yellow `#FFCC00`, Grade 9 red
`#B91C1C`, Grade 10 blue `#1D4ED8`, default green** for anything
unknown (`gradeColor()` in `src/components/dashboard/grade-color.ts`).

- Dashboard subject rows: gate-number tile takes the grade color
  (contrast numeral per grade); grade also rendered as text in the
  meta line — color is never the sole carrier.
- Catalogue (`/student/subjects`): grade filter chips carry a swatch;
  the active grade chip fills with its grade color. Card meta lines
  carry a swatch beside the grade text.
- Subject detail header: grade label + swatch added to the meta line
  (`gradeLevel` plumbed through `StudentSubjectPage` type).
- Yellow-note: the Grade 8 tile/swatch is categorical identity, not a
  wayfinding band; reservation for bands/destination unchanged.
- Polish fixes landed with it: catalogue/detail header text moved to
  `--sign-muted` (shared muted token was 4.28:1 on the sign ground),
  and the destructive assessment badge darkens/lightens per mode
  (was 4.0:1 light / 4.48:1 dark at 12px).
