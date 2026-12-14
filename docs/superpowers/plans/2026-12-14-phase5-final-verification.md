# Phase 5 — Final Verification (plan, pending approval)

Status: **Plan only — nothing implemented.** Baseline: `feat/unified-admin` @ `166c2e7`, clean tree.
Impeccable mode: **Operate**. References loaded for this phase: `audit`, `adapt`, `critique`
(+ `polish` carried from the Phase 3 session load). No new full critique has been run for this plan.

Baselines to compare against: original critique score **20/40**; finding IDs **14/21 addressed after Phase 3, 21/21 after Phase 4** (F1–F21 by ID accounting: Phases 1–2 = F1–F4/F7/F13/F14/F17/F18/F21, Phase 3 = F5/F6/F8/F20, Phase 4 = F9/F10/F11/F12/F15/F16/F19). Note `/40` (critique heuristics) and `/20` (audit dimensions) are different scales and must not be conflated.

## 1. Disposable browser-test environment

Goal: a real running app against a **synthetic-only** database, with a hard guarantee that no production/recovered database can be touched. The Phases 1–4 disposable-cluster procedure is reused and hardened:

1. Create a throwaway PostgreSQL 18 cluster (`initdb`, trust auth, UTF-8) in the approved temp dir on a checked-free port (55433 used previously; verify free, else pick another). Never use the installed service's credentials.
2. Create a database with a `phase5`-marked name. **Pre-flight identity gate before any migration:** assert the target URL hostname is `localhost`/`127.0.0.1` **and** the database name contains `phase5` **and** the schema is empty (no `User` table / no `_prisma_migrations`). Identify by schema profile, never by Console name (AGENTS.md database-safety rules). Abort on any mismatch.
3. Apply migrations with `DATABASE_URL` set **explicitly per-process** to the disposable URL (`prisma migrate deploy`). The configured `.env` `DATABASE_URL` is never read for this environment, and the app's own `DATABASE_URL` is never printed. Note `npm run build` itself runs the migrate script — it may only run with the disposable override in place (the script logs target host/database; check that log line before trusting a build).
4. Seed synthetic accounts through the app's own auth path (preferred: Better Auth `signUpEmail` server API so password hashing is exactly what login expects), then adjust disposable-only fields via Prisma (`emailVerified`, `role`, `teacherReview`, `banned`). Fallback if the server API is awkward in a tsx script: sign up through the running server's HTTP auth endpoints. Direct hash fabrication in SQL is avoided.
5. Seed data volume (all synthetic): verified admin; approved teacher; pending teacher applicant; rejected teacher applicant; students with pending/approved/rejected enrollments; a banned user; 21+ pending teacher requests and 21+ pending enrollments (pager page-2 and out-of-range checks); one draft and one published subject; a small audit trail produced by performing real admin actions during tests (not hand-written rows, except one null-payload legacy-style row if needed to prove summary fallback — inserted only in the disposable DB).
6. Build/start: `next build` then `next start` on a free localhost port (e.g. 3105) with the disposable env (`DATABASE_URL`, ephemeral `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL=http://localhost:<port>`). Ephemeral secrets live only in the test process env, never in repo files.
7. Teardown (verified, not assumed): stop app server → stop cluster (`pg_ctl stop`) → delete cluster directory → confirm port free and directory gone → `git status` clean except intended test code. Screenshots/traces go to a gitignored output dir or are deleted.

Authentication for tests: **real UI login** with synthetic credentials (exercises the sign-in form and session cookie path). Cookie injection from hand-made `Session` rows is the fallback only if UI login proves flaky — Better Auth session cookies are signed, so this is not assumed to be simple.

## 2. Playwright evaluation

Current state (verified this session): no `playwright`/`@playwright/test` in `node_modules`, no `ms-playwright` browser cache; Microsoft Edge **is** installed (`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`). `impeccable shot` was assessed in Phase 3: URL capture only, no session/form interaction — insufficient for authenticated Admin UAT.

| Option | What it gives | Cost / risk |
|---|---|---|
| **A. `@playwright/test` + downloaded Chromium (recommended)** | Test runner, fixtures, `webServer` lifecycle, keyboard/focus assertions (`toBeFocused`), emulated viewports/touch/`reducedMotion`, traces/screenshots on failure | New devDependency; one-time browser download (~150 MB to `%LOCALAPPDATA%\ms-playwright`, outside repo); keep to a single Chromium project |
| B. `@playwright/test` with `channel: "msedge"` | Same runner, drives already-installed Edge, no browser download | Ties tests to this machine's Edge; less portable for any future CI |
| C. `puppeteer-core` + system Edge | No download; scripting API adequate for clicks/keys | Hand-rolled assertions/reporting; more code to maintain than A/B |
| D. No new dependency (`impeccable shot` + manual clicks) | Zero install | Cannot carry an authenticated session (proven Phase 3); UAT stays manual — rejected as the primary path |

Recommendation: **A**, with B as the no-download fallback if the environment blocks the browser download. Optional add-on to decide at approval: `@axe-core/playwright` for automated axe scans per page (still not a screen-reader substitute — manual SR spot-check remains listed). Tests live in `tests/browser/` with their own script (e.g. `test:browser`) — deliberately **not** added to the default `npm test` suite, so the 54/55 baseline gate is unaffected. One Chromium project desktop (1280×800) plus one mobile-context project (390×844, touch) for adaptation checks; forced-colors/reduced-motion via emulation in specific specs.

## 3. Consolidated UAT matrix (Phases 1–4 carry-forward + Phase 5)

Automated in browser unless marked *manual*. Synthetic accounts only.

**Workflows (all Admin sections):** sign-in/out; Reviews approve/reject one-by-one incl. focus advancing to next row and to heading on empty; reversal dialog (reason required, discard guard, failure keeps reason); Users search debounce + Clear + status page-reset, sort headers, Manage open/close, Create User (Student-only), combined profile+role save, ban (duration validation incl. invalid input), unban, guarded delete (blocked names blockers + Ban steering; permitted delete), set-password dialog, session revoke, impersonate + stop (synthetic users only); Subjects create draft, publish/unpublish toasts, reassign dialog (success, unchanged-disabled, stale/ineligible teacher failure keeps dialog+selection, double-submit blocked while pending); History search/action filter (optgroups), pager, Details expansion content (human summary, no raw JSON, sensitive keys absent).

**Carry-forward specifics:**
- Phase 2: keyboard-only queue walk incl. last-row focus target; reversal discard flow; ban-duration validation messages; 200% zoom; SR spot-check (*manual screen reader — remains manual; automated checks cover names/roles/live regions*).
- Phase 3: **Manage-button focus return** on inspector close (Cancel, Save-success) and **heading fallback after delete**; dialog exit timing vs. the 150 ms focus timer; selected-vs-hover chip distinction at narrow width; Actions column at 390px with table scroll.
- Phase 4: Users pager live-region announcement (assert `aria-live` text updates); PagerRange parity; empty-state matrix (Reviews queue×status×search, History filter variants, Users filtered vs. truly empty — asserted by visible copy + next-step links working); teacher curriculum panel smoke (shared `WorkflowForm` error-colour change is cosmetic — one error-path check).
- **Responsiveness (adapt):** viewports 1280×800 and 390×844 (touch), 200% zoom simulated as halved CSS layout width (640px at 1280 physical) — assert no horizontal page scroll except inside the intented table containers, toolbar wraps, tap targets measured ≥24×24 CSS px (WCAG 2.5.8 AA floor; report, don't chase 44px on this desktop-first surface), no hover-only functionality (Details, menus all keyboard/touch operable).
- **Notifications:** Sonner toasts asserted by text after server-confirmed actions (approve, save, ban/unban, publish, reassign) and absence before confirmation where the pattern requires it.
- **Accessibility (audit dimensions):** keyboard tab order per page (shell → section nav → toolbar → rows → pager), visible focus (`toBeFocused` + computed outline/ring presence on chips, pager, sort buttons, text links), `aria-current`/`aria-sort`/`aria-live` assertions, heading uniqueness (one `h1` per Admin page), form labels; axe scans if approved. Reduced-motion emulation (`page.emulateMedia({ reducedMotion: "reduce" })`) for dialog/focus behaviour.

## 4. Timing-dependent focus — replace only on evidence

Known timer/rAF sites: Users Manage focus return (`setTimeout` 150 ms in `handleInspectorOpenChange`, `admin-users.tsx`), review focus-advance (`requestAnimationFrame` in `review-decision.tsx`). Phase 5 tests run these under (a) normal motion, (b) reduced motion, (c) slow-CPU throttling. **Only if a test demonstrates lost/duplicated focus** is the mechanism replaced, in order of preference: (1) Base UI Dialog completion/final-focus hooks if exposed by the installed version; (2) bounded retry-until-dialog-removed (e.g. poll `data-state`/DOM presence with a short cap, then focus target or heading fallback); (3) keep timer but gate on dialog unmount. Any replacement must preserve the heading fallback semantics and be covered by the same specs. No pre-emptive rewrite.

## 5. Final critique and release blockers

After UAT fixes (if any), run the full `/impeccable critique` on the Admin surface per `critique.md`: **dual isolated sub-agents** (Assessment A design review with rubric + personas incl. Administrator from PRODUCT.md; Assessment B detector + browser on the disposable env at desktop and 390px), synthesis, persisted snapshot via `critique-storage`, trend vs. the 20/40 baseline, and ID-by-ID status of F1–F21. Also run `/impeccable audit` (technical dimensions, /20 scale — reported separately, never blended with /40) and finish with a scoped `/impeccable polish` pass only for critique P0/P1 items that are verification defects, not redesign. The critique's Ask-the-User close applies at that time.

**Release blockers** (any one = blocker, listed in the final report): P0/P1 critique finding unfixed; any workflow spec failing; focus lost to `<body>` after any dialog close; auth/session reaching a non-disposable database (identity gate failure at any point); data loss or audit gaps in exercised workflows; keyboard path impossible on any Admin screen. P2/P3 items are recorded as follow-ups, not silent fixes.

## 6. Proposed implementation checkpoints

| # | Scope | Gate |
|---|---|---|
| C1 | Playwright devDep (per approval) + `playwright.config.ts`, disposable env scripts (cluster/migrate/seed/server lifecycle with identity gate), smoke spec: sign-in → Reviews loads | Env teardown verified; `npm test` baseline untouched |
| C2 | Workflow UAT specs: Reviews, Users (incl. danger-zone flows), Subjects (incl. reassign dialog paths), History (summaries/Details) | Specs green on disposable env |
| C3 | Responsive/keyboard/a11y/notification specs; reduced-motion + slow-CPU focus probes; **contingent** focus-timing fix only if probes fail | Specs green; any fix covered by its failing-then-passing spec |
| C4 | Final critique (dual-agent) + audit; polish-scoped fixes for P0/P1 verification defects only; re-run affected specs | Snapshot persisted; score vs. 20/40 reported |
| C5 | Docs: results appended here + `PROGRESS.md` Phase 5 entry (completed vs. pending split, blocker list) | Full gates: `npm test` 54/55 baseline, postgres 51/51, tsc, scoped lint, detector |

Stopping rule: any identity-gate failure, any need to touch production/recovered data, or any P0 discovery pauses implementation for owner direction. No deployment, push, merge, or Phase 6 work. Browser downloads and test artifacts stay outside the repo tree (or gitignored and cleaned).

## Approval needed

1. Playwright route: **A** (`@playwright/test` + downloaded Chromium, recommended), **B** (`channel: msedge`, no download), or **C/D** alternatives.
2. Optional `@axe-core/playwright` inclusion (yes/no).
3. Proceed with checkpoints C1–C5 as scoped.

---

## Verification Results (appended 2026-12-14, post-implementation)

**Env as built:** throwaway PG18 cluster (initdb/trust/UTF-8, port 55433) → identity gate (constructed localhost URL + `phase5` db name + empty-schema assert) → `prisma migrate deploy` → SQL seeding with real Better Auth hashes (ephemeral password, runtime JSON and admin storageState only in `%TEMP%\opencode`, both deleted at teardown — verified absent after runs) → `npm run build` (migrate log asserted to name the disposable target) → `next start` :3105. Playwright `@playwright/test` + `@axe-core/playwright` devDependencies; downloaded Chrome-for-Testing **fails to spawn on this host** (`spawn UNKNOWN`, proven for default and `channel:"chromium"`), so the approved fallback was invoked: `channel: "msedge"` (installed Edge) for both projects. One API sign-in in globalSetup seeds storageState (synthetic admin) because repeated UI logins trip Better Auth rate limiting (“Too many requests”, observed live); the real UI login remains covered by `auth-smoke.spec.ts` on a fresh context.

**Browser suite (final full run): 14 passed, 1 skipped** (mobile zoom-simulation test, by design), workers=1, desktop + mobile projects. Covers: real sign-in; Reviews approve + focus-advance, reversal discard-guard/reason preservation, search clear, out-of-range page clamp; Users live search + Clear, status page-reset, text pager, sort `aria-sort`, Manage open/close **focus return**, Create (incl. Username field validation), guarded delete with **heading fallback**, ban duration validation + ban; Subjects publish/unpublish toasts, reassign dialog (unchanged-disabled, named confirmation, server-confirmed toast); History human summary + Details expansion, optgroup filter, search, filtered empty state; axe wcag2/21/22aa scans (serious/critical = 0 on all four pages, both projects); page-level overflow checks; 24px target-size checks; 200%-zoom simulation (640px layout width); keyboard-only Manage reachability; Manage focus-return under `prefers-reduced-motion` **and** 4× CPU throttling — **the Phase 3 150 ms timer held in all probes, so no timing rewrite was made** (contingent rule). Authenticated screenshots captured for all four pages at desktop 1280×800 and mobile Pixel 7 (`tests/browser/screenshots/`, gitignored); desktop reviews/users and post-fix mobile users were visually inspected.

**Critique fix applied (C4):** mobile Users actions were clipped behind sideways table scroll (both assessments agree). Fix: sticky Actions column (`right-0`), avatar hidden below `sm`, role badge under the email below `md`. Verified by new spec assertions (Manage inside viewport on mobile) and re-capture. The 150 ms deletion-fallback race hypothesised before testing did **not** materialise (heading fallback passed at normal speed; deletion under throttle was not separately probed — recorded as a residual manual item).

**Automated gates:** `tsc` clean · scoped ESLint 0 errors (1 pre-existing warning) · `npm test` **54 pass / 1 fail of 55** (sole failure = pre-existing reset-password SBHS/SBSH string) · PostgreSQL concurrency **51/51** on a disposable cluster (two earlier attempts scored 49/51 with expired-transaction wall-clock errors caused by harness suspension of the backgrounded process — documented artifacts, superseded by the clean continuous rerun at 51/51) · Impeccable detector `[]` (regex-only caveat applies).

**Final critique: 27/40** (dual-agent; snapshot `.impeccable/critique/2026-12-14T14-32-19Z__src-app-protected-admin-page-tsx.md`; trend **20/40 → 27/40**, heuristics H1/H2/H4/H7/H8/H9/H10 each +1, H3/H5/H6 flat). P0 = 0. P1 dispositions: mobile-clipped Manage **fixed** (above); instant-decision/no-undo (critique F6) = accepted ADR 0001 policy (reversal-with-reason is the designed undo); unnamed previous teacher in audit (F14) = accepted Phase 4 D5 deferral (backend resolution follow-up, names never invented). Remaining P2/P3 findings (28) are recorded in the snapshot as follow-ups; none blocks the verified workflows. **Release blockers: none** under the criteria in §5 as dispositioned against prior approved decisions (D1/D3/D5). Manual remainders: real screen-reader pass (automated axe/keyboard/ARIA checks passed; SR announcement quality itself untested), physical-device touch check (emulated touch/viewport only), deletion-under-throttle probe. Screenshots and traces are local artifacts (gitignored), not committed evidence.
