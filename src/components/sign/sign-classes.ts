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

export const signTokensClass =
  "[--sign-yellow:#FFCC00] [--sign-black:#0B0B0B] [--sign-paper:#FFFFFF] [--sign-fg:#141414] [--sign-ground:#EDEDE8] [--sign-card:#FFFFFF] [--sign-muted:#5F5F58] [--sign-focus:#0B0B0B] [--sign-panel:#0B0B0B] [--sign-line:#0B0B0B] dark:[--sign-fg:#F5F2E8] dark:[--sign-ground:#121212] dark:[--sign-card:#1E1E1E] dark:[--sign-muted:#A8A29E] dark:[--sign-focus:#FFCC00] dark:[--sign-panel:#2B2B27] dark:[--sign-line:#7A7668]";

export const signSidebarClass = `${signTokensClass} [--sidebar:var(--sign-panel)] [--sidebar-foreground:var(--sign-paper)] [--sidebar-primary:var(--sign-yellow)] [--sidebar-primary-foreground:var(--sign-black)] [--sidebar-accent:var(--sign-yellow)] [--sidebar-accent-foreground:var(--sign-black)] [--sidebar-border:color-mix(in_oklch,var(--sign-paper)_20%,transparent)] [--sidebar-ring:var(--sign-yellow)]`;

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
