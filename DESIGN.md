---
name: SBHS LMS
description: "The Class Register — a precise, Operate-mode LMS for San Bartolome High School Junior High (Grades 7–10)."
colors:
  primary: "oklch(0.488 0.243 264.376)"
  primary-foreground: "oklch(0.97 0.014 254.604)"
  background: "oklch(1 0 0)"
  foreground: "oklch(0.148 0.004 228.8)"
  card: "oklch(1 0 0)"
  card-foreground: "oklch(0.148 0.004 228.8)"
  popover: "oklch(1 0 0)"
  popover-foreground: "oklch(0.148 0.004 228.8)"
  secondary: "oklch(0.967 0.001 286.375)"
  secondary-foreground: "oklch(0.21 0.006 285.885)"
  muted: "oklch(0.963 0.002 197.1)"
  muted-foreground: "oklch(0.56 0.021 213.5)"
  accent: "oklch(0.963 0.002 197.1)"
  accent-foreground: "oklch(0.218 0.008 223.9)"
  destructive: "oklch(0.577 0.245 27.325)"
  border: "oklch(0.925 0.005 214.3)"
  input: "oklch(0.925 0.005 214.3)"
  ring: "oklch(0.723 0.014 214.4)"
typography:
  display:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 700
    lineHeight: 1.11
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.33
    letterSpacing: "0em"
  title:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 500
    lineHeight: 1.56
    letterSpacing: "0em"
  body:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
    letterSpacing: "0em"
  label:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.33
    letterSpacing: "0em"
  dashboardHeading:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "1.625rem"
    fontWeight: 800
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  heroTitle:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 800
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  sectionHeading:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 800
    lineHeight: 1.25
    letterSpacing: "-0.02em"
rounded:
  none: "0px"
  sm: "6px"
  md: "8px"
  lg: "10px"
  xl: "14px"
  2xl: "18px"
  3xl: "22px"
  4xl: "26px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "0px 10px"
    height: "32px"
  button-primary-hover:
    backgroundColor: "oklch(0.488 0.243 264.376 / 80%)"
  button-outline:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "0px 10px"
    height: "32px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "0px 10px"
    height: "32px"
  button-destructive:
    backgroundColor: "oklch(0.577 0.245 27.325 / 10%)"
    textColor: "{colors.destructive}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "0px 10px"
    height: "32px"
  badge-default:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "2px 8px"
    height: "20px"
  badge-outline:
    backgroundColor: "transparent"
    textColor: "{colors.foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "2px 8px"
    height: "20px"
  input-default:
    backgroundColor: "transparent"
    textColor: "{colors.foreground}"
    rounded: "{rounded.none}"
    padding: "4px 10px"
    height: "32px"
  card-default:
    backgroundColor: "{colors.card}"
    textColor: "{colors.card-foreground}"
    rounded: "{rounded.none}"
    padding: "16px"
---

# Design System: SBHS LMS

## Overview

**Creative North Star: "The Class Register"**

SBHS LMS is the learning system for San Bartolome High School's Junior High (Grades 7–10), and it behaves like a class register: ordered terms, eighteen numbered modules, named components, approvals, and grades kept in their proper columns. It is an Operate surface, not a marketing one — a student on a phone checking what is due, a teacher on a desktop authoring modules and grading submissions — so every screen earns its place through scanability, consistency, and quiet precision rather than expression. The personality is calm, exact, and restrained: nothing decorates, nothing shouts, and the single vivid indigo is spent only where action or state genuinely lives.

The canonical visual system is the semantic token set in `src/app/globals.css` (`:root` and `.dark`, shadcn `base-lyra` on Base UI, Tailwind CSS v4) driving the shared primitives in `src/components/ui`. Those primitives are square-cornered, small-typed (12px controls), flat at rest, and defined by a hairline "ghost ring" rather than shadow. The staff application shell is shared: `DashboardShell` (`src/components/layouts/dashboard-shell.tsx`), extracted from the student workspace shell, provides the collapsible sidebar, school branding, top bar, theme toggle, and account footer for the Admin, Teacher, and Settings workspaces. Student migrated first; Admin adopted it on 2026-12-14 and Teacher on 2026-12-15; Settings and the Student workspace completed the unification on 2026-12-15 (decisions 1A/2A/3A, ADR 0001 amendment). Teacher adopted the Yellow Signs exception on 2026-12-16 (owner-approved Option 1, `docs/superpowers/specs/2026-12-16-teacher-yellow-signs-design.md`): the `DashboardShell` sidebar structure is retained but sign-styled via its `sign` variant. On 2026-12-24 the owner approved migrating Teacher to the student canon standard (phased parity; direction contract: `.impeccable/surfaces/src-app-protected-teacher-page-tsx.md`): the same `DashboardShell` gained a `canon` variant (neutral `--ov-*` theme at the shell root, per-subject grade themes re-declared at subject boundaries) and all Teacher bodies moved to the canon classes; Admin and non-teacher Settings keep the default Register rendering of the same shell. The student dashboard and `StudentShell` moved on 2026-12-23 to the owner-chosen category-standard ("canon") world (craft bar Canvas + Google Classroom; direction contract: `.impeccable/surfaces/src-app-protected-student-page-tsx.md`): a standard top bar plus bottom tabs on phones and a left rail on desktop, with the same destinations and controls, accented by the student's grade colour (see Colors). All student learning page bodies moved to the canon treatment on 2026-12-23 as well; only `/settings` bodies keep the legacy sign treatment under the new shell chrome. The legacy `AcademicShell`/`DashboardNav` were deleted at that point (zero remaining references, verified by grep + browser specs) — do not reintroduce them. Earlier revisions of this document described a pink, rounded student dialect — that styling no longer exists in code (the student cards were squared in the `critique/student-pages` work) and must not be reintroduced; the canon dashboard's scoped rounding (14px cards, 10px buttons — see Shapes) is a separate, documented surface exception, not that retired dialect.

Accessibility is a visual constraint, not a garnish: the target is WCAG 2.2 AA on both phone and desktop surfaces, and the incumbent patterns — semantic landmarks and labels, `aria-current` on active navigation, and a visible focus ring on every shared control — must be preserved and extended by any new surface.

**Key Characteristics:**

- One indigo voice in the shared Register system: a single vivid primary on mist neutrals, with destructive red kept semantic. The student canon dashboard instead spends the learner's grade colour as its accent (scoped — see Colors).
- Square ledger primitives in the shared system: shared buttons, inputs, cards, badges, and dialogs use 0px corners. The student canon dashboard's 14px cards and 10px buttons are a scoped exception (see Shapes).
- Flat by default: depth comes from tonal layering and a 1px ghost ring; shadows are reserved for floating surfaces.
- Compact density: 12px medium controls at 24–36px heights, 14px page body text, tabular numerals for grades and counts.
- Two first-class contexts: phone-first student workspace (canon top bar + bottom tab bar on phones, left rail on desktop) and desktop staff workspaces (shared sidebar expanded or icon-collapsed, sheet below `lg`).
- Visible focus everywhere: `focus-visible` border plus ring on every interactive primitive.

## Colors

A mist-neutral palette — near-white slate surfaces, slate ink, hairline borders — carrying exactly one shared accent: a deep, saturated register indigo. The student canon dashboard is a scoped exception whose accent is the student's grade colour, in per-grade shade pairs, rather than Register Indigo (its blue default is numerically the same hue as Tailwind `blue-700`).

### Primary

- **Register Indigo** (oklch(0.488 0.243 264.376)): The shared system's only voice. Primary buttons, default badges, link-variant text/links, progress indicators, and checked/selected states (checkbox, switch, calendar day). The student canon shell/dashboard does not spend Register Indigo except by coincidence of its Grade 10 default theme (`#1D4ED8`, Tailwind `blue-700`, the same oklch value in light mode); its accent comes from the scoped per-grade `--ov-*` tokens below.

### Secondary

- **Mist Fill** (oklch(0.963 0.002 197.1), also tokenized as `muted` and `accent`): The quiet wash behind secondary/ghost hovers, tab lists, skeletons, switch-off tracks, and selected menu rows. It is a fill, never a text color.
- **Pale Secondary** (oklch(0.967 0.001 286.375)): The `secondary` button fill, a step paler and cooler than Mist Fill; its hover mixes 5% foreground into the fill.

There is no tertiary accent in the shared Register system. On the student canon dashboard, grade colours are both categorical identity and the accent theme (below) — 7 green `#15803D`, 8 yellow `#FFCC00`, 9 red `#B91C1C`, 10 blue `#1D4ED8` — always paired with grade text; a subject card's header band spends its own grade colour (Components). Neither is a new shared token. Destructive red is semantic, not a brand accent.

### Neutral

- **Paper White** (oklch(1 0 0), tokens `background`, `card`, `popover`): Page ground and the fill of cards and floating popovers. Card and popover are white on white by design; their separation comes from the ghost ring, not from a tint.
- **Register Ink** (oklch(0.148 0.004 228.8), tokens `foreground`, `card-foreground`, `popover-foreground`): Primary text everywhere.
- **Muted Slate** (oklch(0.56 0.021 213.5), token `muted-foreground`): Secondary text — descriptions, hints, placeholders, meta labels. On Paper White this is the lightest text allowed at small sizes.
- **Hairline** (oklch(0.925 0.005 214.3), tokens `border` and `input`): 1px dividers, card and input borders. Inputs use it at rest; focus swaps it for the ring color.
- **Focus Ring** (oklch(0.723 0.014 214.4), token `ring`): The visible keyboard focus halo, always paired with a `ring`-colored border (see Components).
- **Mist Text** (oklch(0.21 0.006 285.885) on Pale Secondary, oklch(0.218 0.008 223.9) on Mist Fill): Text that sits on the two pale fills — `secondary-foreground` and `accent-foreground`.

### Semantic

- **Grade Red** (oklch(0.577 0.245 27.325), token `destructive`): Errors, invalid fields, destructive actions, and destructive badges/menus only. At rest it is usually softened to a 10% tint fill with red text; it never decorates.

### Named Rules

**The One Voice Rule.** Register Indigo is reserved for the one most important action or active state on a screen — the primary button, the current nav item, the filled progress bar. Its rarity is the point; a screen with three indigo voices has none.

**Scoped exception — Student dashboard grade themes (2026-12-23):** the canon student shell/dashboard accent is the student's grade colour, themed through `--ov-*` tokens that are deliberately **not** in `:root`/`.dark` or the frontmatter above. Like the legacy `--sign-*` tokens, they are applied as arbitrary properties on the student shell root (the Turbopack constraint noted in `globals.css`). Base tokens come from `studentOverhaulBaseTokensClass` (`src/components/sign/sign-classes.ts`): `--ov-ground #F7F7F5`, `--ov-card #FFFFFF`, `--ov-fg #111827`, `--ov-muted #6B7280`, `--ov-line #E5E7EB`, plus the amber due wash (`--ov-amber-bg #FEF3C7` / `--ov-amber-fg #92400E`), with dark values `--ov-ground #0F0F10`, `--ov-card #1C1C1E`, `--ov-fg #F5F5F4`, `--ov-muted #A8A29E`, `--ov-line #2A2A2E`, `--ov-amber-bg #451A03`, `--ov-amber-fg #FCD34D`. Per-grade accent pairs come from `gradeThemeTokensClass` (`src/components/dashboard/grade-color.ts`), each defining the fill pair (`--ov-accent`/`--ov-accent-fg`), text-on-card shade (`--ov-accent-text`), tint pair (`--ov-tint`/`--ov-tint-fg`), hero washes (`--ov-hero-bg`/`--ov-hero-fg`/`--ov-hero-muted`), and `--ov-focus`, in both modes (the fill hex holds across modes; text/tint/hero/focus shades brighten in dark): Grade 7 green `#15803D` (dark accent-text/focus `#4ADE80`), Grade 8 yellow `#FFCC00` inverted — black-on-yellow fills (`--ov-accent-fg #141414`) with dark-amber text `#B45309` in light / `#FACC15` in dark — Grade 9 red `#B91C1C` (dark `#F87171`), and Grade 10 blue `#1D4ED8` (dark `#60A5FA`), which is also the fallback when the student has no approved enrollment. Legacy `--sign-*` tokens remain declared on the same shell root for the other student surfaces (Teacher migrated to canon on 2026-12-24 and no longer declares them); they are not frontmatter tokens either.

Dark mode is a remap of the same semantic tokens under the `.dark` class, not a second palette: background becomes oklch(0.148 0.004 228.8), card oklch(0.218 0.008 223.9), primary softens to oklch(0.424 0.199 265.638), muted-foreground rises to oklch(0.723 0.014 214.4), destructive to oklch(0.704 0.191 22.216), and Hairline becomes white at 10% (12% for inputs). New work themes through the semantic tokens in both modes; it does not branch on mode to pick raw colors.

The shared Register shell's one tonal exception is its canvas: the content ground is the `muted` token against a `card` top bar and sidebar, in both modes. There is no pink wash in current code; do not reintroduce one (or any second accent) into the shared shell, shared primitives, or Register workspace surfaces. The student canon shell ground is the scoped `--ov-ground` instead (see Layout).

The `sidebar-*` color tokens in `globals.css` are consumed by the shared `Sidebar` primitive (`src/components/ui/sidebar.tsx`) and are excluded from the frontmatter palette above; the shell sets only the `--sidebar-width` / `--sidebar-width-mobile` layout variables. Do not invent additional sidebar hues. The `chart-*` tokens remain unreferenced and must not be built on.

## Typography

**Display Font:** Inter (with system-ui, sans-serif fallback)
**Body Font:** Inter (with system-ui, sans-serif fallback)
**Label/Mono Font:** Geist Mono (token `--font-mono`; defined for data/code contexts)

Inter is loaded via `next/font/google` as the `--font-sans` variable in `src/app/layout.tsx`; `--font-heading` aliases the same sans, so headings and body share one family. Geist Sans is also loaded into a `--font-geist-sans` variable, but no theme token maps the sans utilities to it — Inter is the operative sans. There is no serif and no display face in the shared Register system. The student canon dashboard/shell is Inter throughout as well — specifically **no Fira display** (`--font-display`) on that surface; Fira remains only in the legacy sign page bodies (student `/settings`); Teacher sign surfaces migrated to canon Inter on 2026-12-24.

**Character:** A single utilitarian grotesque tuned down to register density. Hierarchy is built from size, weight, and tracking alone — 36px bold greetings against 12px medium controls — so the type never performs, it indexes.

### Hierarchy

- **Display** (700, 2.25rem/1.11, -0.025em tracking): Page-level greetings and titles at their largest Register step — the student calendar title (`text-3xl` bold) and other Register page titles. The student canon dashboard greeting is scoped below (26px extrabold → 30px at `sm`), not this 36px/700 step.
- **Headline** (600, 1.5rem/1.33): Page titles on auth/onboarding/error surfaces (`text-2xl font-semibold`) and large numerals' neighbors. The academic shell greeting uses 1.5rem at regular weight.
- **Title** (500, 1.125rem/1.56): Section and module titles (`text-lg font-medium`) — the workhorse heading of teacher and student detail pages.
- **Body** (400, 0.875rem/1.43): Default reading size on application pages (`text-sm` is the most-used body step in `src/app` and non-auth components), paired with Muted Slate for secondary lines. Application prose is set here, not at the 12px primitive size.
- **Label** (500, 0.75rem/1.33): Button, badge, tab, and menu text; meta labels render it in Muted Slate. Student canon micro-labels are the scoped 11px bold step below (phone tab bar and status labels), set in the dashboard's muted/accent-text shades rather than this 12px Register label step.

Three observed refinements sit outside the five frontmatter roles. Shared primitives set descriptions and relaxed copy at 12px with 1.625 line-height (`text-xs/relaxed` in Card, Dialog, Alert, TabsContent), and numerals that compare — stat values, progress values, grade counts — use `tabular-nums` so columns stay aligned in the register. On the student canon dashboard/shell only, type stays Inter throughout (no Fira display) with extrabold tight headings: the greeting steps 26px → 30px at `sm`, the continue/caught-up hero title steps 24px → 28px at `sm`, and stat numerals step 26px → 30px in the grade accent-text shade, tabular; micro-labels in the phone tab bar and status pills/subject status are 11px bold.

### Named Rules

**The One Family Rule.** Every role is Inter. Hierarchy comes from size, weight, and tracking, never from introducing a second face or a display setting.

## Layout

The staff spatial model is one two-zone shell (`DashboardShell`) with workspace-specific navigation. At `lg` and up: a sticky sidebar `clamp(220px, 15vw, 278px)` (collapsible to icons, with rail) beside the main column; below `lg` the sidebar becomes a sheet opened from the top-bar trigger, and a compact brand mark sits in the top bar. The shell provides school branding (official seal + SBHS / Learning Management), a `min-h-[70px]` top bar (`bg-card`, hairline bottom border) carrying the trigger, an optional workspace search slot (capped `max-w-sm` where present), and the theme toggle; the sidebar footer carries cross-workspace links (role-gated), Sign out, and the account button. Content sits on the `muted` canvas at `mx-auto max-w-[1328px] px-4 sm:px-8 py-6`. Every staff surface renders in this shell (Admin and Settings in the default Register rendering; Teacher in the sign variant below); the only bare authenticated pages are the pre-role onboarding card and unauthenticated auth surfaces, which have no workspace to switch to. Admin routing on this shell: `/admin` Overview, `/admin/reviews` queue (legacy `/admin?queue=…` redirects preserve the query), `/admin/users`, `/admin/subjects`, `/admin/history`.

The student workspace uses the separate canon `StudentShell` (`src/components/layouts/student-shell.tsx`, 2026-12-23): below `lg`, a slim sticky top bar (canon brand mark, theme toggle, and the account menu — Settings + Sign out — plus role-gated workspace chips when permitted) over a fixed bottom tab bar carrying the same `STUDENT_NAV_ITEMS` destinations, with safe-area padding and bottom clearance in the content column; at `lg` and up those bars are replaced by a sticky 264px left rail (`lg:grid-cols-[264px_minmax(0,1fr)]`, brand at top, nav rows, workspace chips, and theme toggle + account menu in the footer). Destinations, controls, account menu, and theme toggle are unchanged — only their presentation moved to the standard patterns. Content sits on the scoped `--ov-ground` at `mx-auto w-full max-w-[1200px] px-4 py-6 pb-[calc(6rem_+_env(safe-area-inset-bottom))] sm:px-6 lg:px-8 lg:py-8 lg:pb-10`. Route layouts still select the shell by the viewer's effective role (students `StudentShell`, teachers the Teacher sign variant, admins `DashboardShell`); for student viewers `student/layout.tsx` also derives the accent theme grade server-side — the most frequent `gradeLevel` across approved enrollments, ties broken by most recent enrollment — and passes it as `themeGrade` to `StudentShell` (no approved enrollment → the Grade 10 blue default).

Inside pages the rhythm is consistent: stacks `space-y-6`, card grids `gap-4`, the Admin summary grid steps `grid-cols-1 → min-[420px]:grid-cols-2 → xl:grid-cols-4`, and subject grids step `sm:grid-cols-2 → xl:grid-cols-4`. The student canon dashboard instead stacks its continue/due/stats/subjects blocks with `mt-5 flex flex-col gap-4`, keeps its three stat tiles in a fixed `grid-cols-3` at every width, and only the subjects grid steps (`sm:grid-cols-2 → xl:grid-cols-4`). Auth surfaces center a `w-full max-w-sm` card (24rem). Dialogs float at `max-w-[calc(100%-2rem)]`, capped at `sm:max-w-sm` (24rem). Spacing follows Tailwind's 4px-based scale (`--spacing`): controls breathe at 6–10px, cards pad at 16px (12px in their `sm` size), shells pad at 16px mobile and 24–32px desktop (student canon content: `px-4 → sm:px-6 → lg:px-8`).

Breakpoints are the Tailwind defaults — `sm` 640px, `md` 768px, `lg` 1024px, `xl` 1280px — with one arbitrary `min-[420px]` step in the Admin summary grid. No custom breakpoints are defined. Density is deliberately compact in primitives (24–36px control heights, 12px type) and comfortable on pages (14px body): students read on phones, teachers and admins work on desktop/laptop, and both contexts are first-class.

### Named Rules

**The Two-Context Rule.** Design every surface twice-checkable: phone-stacked for students, desktop-columned for staff. A layout that only works widened from mobile, or only narrowed from desktop, is not finished.

## Elevation & Depth

Flat by default, tonal in layering, and ringed rather than shadowed. Resting surfaces — cards, dialogs, alerts, inputs — cast no shadow at all; Paper White floats on the page ground were it not for a 1px ghost ring in foreground ink at 10% (`ring-1 ring-foreground/10`, also on popovers and menus). Depth between stacked regions comes from fill steps (Mist Fill against Paper White, hairline dividers), not from lift. Shadows appear only where a surface genuinely floats above the page, and the dialog scrim (black at 10% with an extra-small backdrop blur) is a dimmer, not a shadow.

### Shadow Vocabulary

- **Ghost Ring** (`box-shadow: 0 0 0 1px oklch(0.148 0.004 228.8 / 10%)`): The resting edge of every card, dialog, popover, and menu. This — not shadow — is the system's default depth cue.
- **Floating Medium** (`box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)`): Popovers, dropdown/select/combobox menus — surfaces anchored to a trigger.
- **Floating Large** (`box-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)`): Submenus, one step above Floating Medium.
- **Card Soft / Card Whisper** (retired 2026-12-14): formerly the student subject/stat cards' whisper shadows. The Register cards are square, bordered, and shadowless like every resting surface, and the student canon dashboard cards are likewise shadowless at rest (the canon `SubjectCard` gains only a hover `shadow-sm` — see Components); the vocabulary is kept here only so old references resolve. Do not reintroduce them.

### Named Rules

**The Ghost Border Rule.** A resting Register card or dialog is defined by its 1px ghost ring, never by a drop shadow. Shadow is reserved for surfaces that float above the page — popovers, menus, submenus — and for nothing at rest. Student canon dashboard resting cards instead take a real 1px `--ov-line` border on the `--ov-card` ground (see Components).

Motion matches the restraint: controls `transition-all`/`transition-colors`, overlays enter and exit over 100ms with a fade and a 95% zoom (sliding 2 units from their side), and a primary button presses 1px down (`translate-y-px`). There is no custom easing curve in the codebase; do not invent one.

## Shapes

The shared system is square. Nearly every primitive in `src/components/ui` — buttons, inputs, textareas, cards, badges, dialogs, tabs, alerts, selects, menus, checkboxes, sliders, skeletons, tooltips — is pinned to `rounded-none` (0px), the `base-lyra` signature: a ledger entry with sharp corners and a hairline edge. The only curved primitives are the ones whose object is inherently round: avatars and the switch track/thumb are fully round (9999px).

Beneath the square primitives sits a derived radius scale from the single `--radius: 0.625rem` (10px) token in `globals.css`: `sm` 6px (0.6×), `md` 8px (0.8×), `lg` 10px (1×), `xl` 14px (1.4×), `2xl` 18px (1.8×), `3xl` 22px (2.2×), and `4xl` 26px (2.6×). The shared Register shell and signature cards spend none of it: brand mark, nav rows, icon tiles, cards, chips, progress tracks, and calls-to-action are all `rounded-none` (0px) in current code. The student canon dashboard/shell is a scoped exception: cards 14px, buttons/search field/rail rows/account trigger 10px, and pills fully round (term chip, status pills, progress tracks and fills, segmented continue progress, avatars); the subject card clips its grade header band to the card radius. The derived scale remains available to primitives that genuinely need roundness (avatars, switch track/thumb); it is not a licence to round shared Register shell surfaces. Borders are uniformly 1px in Hairline (or `border-input` on fields); list separation is a hairline bottom border, not spacing alone.

### Named Rules

**The Square-on-the-Primitive Rule.** New shared primitives are square (0px). The derived radius scale belongs to custom shells and signature cards; rounds are spent only on avatars and switches — never mixed into a shared component's silhouette. The student canon dashboard's rounded cards/buttons are a documented scoped exception, not a precedent for shared primitives.

## Components

The feel is quiet, exact, and confident: small square controls that answer instantly (100ms state transitions, a 1px press), hairline edges, and a focus ring you can always find. Color is spent through the semantic tokens, icons are Lucide at a single stroke weight (16px inside controls, 18px in navigation), and disabled states fade to 50% opacity rather than going grey.

### Buttons

- **Shape:** Sharp corners (0px), 1px transparent border, inline-flex with 6px gaps tightening to 4px at `xs`/`sm` sizes; Lucide icons default to 16px (12px at `xs`, 14px at `sm`) and never shrink.
- **Primary:** Register Indigo fill with Mist Text-inverse (`primary-foreground`), 12px medium type, height 32px, padding 0 10px (icon slots trim the inline padding to 8px). Sizes step `xs` 24px, `sm` 28px, `lg` 36px, and icon-only mirrors them square.
- **Hover / Focus:** Hover lightens the fill to 80% indigo; secondary hover mixes 5% foreground. Focus-visible always swaps to a `ring`-colored border with a 1px ring at 50%. Active presses down 1px. Invalid buttons take the destructive border and a 20% red ring.
- **Secondary / Outline / Ghost:** Secondary is a Pale Secondary fill; Outline is Paper White with a Hairline border (ghosted `input` fill in dark) washing to Mist Fill on hover; Ghost is transparent until hovered. All three are the same square skeleton with the fill removed.
- **Destructive / Link:** Destructive is a 10% Grade Red tint with red text, deepening to 20% on hover — a warning, not a solid block. Link is bare indigo text with a 4px-offset underline on hover.
- **Student canon exception:** dashboard calls-to-action (Resume, Browse subjects, Clear search, Choose a section) are scoped overrides, not the square primitive: `min-h-11`, 10px radius, `--ov-accent` fill with `--ov-accent-fg` text (black on Grade 8 yellow), hover at 90% accent, and a 2px `--ov-focus` ring on focus-visible.

### Badges (Chips)

- **Style:** 20px tall, 12px medium, padding 2px 8px, sharp corners. Default is a solid indigo chip; Secondary is Pale Secondary; Outline is transparent with a Hairline border (the shell uses it for role labels); Destructive and Ghost mirror the button accents.
- **State:** Badges are labels, not controls — focus ring (3px at 50%) appears only when a badge renders as a link. Student canon dashboard term/status pills are scoped full-round exceptions (see Cards below), not this square badge grammar.
- **Admin status mapping:** In the Admin workspace, badge variants carry a fixed mapping (implemented in `src/components/lms/admin/status-badge.tsx`): `outline` for classification and review-status facts (role, grade level, PENDING/APPROVED/REJECTED), `secondary` for ordinary lifecycle state (Active account, Draft subject), and the `destructive` tint for a Banned account only — with `foreground` text on that tint, because red text on the red tint measured 3.6:1 (axe, 2026-12-14), below the 4.5:1 AA floor at 12px. The text label always carries the meaning; color never stands alone, and no additional status hues are introduced.

### Cards / Containers

- **Corner Style:** Sharp (0px) for the shared Card and the Register signature cards; student canon dashboard cards are 14px (scoped exception — see below).
- **Background:** Paper White (`card`) on the shell's `muted` canvas (pages) or on Paper White ground (shared Card); the ghost ring or a 1px hairline border — not a tint or shadow — separates them. Student canon cards use `--ov-card` on the `--ov-ground` instead.
- **Shadow Strategy:** None at rest (see Elevation & Depth; the canon `SubjectCard` hover `shadow-sm` is the one scoped exception).
- **Border:** Shared Card: no resting border — the 1px ghost ring stands in, card footers take a real hairline top border. Register signature cards: a real 1px `border` (Admin `StatCard`). Student canon cards: a real 1px `--ov-line` border (`SubjectCard`, `ContinueCard`/`CaughtUpCard`, stat tiles, `NoEnrollments`).
- **Internal Padding:** 16px on all sides via the `--card-spacing` token, 12px at `size="sm"`; header, content, and footer all spend the same token, with the title at 14px medium and descriptions at 12px relaxed in Muted Slate.

Signature cards split by surface. Register grammar (extended by Admin Overview): **StatCard** is a square (`rounded-none`), 1px-bordered `card` surface with no shadow, `min-h-[140px]`, 20px pad, a 38px `muted` icon tile (square, foreground icon), a 12px muted label, a 30px bold tabular numeral, and a 12px muted hint; it may render as a link to its worklist. (Teacher dashboard retired its StatCards in the Yellow Signs alignment — black summary band instead; StatCard remains in Admin Overview use.) Student canon dashboard cards (`src/components/dashboard/{continue-card,subject-card}.tsx`, stats inline in `page.tsx`) are the scoped rounded exceptions: **SubjectCard** is a 14px, 1px `--ov-line`-bordered `--ov-card` surface with a 48px grade-colour header band carrying the grade + term written out and a book icon (the colour is always paired with grade text; there are no gate numerals), a body of title/teacher/next lines, and an 8px full-round progress track (`--ov-line`) filled in the grade's text shade via `progressClass`, with the percent extrabold tabular beside an 11px text status; hover takes the accent border at 50% plus `shadow-sm`. **ContinueCard** is a 14px hero-tint banner (its caught-up sibling a `--ov-card` banner) with a 24px → 28px extrabold title, a segmented full-round progress row (up to 12 segments in `--ov-accent-text` over a hero wash) with "x of y lessons complete" text, and the single filled accent call-to-action at the right edge on `lg`. Dashboard stat tiles are page-local 14px cards in the fixed three-column grid: a 40px tint icon tile (10px radius, accent-text icon), a 26px → 30px extrabold accent-text tabular numeral, a 12px semibold muted label, and an optional 11px tint status pill.

**Scoped exception — Student dashboard canon world (2026-12-23):** the student dashboard and `StudentShell` are a deliberate, surface-scoped exception to the grammar above, superseding the 2026-12-16 Yellow Signs direction on this route (direction contract: `.impeccable/surfaces/src-app-protected-student-page-tsx.md`; owner chose the category-standard canon exit after a full concept roll — craft bar Canvas + Google Classroom, layout adapted from `ui-prototype/student-dashboard-prototype.png`). Scope is every student learning route — the `/student` dashboard, subjects catalogue, subject detail, module, lesson, assessment, deadlines, sections, and help pages — plus the shell chrome every student route inherits, the dashboard-only components (`continue-card`, `subject-card`, `subject-search`, `no-enrollments`), and the student-only components under `src/components/lms/student/*`. The accent is the student's grade colour (7 green `#15803D` / 8 yellow `#FFCC00` inverted black-on-yellow fills with `#B45309` light text and `#FACC15` dark / 9 red `#B91C1C` / 10 blue `#1D4ED8`, blue also the default when there is no approved enrollment), carried by scoped `--ov-*` arbitrary properties on the shell root — base tokens from `studentOverhaulBaseTokensClass` and per-grade shade pairs from `gradeThemeTokensClass` (see Colors; documented in prose, not as `:root`/`.dark` frontmatter tokens) — with `student/layout.tsx` deriving `themeGrade` from the most frequent approved-enrollment grade (ties: most recent). The start-exam dialog portal re-declares the base tokens with the exam subject's grade theme (the theme grade is passed in as `themeGrade={subject.gradeLevel}`), so its accent matches the subject band even when a student's modal theme grade differs. The dashboard Continue hero likewise re-declares its own subject's grade theme (`gradeThemeTokensClass(item.gradeLevel)` on the hero section), so the banner matches its subject band even when the shell accent follows the modal grade. The shell chrome is the standard pattern: slim top bar + bottom tab bar on phones, left rail on desktop, same destinations, account menu, and theme toggle as before (the account portal re-declares the `--ov-*` tokens on itself). Type on this surface is Inter throughout (no Fira display, no gate numerals): extrabold tight headings 26px → 30px, hero title 24px → 28px, stat numerals 26px → 30px accent-text tabular, 11px micro-labels in the tab bar and status text. Radii are cards 14px, buttons/search/rail rows 10px, pills full-round. Subject cards keep the categorical grade colours as a header band (grade + term written out, book icon) with progress filled in the grade's text shade. Exactly one continue state renders (next / caught-up / no-enrollments), enrolled-subject search lives in the subjects header, and percents stay labeled, tabular, and paired with text status — progress is never a grade. Legacy `--sign-*` tokens remain declared on the shell root, untouched, for the Teacher sign surfaces and the student `/settings` bodies; the student learning components that used to carry sign treatment inside the student shell (assessment rows, exam panel, notice banner, submission and exam-start forms, mark-read toggle, grade card, term tabs) now carry the canon treatment on student pages, with the shared `Markdown` renderer and `AssessmentStatusBadge` unchanged. Future work must either extend this exception explicitly or migrate a surface — do not silently mix the canon dashboard treatment and the legacy sign bodies on one surface.

**Scoped extension — Teacher workspace canon parity (2026-12-24, superseding the 2026-12-16 Yellow Signs extension):** the Teacher workspace follows the student canon standard while keeping its sidebar IA (direction contract: `.impeccable/surfaces/src-app-protected-teacher-page-tsx.md`). The Teacher shell is the `DashboardShell` `canon` variant: sidebar structure, nav groups, pending badges, contextual Terms group, and mobile sheet are preserved, restyled through `canonSidebarClass` remapping `--sidebar-*` onto the neutral `--ov-*` theme (Grade 10 blue default; current destination = grade-tint row); the top bar is the `--ov-card` surface and the canvas is `--ov-ground`. Yellow no longer marks wayfinding — the dashboard awaiting-grading band is an `--ov-tint` banner with an accent call-to-action — and survives only categorically (Grade 8 band). Subject contexts (term/module/lesson/assessment headers) re-declare the subject's grade theme via `gradeThemeTokensClass(subject.gradeLevel)` on the page root, and subject cards/headers use the grade-band pattern (grade + term written out, no gate numerals). Teacher surfaces consume the shared canon classes from `src/components/sign/sign-classes.ts`; the legacy `--sign-*` classes and the `sign` shell variant remain in code for the student `/settings` bodies and compatibility, unused by any route. Admin pages keep the default Register shell; an administrator in `/teacher/*` (Academic Oversight, read-only) sees the canon shell with oversight labelling unchanged. Teacher Settings use the canon variant; student Settings keep `StudentShell`.

### Inputs / Fields

- **Style:** 32px tall, 12px text, padding 4px 10px, transparent fill (30% `input` fill in dark), 1px `input` border, sharp corners, Muted Slate placeholders. The native date-time and teacher assessment inputs hand-clone this exact class string — new native fields must match it, not improvise.
- **Focus:** Border becomes the ring color with a 1px ring at 50% — the same focus grammar as buttons, so keyboard travel reads as one system.
- **Error / Disabled:** Invalid fields take a destructive border and red ring (softened in dark). Disabled fields drop to 50% opacity over a 50% `input` fill and refuse the pointer. Textareas share the grammar at a 64px minimum height with 8px vertical padding.
- **Student canon exception:** the dashboard `SubjectSearch` field is a scoped custom form, not the square Input — `min-h-12`, 10px radius, `--ov-line` border on `--ov-card`, 14px medium text, clear button on the tint — taking a 2px `--ov-focus` ring on focus-within.

### Navigation

One staff shell nav, workspace-configured. The `DashboardShell` sidebar sets 14px-class icon-plus-label rows (18px Lucide glyphs) whose active item is marked `aria-current="page"` and carries the single indigo voice via the Sidebar primitive's active state; pending-count badges are tabular text, never color alone. Below `lg` the same nav moves into the sidebar sheet. Cross-workspace links appear in the sidebar footer only when the signed-in user's verified roles permit them — never expose a workspace link the server would refuse. Workspace switching is centralized in `workspaceLinksForRoles()` (`src/components/layouts/workspace-config.ts`): footer links (Browse subjects for any academic session, My learning for students, Teaching for teacher/admin, Administration for admins) are built only from the verified session roles, each wrapper filters out its own home, and account labels always name the effective role (admin > teacher > student). Settings uses static per-role groups with no extra queries; there is no shell header search on the canon student shell — the enrolled-subject search (`SubjectSearch`) lives in the student dashboard's subjects header. Teacher navigation is sidebar groups — Teaching (Overview), Subjects (authorized list with pending-grading badges), and a contextual Terms group inside a subject — with subject/term context resolved on nested module/lesson/assessment routes from server-built id maps, never from URL segments alone. Admin section navigation is the sidebar group (Overview | Reviews | Users | Subjects | History), replacing the former chip row — in-page filter chips (queue status) keep the neutral mist selection grammar. Tabs follow the same restraint: a Mist Fill list padded 3px, square triggers at 12px medium, the active trigger lifting to Paper White (or the `line` variant's 2px ink underline bar). Role-aware delivery (2026-12-16): route layouts select the shell by the viewer's effective role — students always get `StudentShell` (canon top bar + bottom tabs on phones, left rail on desktop, same `STUDENT_NAV_ITEMS` destinations with `aria-current="page"`; active tab in accent-text, active rail row on the grade tint); teachers get the Teacher sign variant; admins get the default Admin shell — including on the shared `/student/subjects` catalogue, which is read-only for non-students. Student destinations (Deadlines, Help, My learning) render only for student viewers and their routes reject other roles server-side. See `docs/superpowers/specs/2026-12-16-teacher-dashboard-and-navigation-design.md` for the route × role table.

### Overlays (Dialog, Popover, Menu, Tooltip)

Dialogs center a square Paper White surface (`bg-popover`) at `max-w-[calc(100%-2rem)]`/`sm:max-w-sm`, 16px padding, ghost-ringed, over a 10% black scrim with an extra-small backdrop blur; titles are 14px medium, descriptions 12px relaxed muted, and the close affordance is a ghost icon button at the top-right. Popovers and menus share the anchored grammar — square, ghost-ringed, Floating Medium shadow, 100ms fade/zoom-plus-2px-slide entrances — with popovers at 10px padding and 288px width, menus at 8px item padding with Mist Fill highlight. Tooltips invert the pair: Register Ink fill, Paper White text, 6px vertical padding, and a 10px rotated square arrow.

### Progress

The shared Progress is a square 4px Mist Fill track with a sharp indigo indicator — the ledger rule applied to a bar. The Register signature cards use the same square bar at 6px (Mist Fill track, indigo fill). Either way the bar is a statement of completion, kept visually separate from grades: progress shows learning done, never a score. Student canon dashboard progress is a scoped exception: `SubjectCard` is an 8px full-round track (`--ov-line`) filled in the grade's text shade via `progressClass` (Grade 8 `#B45309` in light / `#FACC15` in dark — never raw `#FFCC00` on a light track), and `ContinueCard` is a segmented row of 8px full-round segments in `--ov-accent-text` over the hero wash, always with the "x of y lessons complete" text beside it.

## Do's and Don'ts

### Do:

- **Do** theme through the semantic tokens (`primary`, `card`, `muted-foreground`, `border`, `ring`) so light and dark remap for free; do not branch on mode to pick raw colors.
- **Do** keep every new shared primitive square (0px) with a 1px hairline or ghost-ring edge, and save the derived radius scale (6–26px) for the rare primitive whose object is inherently round.
- **Do** reserve Register Indigo for the single most important action or active state per screen (The One Voice Rule), and Grade Red for errors and destructive acts only.
- **Do** put a visible `focus-visible` treatment — ring-colored border plus 1px ring at 50% — on every interactive element; never remove it.
- **Do** set controls at 12px medium and page body at 14px, headings in Inter at medium/semibold steps, and compare-able numerals in `tabular-nums`.
- **Do** define resting cards and dialogs with the 1px ghost ring and reserve shadows for floating popovers and menus (Floating Medium/Large).
- **Do** compose inside the shared `DashboardShell` (sidebar + branding + top bar + theme toggle + account footer) and check every staff surface at phone width (sidebar sheet) and desktop width, with Lucide icons at 16px in controls and 18px in navigation. Expose cross-workspace links only when the user's verified roles permit them. Student surfaces compose inside `StudentShell` (canon top bar + bottom tabs on phones, left rail on desktop) and must be checked the same two ways.
- **Do** use the official school seal (`src/images/san-bartolome-highschool-logo.webp`) as the identity asset where a logo is needed, per the brand commitment in PRODUCT.md.
- **Do** on the student canon dashboard/shell, theme through the scoped `--ov-*` tokens (base `studentOverhaulBaseTokensClass` plus `gradeThemeTokensClass(themeGrade)`, derived in `student/layout.tsx` from the most frequent approved-enrollment grade), and keep the legacy `--sign-*` declarations only for the non-dashboard student bodies (Teacher canon surfaces declare the neutral theme at the shell root and per-subject themes at subject boundaries); document the grade themes in prose, not as `:root`/`.dark` frontmatter tokens.
- **Do** pair every grade colour with grade text and every percent with a text status, and fill student dashboard progress only in the grade's text shade (`progressClass`).

### Don't:

- **Don't** invent school colors, a second accent, or a display face into the shared Register system — none are confirmed brand commitments; the shared token palette above is the whole shared palette (the scoped student `--ov-*` grade themes and the Teacher sign tokens are documented exceptions, not new shared tokens).
- **Don't** reintroduce the retired student dialect (pink-100 wash, 18px card radius, whisper shadows, subject-band hex cycle `#6044e8`/`#068573`/`#bc6206`/`#c31757`, gradient surface) anywhere — it no longer exists in code and is not a brand commitment.
- **Don't** add drop shadows to resting cards, inputs, or buttons, and don't stack a border, a ring, and a shadow on the same edge.
- **Don't** invent new `sidebar-*` hues beyond the tokens the Sidebar primitive already consumes, don't build on the unreferenced `chart-*` tokens, and don't hardcode raw hex in components that have a semantic token.
- **Don't** use indigo or red as decoration — no indigo fills behind body copy, no red badges for emphasis, no new hues to mean "important."
- **Don't** hide, thin, or replace the focus ring with a background tint alone; keyboard focus must stay findable at a glance.
- **Don't** introduce rounded corners, new breakpoints, or custom easing curves into the shared system — 0px corners, the four Tailwind breakpoints (plus the one incumbent `min-[420px]` step), and 100ms state transitions are the incumbent shared grammar; the student canon 14px/10px rounding is a scoped exception, not a shared-system precedent.
- **Don't** on the student canon dashboard, reintroduce Yellow Signs chrome (black sign bar, Fira display, monumental gate numerals) or forgive a raw yellow progress fill on a light track; Grade 8 yellow inverts — black-on-yellow fills, `#B45309` (light) / `#FACC15` (dark) text.
