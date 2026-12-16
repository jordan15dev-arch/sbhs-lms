# Student Dashboard “Day Planner” Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild `/student` as a warm, phone-first “school day planner” — a green Up-next hero, a per-subject color/icon tile grid, and a due-soon pill — with a new page-scoped visual system and zero behavior/data changes.

**Architecture:** New palette/type/shape tokens are scoped to the student dashboard page via a `.dp-scope` CSS-variable block in `globals.css` (light + `.dark` remap); components render Lucide icons and inline styles from a pure `subject-theme.ts` mapping. Data flow, session handling, search params, and routes are untouched; `subject-status.ts` is reused as-is.

**Tech Stack:** Next.js 16 (App Router), React 19, Tailwind CSS v4 (`@theme inline` in `src/app/globals.css`), shadcn `base-lyra` primitives, Lucide icons, Better Auth (unchanged), `node:test` unit/SSR tests, Playwright + axe browser spec.

**Spec:** `docs/superpowers/specs/2026-12-16-student-dashboard-day-planner-design.md`

## Global Constraints

- Real data only from `getStudentDashboard` (`src/features/performance/student.ts`): `subjects[]` (`id, title, gradeLevel, teacher, term, next?, percent`), `continueItem` (`title, href, subject, module, completed, total`), `stats` (`enrolled, lessonsCompleted, averageCompletion, dueSoon`). `dueSoon` is a **count only** — v1 shows it as a tappable pill linking to `/student/calendar`; the dated item list is a deferred phase-2 data change.
- No changes to: `getStudentDashboard`, session/authorization (`academicPageSession`), Prisma schema, routes, `subject-status.ts` behavior, Teacher/Admin surfaces, or `DashboardShell`.
- WCAG 2.2 AA in light and dark mode. Text contrast ≥ 4.5:1 for normal text; every status/progress meaning also carried by text (never color alone); 44px (`min-h-11`) targets for primary links/buttons; visible `focus-visible` ring on every interactive element; all motion disabled under `prefers-reduced-motion`.
- Exactly one continue state renders: hero (`continueItem`), caught-up panel (subjects exist, no `continueItem`), or no-enrollments panel (no subjects).
- New design tokens are page-scoped (`.dp-scope`); global `:root`/`.dark` tokens in `globals.css` are not modified. Plus Jakarta Sans loads via `next/font/google` as `--font-display` and is used only on `/student` in v1.
- Accent-colored text on its own tint must meet 4.5:1 — use the pre-verified darker accents in Task 3’s table (the mockup’s original hues measured as low as 3.26:1 and were darkened).
- Run `npx tsc --noEmit` and ESLint on touched files per task; targeted tests: `npx tsx --test tests/unit/student-dashboard.test.ts`. Browser spec runs on a Windows machine (harness hardcodes Windows Postgres paths); manual preview uses the disposable demo stack on port 3001 (see spec verification).

## Review Focus

Most likely to bite a person using this software; each is pinned by a test in its owning task:

1. **A subject title that matches no keyword** (e.g. a new subject added by Admin) — the tile must still render a deterministic tint/icon and its name, never crash or render blank.
2. **A module with many lessons (e.g. 30 taught lessons)** — the hero’s segmented progress must not overflow the card; segments cap at 12 with the text “N of T lessons complete” always present (hero test, Task 5).
3. **Zero due-soon items** — no “0 due” pill/badge may render anywhere; the calendar link appears only when `dueSoon > 0` (page test, Task 6).
4. **Finalized term subjects** — percent-derived status may read “In progress” beside “No remaining lessons this term” (known limitation carried from the previous spec); the tile must not claim “Term complete” unless percent is 100 (theme/status tests, Tasks 3–4).
5. **Dark mode on the cream palette** — tints, hero gradient, and pills must remain AA-legible under `.dark`; verified by contrast table (Task 1) + axe (Task 8) + manual preview.

---

### Task 1: Page-scoped Day Planner tokens + display font

**Files:**
- Modify: `src/app/globals.css` (append after the `.dark` block / before `@layer base`, ~line 119)
- Modify: `src/app/layout.tsx:3,27-33` (add font import, const, html className entry)

**Interfaces:**
- Produces: CSS variables `--dp-canvas`, `--dp-card`, `--dp-ink`, `--dp-muted`, `--dp-primary`, `--dp-primary-deep`, `--dp-cta`, `--dp-on-cta`, `--dp-focus`, `--dp-shadow-hero`, `--dp-shadow-tile` defined under `.dp-scope` (light) and `.dp-scope` inside `.dark` (dark remap); Tailwind theme var `--font-display` mapping to `var(--font-display)`.
- Consumes: nothing.

- [ ] **Step 1: Write the failing check**

```bash
grep -c "dp-scope" src/app/globals.css   # expect 0
grep -c "Plus_Jakarta_Sans" src/app/layout.tsx   # expect 0
```

- [ ] **Step 2: Run it to verify it fails**

Run the greps above. Expected: both print `0`.

- [ ] **Step 3: Add tokens to `globals.css`**

Append a `.dp-scope { … }` block (and a `.dark .dp-scope { … }` block) after the existing `.dark` token block and before `@layer base`. Exact values:

Light: `--dp-canvas:#FAF7F2; --dp-card:#FFFFFF; --dp-ink:#1A2332; --dp-muted:#5B6B7F; --dp-primary:#0E7C66; --dp-primary-deep:#0A5F4F; --dp-cta:#FFC24D; --dp-on-cta:#3D2C00; --dp-focus:#0E7C66; --dp-shadow-hero:0 12px 26px rgba(14,124,102,.35); --dp-shadow-tile:0 3px 10px rgba(26,35,50,.07);`

Dark: `--dp-canvas:#0F1722; --dp-card:#1B2635; --dp-ink:#EDF2F7; --dp-muted:#9DB2C8; --dp-primary:#2FA88C; --dp-primary-deep:#14705A; --dp-cta:#FFC24D; --dp-on-cta:#3D2C00; --dp-focus:#7FD8BE; --dp-shadow-hero:0 12px 26px rgba(0,0,0,.45); --dp-shadow-tile:0 3px 10px rgba(0,0,0,.35);`

Also add `--font-display: var(--font-display)` is NOT needed; instead add to the `@theme inline` block: `--font-display: var(--font-display);` is wrong — follow the existing pattern (`--font-sans: var(--font-sans)`) by adding `--font-display: var(--font-display);`. (The `next/font` variable and the theme variable share the name `--font-display`, exactly like `--font-sans` today.)

- [ ] **Step 4: Load Plus Jakarta Sans in `layout.tsx`**

Add `Plus_Jakarta_Sans` to the `next/font/google` import (line 3), define
`const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-display", weight: ["700", "800"] });`
after `geistMono`, and add `jakarta.variable` to the `<html>` `cn()` class list (line 33) after `inter.variable`. Do not remove any existing font.

- [ ] **Step 5: Verify**

Run: `npx tsc --noEmit && grep -c "dp-scope" src/app/globals.css`
Expected: tsc clean; grep prints ≥ 2 (light + dark blocks).

- [ ] **Step 6: Commit**

```bash
git add src/app/globals.css src/app/layout.tsx
git commit -m "feat(student-dashboard): add day-planner scoped tokens and display font"
```

---

### Task 2: Subject theme mapping (`subject-theme.ts`)

**Files:**
- Create: `src/components/dashboard/subject-theme.ts`
- Test: `tests/unit/student-dashboard.test.ts` (append tests)

**Interfaces:**
- Produces: `export type SubjectTheme = { tint: string; accent: string; Icon: LucideIcon }` and `export function subjectTheme(title: string, index: number): SubjectTheme`. `accent` values are the AA-verified darker hues below (accent-on-tint ≥ 4.5:1, verified against each tint).
- Consumes: `lucide-react` named exports `Calculator, FlaskConical, BookOpen, Languages, Palette, Globe2, Wrench, MonitorSmartphone, HeartHandshake, Book` (all confirmed present in the installed version).

- [ ] **Step 1: Write the failing tests**

Append to `tests/unit/student-dashboard.test.ts`:

```ts
test("subjectTheme maps known subjects to their accent and icon", () => {
  assert.equal(subjectTheme("Mathematics 10", 0).accent, "#1D5FC4");
  assert.equal(subjectTheme("Science 10", 0).accent, "#0E7C66");
  assert.equal(subjectTheme("English 10", 0).accent, "#6D28D9");
});

test("subjectTheme is deterministic and total for unknown titles", () => {
  const a = subjectTheme("Cookery NCII", 3);
  const b = subjectTheme("Cookery NCII", 3);
  assert.equal(a.accent, b.accent);
  assert.equal(a.Icon, b.Icon);
  assert.ok(a.tint.startsWith("#"));
});
```

Add the import: `import { subjectTheme } from "@/components/dashboard/subject-theme";`

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx tsx --test tests/unit/student-dashboard.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `subjectTheme`**

Keyword match (case-insensitive, first match wins) then fallback by `index % 8` over the same ordered palette; `Icon` is the Lucide component itself (components must render it — this file stays `.ts`, no JSX):

| Match (any of) | tint | accent | Icon |
|---|---|---|---|
| `math` | `#E3EFFC` | `#1D5FC4` | Calculator |
| `science` | `#E7F3EF` | `#0E7C66` | FlaskConical |
| `english` | `#F1EAFB` | `#6D28D9` | BookOpen |
| `filipino` | `#FDEBEC` | `#B4232A` | Languages |
| `mapeh` | `#FDEEEC` | `#C81E1E` | Palette |
| `araling` / `panlipunan` / `social` | `#E6F4F1` | `#0F766E` | Globe2 |
| `tle` / `ict` / `technical` | `#FEF3DC` | `#92580A` | Wrench (`tle`), MonitorSmartphone (`ict`) |
| `values` / `espiritual` / `edukasyon sa pagpapakatao` | `#FFF4E0` | `#9A4B00` | HeartHandshake |
| fallback | palette row `index % 8` | same row | Book |

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx tsx --test tests/unit/student-dashboard.test.ts`
Expected: PASS (all tests).

- [ ] **Step 5: Lint + typecheck**

Run: `npx eslint src/components/dashboard/subject-theme.ts tests/unit/student-dashboard.test.ts && npx tsc --noEmit`
Expected: clean.

- [ ] **Step 6: Commit**

```bash
git add src/components/dashboard/subject-theme.ts tests/unit/student-dashboard.test.ts
git commit -m "feat(student-dashboard): add per-subject color and icon theme"
```

---

### Task 3: Subject tile (`subject-card.tsx`)

**Files:**
- Modify: `src/components/dashboard/subject-card.tsx` (rewrite)
- Test: `tests/unit/student-dashboard.test.ts` (extend the SubjectCard test)

**Interfaces:**
- Consumes: `subjectTheme(title, index)` from Task 2 (new prop `index: number` added to `SubjectCard`), `subjectStatusLabel(percent)` from `subject-status.ts`, `gradeLevelLabel`, `termLabel`, `SubjectCardData`.
- Produces: `SubjectCard({ subject, index }: { subject: SubjectCardData; index: number })`.

- [ ] **Step 1: Update/extend the failing test**

In the existing SubjectCard test, pass `index: 0` and add assertions:

```ts
assert.match(html, /role="progressbar"/);
assert.match(html, /aria-label="Term progress 57% \(In progress\)"/);
assert.match(html, /style="background-color:#E3EFFC/);   // tint from theme (Mathematics)
assert.match(html, /Mathematics/);
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test tests/unit/student-dashboard.test.ts`
Expected: FAIL (no tint style / missing index prop).

- [ ] **Step 3: Rewrite `SubjectCard` as the colored tile**

- Root: `<Link href={/student/subjects/${subject.id}}>` with classes `group block rounded-[18px] bg-[var(--dp-card)] p-4 shadow-[var(--dp-shadow-tile)] transition hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dp-focus)]`.
- Icon square: `<span style={{ backgroundColor: theme.tint }} className="flex size-11 items-center justify-center rounded-[13px]"><theme.Icon aria-hidden size={22} style={{ color: theme.accent }} /></span>` (render via a capitalized local `const Icon = theme.Icon`).
- Title: `font-display` (Tailwind: `font-display` utility from `--font-display`) bold name; meta line `{teacher} · {termLabel(subject.term)}`; keep `gradeLevelLabel` in meta if space allows, else teacher · term only.
- Progress: `<div className="h-2.5 overflow-hidden rounded-full bg-[var(--dp-canvas)]" role="progressbar" aria-label={\`Term progress ${subject.percent}% (${status})\`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={subject.percent}><div className="h-full rounded-full" style={{ width: \`${subject.percent}%\`, backgroundColor: theme.accent }} /></div>`.
- Status line: `<p style={{ color: theme.accent }} className="text-xs font-bold">{status} · {subject.percent}%</p>` — accent text is AA-verified (Task 2 table); the word “Term complete” at 100% must be green-ink readable: when `percent === 100`, use `#12805C`-equivalent via `theme.accent` fallback is fine as-is; do not add a second hue.
- Keep `subject.next` line (“Up next …” / “No remaining lessons this term”) under meta.
- Remove: `ChevronRight`, the muted header band, `rounded-none`, `border`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx tsx --test tests/unit/student-dashboard.test.ts && npx tsc --noEmit`
Expected: PASS + clean (note: `page.tsx` still passes no `index` — fix that in Task 6; if tsc fails here on the missing prop, update the single call site now with the map index and adjust Task 6 accordingly).

- [ ] **Step 5: Commit**

```bash
git add src/components/dashboard/subject-card.tsx tests/unit/student-dashboard.test.ts
git commit -m "feat(student-dashboard): restyle subject card as colored tile"
```

---

### Task 4: Up-next hero + caught-up panel (`continue-card.tsx`)

**Files:**
- Modify: `src/components/dashboard/continue-card.tsx` (rewrite)
- Test: `tests/unit/student-dashboard.test.ts` (extend ContinueCard/CaughtUpCard tests)

**Interfaces:**
- Consumes: `ContinueItem` type; existing test contracts (progressbar role + `aria-valuenow`, “Resume lesson” text, `min-h-11` on the CTA, “Nothing new to resume this term”, `/student/subjects` link).
- Produces: `ContinueCard({ item })`, `CaughtUpCard()` (unchanged signatures).

- [ ] **Step 1: Extend the failing tests**

Add to the ContinueCard test:

```ts
assert.match(html, /aria-label="Continue learning"/);
assert.match(html, /Up next/);
assert.match(html, /style="background-color:#FFC24D/);   // amber CTA fill
const segments = html.match(/data-seg=/g)?.length ?? 0;
assert.ok(segments <= 12, "segments capped at 12");
```

Add a long-module case: render with `completed: 17, total: 30` and assert `aria-valuenow="17"`, `aria-valuemax="30"`, text `17 of 30 lessons complete`, and segments ≤ 12.

CaughtUpCard test additions: `/role="status"/` region label `aria-label="Continue learning"` retained; text `/Pick a subject below/`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx tsx --test tests/unit/student-dashboard.test.ts`
Expected: FAIL (no “Up next”, no segments, no amber fill).

- [ ] **Step 3: Rewrite `ContinueCard` as the green hero**

- Section: `aria-label="Continue learning"`, classes `rounded-[22px] bg-gradient-to-br from-[var(--dp-primary)] to-[var(--dp-primary-deep)] p-5 text-white shadow-[var(--dp-shadow-hero)] sm:p-6`.
- Eyebrow: `UP NEXT · {item.subject}` small bold, color `#BDE8DA` — note: 3.84:1 on `--dp-primary` fails AA for normal text; use white at full opacity for the eyebrow text instead (≥4.5:1 on both gradient stops), or `#FFFFFF` with `opacity-90`. Do not ship `#BDE8DA` on green.
- Title: `<h2 className="font-display text-2xl font-extrabold leading-snug">Module {item.module} — {item.title}</h2>`.
- Segments: container `role="progressbar"` with the existing `aria-label`/`aria-valuenow`/`aria-valuemax` contract, `aria-hidden` on inner spans; render `min(total, 12)` spans `data-seg` with `h-2.5 flex-1 rounded-full`, filled `style={{ backgroundColor: "#FFC24D" }}` for the first `round(segments * completed / total)` (at least 1 when completed > 0), others `bg-white/35`. Transition `transition-[background-color] duration-300 motion-reduce:transition-none`.
- Text under segments: `{completed} of {total} lessons complete` (always rendered, white).
- CTA: `<Link href={item.href}>` pill: `mt-4 flex min-h-11 items-center justify-center gap-2 rounded-full px-6 text-base font-extrabold shadow-[var(--dp-shadow-tile)] transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--dp-primary-deep)]` with `style={{ backgroundColor: "var(--dp-cta)", color: "var(--dp-on-cta)" }}`, content `Resume lesson` + `<ArrowRight size={18} aria-hidden />`.
- Subject prefix in eyebrow uses `item.subject` verbatim.

- [ ] **Step 4: Rewrite `CaughtUpCard` in the same slot**

Same section shell but `bg-[var(--dp-card)] text-[var(--dp-ink)] shadow-[var(--dp-shadow-tile)]` (no gradient — no action to push): eyebrow chip `Continue learning`, heading `Nothing new to resume this term`, copy `Pick a subject below to review earlier lessons, or browse the catalogue for more.`, CTA pill to `/student/subjects` filled `var(--dp-primary)` with white text, `min-h-11`, same focus treatment (ring `--dp-focus`).

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx tsx --test tests/unit/student-dashboard.test.ts && npx tsc --noEmit && npx eslint src/components/dashboard/continue-card.tsx`
Expected: PASS + clean.

- [ ] **Step 6: Commit**

```bash
git add src/components/dashboard/continue-card.tsx tests/unit/student-dashboard.test.ts
git commit -m "feat(student-dashboard): restyle continue band as up-next hero"
```

---

### Task 5: Page composition (`student/page.tsx`)

**Files:**
- Modify: `src/app/(protected)/student/page.tsx` (rewrite layout JSX; keep data/session/search logic lines 22–30 untouched except where noted)
- Modify: `src/components/dashboard/no-enrollments.tsx` (restyle only)
- Test: `tests/browser/shell-visual.spec.ts` (Task 8 owns the spec edits; this task only keeps SSR-relevant text)

**Interfaces:**
- Consumes: `getStudentDashboard` (unchanged), `ContinueCard`, `CaughtUpCard`, `SubjectCard({subject, index})`, `NoEnrollments`, `subjectStatusLabel` (via SubjectCard), `Empty` primitives.
- Produces: page structure with `id="main-content"`, greeting heading (accessible name still matches `/Good (morning|afternoon|evening)/`), Summary region (see below), subjects section `id="subjects"`.

- [ ] **Step 1: Document the assertions this layout must satisfy** (no new unit test — page is server-component/data-bound; browser spec in Task 8 covers it)

Required rendered text/roles: greeting heading; exactly one of Resume link / “Nothing new to resume this term” / “No subjects yet”; Summary region containing `Subjects enrolled`, `Lessons completed`, `Average progress`, and a `/Due soon/` link **only when `dueSoon > 0`**; `Your subjects` heading when subjects exist; search no-results panel with `role="status"` and a `Clear search` link to `/student`.

- [ ] **Step 2: Rewrite the JSX in `page.tsx`**

Structure (keep lines 22–30 data logic verbatim; only the `return` JSX changes):

```tsx
return <main id="main-content" className="dp-scope -mx-4 -my-6 min-h-full bg-[var(--dp-canvas)] px-4 py-6 text-[var(--dp-ink)] sm:-mx-8 sm:px-8">
```

Wait — the shell wraps children in `mx-auto w-full max-w-[1328px] px-4 py-6 sm:px-8` (`dashboard-shell.tsx:239`). Use negative margins equal to that padding so the cream canvas bleeds edge-to-edge within the content column:
`className="dp-scope -mx-4 -my-6 bg-[var(--dp-canvas)] px-4 py-6 text-[var(--dp-ink)] sm:-mx-8 sm:px-8"` and do **not** add `min-h-full` (breaks if the shell column is taller than content; canvas height follows content, which is acceptable — if a gap shows under the fold on short pages, revisit with `min-h-[calc(100dvh-70px)]` only after visual check).

Sections in order:

1. **Header:** eyebrow `<time>` (date, muted, uppercase) + chip `<span className="rounded-full bg-[var(--dp-card)] px-3 py-1 text-xs font-bold text-[var(--dp-primary)] shadow-[var(--dp-shadow-tile)]">{termLabel-ish}</span>` — the page does not currently compute term/grade labels for the header; use the first subject’s term if `subjects[0]` exists: `{subjects[0] ? termLabel(subjects[0].term) : null}` and omit the chip entirely when there are no subjects (never render an empty pill). Greeting: `<h1 className="font-display text-3xl font-extrabold sm:text-4xl">{greeting}{name && `, ${name}`}</h1>`. Sub-line unchanged text.
2. **Hero slot:** `{data.continueItem ? <ContinueCard … /> : data.subjects.length > 0 ? <CaughtUpCard /> : null}` (unchanged logic).
3. **Summary:** keep `section aria-label="Summary"`. Phone: three-number row (Subjects enrolled / Lessons completed / Average progress) in one white rounded panel; desktop (`lg`): the same panel becomes the rail ring card — ring SVG (`averageCompletion`, circumference math: `r=46, C≈289`, `strokeDashoffset = 289 - 289*pct/100`, `role="img"` + `aria-label={\`Average progress ${averageCompletion}%\`}` on the svg) plus the three numbers beneath. The **Due soon** pill is a separate element under the header sub-line (not inside Summary): rendered only when `data.stats.dueSoon > 0`:
   `<Link href="/student/calendar" className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full bg-[#FDEBEC] px-4 text-sm font-bold text-[#B4232A] …">{data.stats.dueSoon} due in the next 7 days</Link>` (dark: `dark:bg-[#3A1F24] dark:text-[#FFB3B8]`). Accessible name must match `/\d+ due in the next 7 days/`.
   Note: this differs from the current strip (due segment inside Summary) — Task 8 updates the browser spec to assert the pill independently and the Summary region for the three stat labels only.
4. **Subjects / no-enrollments:** `data.subjects.length === 0 ? <NoEnrollments /> : (…)` as today. Grid: `grid gap-4 sm:grid-cols-2 xl:grid-cols-3`, map with index: `{data.subjects.map((subject, index) => … <SubjectCard key={subject.id} subject={subject} index={index} />)}`. Search filtering and the `Empty` no-results panel unchanged in behavior; restyle wrapper to planner tokens (`rounded-[22px] bg-[var(--dp-card)]`) and keep `role="status"`.
5. **Desktop rail:** wrap hero+subjects in `<div className="lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-6">`: left column = hero + subjects; right rail = Summary section; phone order must remain hero → summary → subjects ( achieves this by rendering Summary before the grid wrapper on mobile and inside the rail via `lg:order`… simpler: render Summary once, place the wrapper grid only around hero+subjects with the rail as a second grid child that stacks first on mobile via `order` utilities — implementer picks the simplest structure that yields: mobile [header, hero, summary, subjects], desktop [header, left: hero+subjects, right: summary]. Document the chosen structure in the commit body.

- [ ] **Step 3: Restyle `NoEnrollments`**

Keep both buttons and copy; add `className="w-full rounded-[22px] bg-[var(--dp-card)] shadow-[var(--dp-shadow-tile)]"` to the `Empty` root and `font-display` to `EmptyTitle`. No behavior change. (If `.dp-scope` is not an ancestor in some render path, the panel falls back to inherited tokens — acceptable; the page always wraps it.)

- [ ] **Step 4: Verify typecheck + lint (SSR routes not unit-testable here)**

Run: `npx tsc --noEmit && npx eslint "src/app/(protected)/student/page.tsx" src/components/dashboard/no-enrollments.tsx && npx tsx --test tests/unit/student-dashboard.test.ts`
Expected: all clean/pass. (If Task 3’s Step 4 already fixed the `index` call site, reconcile — do not duplicate.)

- [ ] **Step 5: Commit**

```bash
git add "src/app/(protected)/student/page.tsx" src/components/dashboard/no-enrollments.tsx
git commit -m "feat(student-dashboard): compose day-planner page layout"
```

---

### Task 6: Browser spec updates + full verification

**Files:**
- Modify: `tests/browser/shell-visual.spec.ts:53-81` (student section only)
- Modify: `DESIGN.md` (scoped-exception note under the student surface description)

**Interfaces:**
- Consumes: rendered page from Task 5; existing axe/overflow/no-results assertions (unchanged lines 90–126).

- [ ] **Step 1: Update the student assertions**

Replace lines 53–81’s Summary/due logic with:

```ts
// Day-planner: Summary region holds the three stats; the due pill is
// independent and rendered only when there is something due.
const summary = studentPage.getByRole("region", { name: "Summary" });
await expect(summary.getByText("Subjects enrolled")).toBeVisible();
await expect(summary.getByText("Lessons completed")).toBeVisible();
await expect(summary.getByText("Average progress")).toBeVisible();

const duePill = studentPage.getByRole("link", { name: /\d+ due in the next 7 days/i });
// due count is seed-dependent; pill must link to the calendar when present.
if ((await duePill.count()) > 0) {
  await expect(duePill).toHaveAttribute("href", "/student/calendar");
}
```

Keep: exactly-one-continue-state assertion, status-label assertion, axe, overflow, no-results panel, screenshots (desktop + 412px mobile).

- [ ] **Step 2: Add the DESIGN.md scoped-exception note**

Append one short paragraph after the “Signature dashboard cards” paragraph (line 276 area): the student dashboard surface (`/student`) is a deliberate scoped exception using page-scoped `--dp-*` tokens (Plus Jakarta Sans display, rounded planner cards); global tokens, shell, and Teacher/Admin surfaces are unaffected. Future work must either extend the exception explicitly or migrate back — do not silently mix the two systems on one surface.

- [ ] **Step 3: Run the full local verification suite**

```bash
npx tsc --noEmit
npx eslint "src/app/(protected)/student/page.tsx" src/components/dashboard/continue-card.tsx src/components/dashboard/subject-card.tsx src/components/dashboard/subject-theme.ts src/components/dashboard/no-enrollments.tsx src/app/layout.tsx
npx tsx --test tests/unit/student-dashboard.test.ts
npm test   # expect the one known pre-existing failure: tests/integration/reset-password.test.ts (DATABASE_URL unset standalone) — record it, do not chase it
```

Expected: tsc/ESLint clean; unit tests pass; `npm test` shows only the known reset-password environment failure.

- [ ] **Step 4: Manual preview on the disposable demo stack**

```bash
# demo DB + app (already provisioned; see spec) — restart app if needed:
podman ps --format '{{.Names}} {{.Status}}'   # sbhs-demo-db must be Up
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3001/student   # expect 307/200 with session
```

Sign in at `http://localhost:3001` with `demo.student@sbhs.test` / `DemoStudent123!` and visually check: hero, summary ring/panel, due pill (demo seed has dueSoon 6), Science 10 tile tint, dark mode toggle, 412px width (no horizontal scroll). Record results; fix any overflow before committing Step 6.

- [ ] **Step 5: Windows browser run (owner machine / CI)**

```bash
npx playwright test tests/browser/shell-visual.spec.ts
```

Expected: PASS including axe (`wcag22aa`) with zero serious/critical violations. This environment cannot run it (harness hardcodes Windows Postgres paths in `tests/browser/env-setup.ts`) — do not mark the branch merge-ready until this passes somewhere.

- [ ] **Step 6: Commit**

```bash
git add tests/browser/shell-visual.spec.ts DESIGN.md
git commit -m "test(student-dashboard): update browser assertions for day-planner layout"
```

Then: `graphify update .` (graphify-out is gitignored) and stop the demo stack when the preview is done (`podman stop sbhs-demo-db`; the `/tmp/opencode/demo-app` worktree removal is owner’s call).

---

## Self-Review Notes

- **Spec coverage:** layout (Task 5), tokens/type (Task 1), subject identity (Task 2), tile (Task 3), hero/caught-up (Task 4), summary ring + due pill (Task 5, count-only = phase-2 decision honored), search/no-enrollments states (Task 5), dark mode (Task 1 tokens + Task 6 axe/preview), DESIGN.md exception (Task 6). Finalized-term wording limitation explicitly carried (Review Focus #4). No spec requirement lacks a task.
- **Step scan:** each step names exact files, signatures (`subjectTheme(title, index)`, `SubjectCard({subject, index})`), values (token hex table), and commands with expected output. Builder latitude is confined to: Summary/rail DOM structure (constrained by required mobile/desktop order), long-module segment rounding, icon picks beyond the table, and the canvas-height fallback noted in Task 5.
- **Type consistency:** `SubjectTheme { tint, accent, Icon }` produced in Task 2 and consumed in Task 3 with those exact names; `index` prop introduced in Task 3 and supplied in Task 5; `ContinueItem`/`SubjectCardData` fields used verbatim from `student.ts`.
- **Review Focus mapping:** #1 → Task 2 deterministic fallback test; #2 → Task 4 long-module test; #3 → Task 5 pill-gating + Task 6 spec; #4 → Tasks 3–4 status text tests (no “Term complete” unless 100%); #5 → Task 1 dark tokens + Task 6 axe/preview.
- **Proportion:** plan length is comparable to the spec; code blocks are limited to tests and the token table, no full component bodies are transcribed.
