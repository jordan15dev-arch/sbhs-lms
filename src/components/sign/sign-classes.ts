/**
 * Shared Yellow Signs classes (student shell + teacher sign surfaces).
 *
 * The `--sign-*` tokens are applied as arbitrary properties on a shell
 * root rather than in globals.css: Turbopack's CSS pipeline drops
 * variable-only rules (verified 2026-12-16, see globals.css). Every
 * portal-rendered surface inside a sign shell (dropdowns, the mobile
 * sidebar sheet) must re-declare `signTokensClass` on itself.
 *
 * `signSidebarClass` additionally remaps the shadcn Sidebar primitive's
 * `--sidebar-*` tokens onto the sign tokens, so the shared
 * DashboardShell sidebar renders sign-styled (black panel, yellow
 * current destination) without forking the primitive.
 */

import { gradeThemeTokensClass } from "@/components/dashboard/grade-color";

export const signTokensClass =
  "[--sign-yellow:#FFCC00] [--sign-black:#0B0B0B] [--sign-paper:#FFFFFF] [--sign-fg:#141414] [--sign-ground:#EDEDE8] [--sign-card:#FFFFFF] [--sign-muted:#5F5F58] [--sign-focus:#0B0B0B] [--sign-panel:#0B0B0B] [--sign-line:#0B0B0B] dark:[--sign-fg:#F5F2E8] dark:[--sign-ground:#121212] dark:[--sign-card:#1E1E1E] dark:[--sign-muted:#A8A29E] dark:[--sign-focus:#FFCC00] dark:[--sign-panel:#2B2B27] dark:[--sign-line:#7A7668]";

export const signSidebarClass = `${signTokensClass} [--sidebar:var(--sign-panel)] [--sidebar-foreground:var(--sign-paper)] [--sidebar-primary:var(--sign-yellow)] [--sidebar-primary-foreground:var(--sign-black)] [--sidebar-accent:var(--sign-yellow)] [--sidebar-accent-foreground:var(--sign-black)] [--sidebar-border:color-mix(in_oklch,var(--sign-paper)_20%,transparent)] [--sidebar-ring:var(--sign-yellow)]`;

/**
 * Student-overhaul base tokens (`--ov-*`), scoped to the student shell
 * root and the `/student` dashboard subtree (impeccable overhaul,
 * 2026-12-23). Accent tokens are deliberately NOT here: they come from
 * `gradeThemeTokensClass` in `grade-color.ts`, so the student's grade
 * colour themes the whole surface. Legacy `--sign-*` tokens stay on the
 * shell root untouched for the other student surfaces and Teacher.
 */
export const studentOverhaulBaseTokensClass =
  "[--ov-ground:#F7F7F5] [--ov-card:#FFFFFF] [--ov-fg:#111827] [--ov-muted:#576375] [--ov-line:#E5E7EB] [--ov-amber-bg:#FEF3C7] [--ov-amber-fg:#92400E] dark:[--ov-ground:#0F0F10] dark:[--ov-card:#1C1C1E] dark:[--ov-fg:#F5F5F4] dark:[--ov-muted:#A8A29E] dark:[--ov-line:#2A2A2E] dark:[--ov-amber-bg:#451A03] dark:[--ov-amber-fg:#FCD34D]";

/** Sign panel section: 2px line frame on the sign card ground. */
export const signPanelClass =
  "flex flex-col gap-4 border-2 border-[var(--sign-line)] bg-[var(--sign-card)] p-4 sm:p-5";

/** Display-font section title (Fira Sans via --font-display). */
export const signSectionTitleClass =
  "text-xl font-extrabold [font-family:var(--font-display)]";

export const signSectionDescClass = "text-sm text-[var(--sign-muted)]";

/** 44px text link with a strong offset focus ring, used inside panels. */
export const signLinkClass =
  "inline-flex min-h-11 items-center font-bold text-[var(--sign-fg)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sign-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sign-card)]";

/** Solid sign chip (filled state facts: finalized, enrolled). */
export const signChipSolidClass =
  "inline-flex min-h-7 items-center bg-[var(--sign-panel)] px-2.5 text-xs font-extrabold uppercase tracking-wide text-[var(--sign-paper)]";

/** Outlined sign chip (provisional, term, pending, draft facts). */
export const signChipOutlineClass =
  "inline-flex min-h-7 items-center border-2 border-[var(--sign-line)] px-2.5 text-xs font-extrabold uppercase tracking-wide text-[var(--sign-fg)]";

/** Sign-styled primary button override for shared ui Button instances. */
export const signPrimaryButtonClass =
  "min-h-11 bg-[var(--sign-panel)] px-4 text-sm font-bold text-[var(--sign-paper)] hover:bg-[var(--sign-panel)]/85";

/** Sign-styled field override for shared ui Input/Textarea instances. */
export const signInputClass =
  "h-11 border-2 border-[var(--sign-line)] bg-[var(--sign-card)] px-3 text-sm text-[var(--sign-fg)] focus-visible:border-[var(--sign-focus)] focus-visible:ring-2 focus-visible:ring-[var(--sign-focus)]";

/** Sign-styled textarea/native-field override (shared Textarea instances). */
export const signTextareaClass =
  "min-h-20 border-2 border-[var(--sign-line)] bg-[var(--sign-card)] px-3 py-2 text-sm text-[var(--sign-fg)] focus-visible:border-[var(--sign-focus)] focus-visible:ring-2 focus-visible:ring-[var(--sign-focus)]";

/**
 * Canon student-world classes (2026-12-23 overhaul): the standard LMS
 * vocabulary in the student's grade-themed `--ov-*` tokens. Consumed by
 * every student learning surface; the sign classes above remain for
 * legacy student bodies (Settings) and Teacher sign surfaces. The
 * Teacher workspace migrates to this canon vocabulary in phases
 * (owner-approved 2026-12-24; see the teacher surface brief).
 */

/**
 * Canon sidebar class for the DashboardShell `canon` variant (Teacher
 * parity, 2026-12-24): remaps the Sidebar primitive's `--sidebar-*`
 * tokens onto the neutral canon theme (Grade 10 blue default — a
 * teacher has no single theme grade; subject contexts re-declare
 * their own grade theme in later phases). Self-contained for portal
 * surfaces (mobile sheet) like `signSidebarClass`. The legacy
 * `--sign-*` declarations that bridged the migration were removed
 * once the Teacher sign-token grep reached zero (2026-12-24).
 */
export const canonSidebarClass = `${studentOverhaulBaseTokensClass} ${gradeThemeTokensClass(null)} [--sidebar:var(--ov-card)] [--sidebar-foreground:var(--ov-fg)] [--sidebar-primary:var(--ov-accent)] [--sidebar-primary-foreground:var(--ov-accent-fg)] [--sidebar-accent:var(--ov-tint)] [--sidebar-accent-foreground:var(--ov-tint-fg)] [--sidebar-border:var(--ov-line)] [--sidebar-ring:var(--ov-focus)]`;

/** Canon panel section: 14px card on the `--ov-line` border. */
export const canonPanelClass =
  "flex flex-col gap-4 rounded-xl border border-[var(--ov-line)] bg-[var(--ov-card)] p-4 sm:p-5";

/** Canon section title (Inter, tight tracking — no display face). */
export const canonSectionTitleClass = "text-xl font-extrabold tracking-tight";

export const canonSectionDescClass = "text-sm text-[var(--ov-muted)]";

/** 44px grade-accent text link with a strong offset focus ring. */
export const canonLinkClass =
  "inline-flex min-h-11 items-center font-bold text-[var(--ov-accent-text)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ov-card)]";

/** Solid canon chip (filled state facts: finalized, enrolled). */
export const canonChipSolidClass =
  "inline-flex min-h-7 items-center rounded-full bg-[var(--ov-accent)] px-2.5 text-xs font-extrabold text-[var(--ov-accent-fg)]";

/** Outlined canon chip (provisional, term, type, pending facts). */
export const canonChipOutlineClass =
  "inline-flex min-h-7 items-center rounded-full border border-[var(--ov-line)] px-2.5 text-xs font-bold text-[var(--ov-fg)]";

/** Canon primary button override for shared ui Button instances. */
export const canonPrimaryButtonClass =
  "min-h-11 rounded-[10px] bg-[var(--ov-accent)] px-5 text-sm font-bold text-[var(--ov-accent-fg)] hover:bg-[var(--ov-accent)]/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ov-card)]";

/** Canon outline button override for shared ui Button instances. */
export const canonOutlineButtonClass =
  "min-h-11 rounded-[10px] border border-[var(--ov-line)] bg-[var(--ov-card)] px-5 text-sm font-bold text-[var(--ov-fg)] hover:text-[var(--ov-accent-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ov-card)]";

/** Canon field override for shared ui Input instances. */
export const canonInputClass =
  "h-11 rounded-[10px] border border-[var(--ov-line)] bg-[var(--ov-card)] px-3 text-sm text-[var(--ov-fg)] focus-visible:border-[var(--ov-focus)] focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)]";

/** Canon textarea/native-field override (shared Textarea instances). */
export const canonTextareaClass =
  "min-h-20 rounded-[10px] border border-[var(--ov-line)] bg-[var(--ov-card)] px-3 py-2 text-sm text-[var(--ov-fg)] focus-visible:border-[var(--ov-focus)] focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)]";
