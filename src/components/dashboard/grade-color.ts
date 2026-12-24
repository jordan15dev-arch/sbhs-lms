import type { GradeLevelValue } from "@/lib/lms/grade-level";

/**
 * Grade color coding for subjects (owner-specified 2026-12-16):
 * Grade 7 green, Grade 8 yellow, Grade 9 red, Grade 10 blue; anything
 * unknown falls back to green. Color is always paired with the grade
 * as text — never the sole carrier of meaning. Full class strings are
 * literal so Tailwind's scanner picks them up.
 */
export type GradeColor = {
  /** Pictogram-tile classes: grade fill + contrasting numeral/label. */
  tileClass: string;
  /**
   * Subject-card header band (critique F10): the grade's tint pair
   * (bg + text shade) instead of the saturated tile fill, so the band
   * no longer out-shouts the subject title and progress.
   */
  bandClass: string;
  /** Small swatch/dot fill. */
  swatchClass: string;
  /**
   * Progress-bar fill: the grade's text shade (not the raw tile hex) so
   * the fill keeps ≥3:1 against light and dark tracks — notably Grade 8
   * uses dark amber in light mode instead of invisible yellow.
   */
  progressClass: string;
  /** Inset focus ring paired to the tile text color (visible on the fill). */
  focusRingClass: string;
};

const GRADE_COLORS: Record<GradeLevelValue, GradeColor> = {
  GRADE_7: {
    tileClass: "bg-[#15803D] text-[white]",
    bandClass: "bg-[#DCFCE7] text-[#14532D] dark:bg-[#052E16] dark:text-[#DCFCE7]",
    swatchClass: "bg-[#15803D]",
    progressClass: "bg-[#15803D] dark:bg-[#4ADE80]",
    focusRingClass: "focus-visible:ring-[white]",
  },
  GRADE_8: {
    tileClass: "bg-[#FFCC00] text-[#0B0B0B]",
    bandClass: "bg-[#FEF3C7] text-[#451A03] dark:bg-[#422006] dark:text-[#FEF3C7]",
    swatchClass: "bg-[#FFCC00]",
    progressClass: "bg-[#B45309] dark:bg-[#FACC15]",
    focusRingClass: "focus-visible:ring-[#0B0B0B]",
  },
  GRADE_9: {
    tileClass: "bg-[#B91C1C] text-[white]",
    bandClass: "bg-[#FEE2E2] text-[#450A0A] dark:bg-[#450A0A] dark:text-[#FEE2E2]",
    swatchClass: "bg-[#B91C1C]",
    progressClass: "bg-[#B91C1C] dark:bg-[#F87171]",
    focusRingClass: "focus-visible:ring-[white]",
  },
  GRADE_10: {
    tileClass: "bg-[#1D4ED8] text-[white]",
    bandClass: "bg-[#DBEAFE] text-[#172554] dark:bg-[#172554] dark:text-[#DBEAFE]",
    swatchClass: "bg-[#1D4ED8]",
    progressClass: "bg-[#1D4ED8] dark:bg-[#60A5FA]",
    focusRingClass: "focus-visible:ring-[white]",
  },
};

export function gradeColor(gradeLevel: string): GradeColor {
  return GRADE_COLORS[gradeLevel as GradeLevelValue] ?? GRADE_COLORS.GRADE_7;
}

/**
 * Per-grade theme tokens (student overhaul, owner-directed 2026-12-23):
 * the student's grade colour becomes the surface accent, the way the
 * category-standard blue does in Canvas/Classroom. Each grade maps to a
 * full token set — fill pair (accent/accent-fg), text-on-card shade
 * (accent-text), tint pair, hero washes, and focus — in both modes.
 * Grade 8 yellow inverts: black on yellow fills, dark amber text.
 * Unknown/no grade falls back to the blue (Grade 10) palette.
 */
const GRADE_THEME_TOKENS_CLASS: Record<GradeLevelValue, string> = {
  GRADE_7:
    "[--ov-accent:#15803D] [--ov-accent-fg:#FFFFFF] [--ov-accent-text:#15803D] [--ov-tint:#DCFCE7] [--ov-tint-fg:#14532D] [--ov-hero-bg:#DCFCE7] [--ov-hero-fg:#14532D] [--ov-hero-muted:#166534] [--ov-focus:#15803D] dark:[--ov-accent-text:#4ADE80] dark:[--ov-tint:#052E16] dark:[--ov-tint-fg:#DCFCE7] dark:[--ov-hero-bg:#052E16] dark:[--ov-hero-fg:#DCFCE7] dark:[--ov-hero-muted:#86EFAC] dark:[--ov-focus:#4ADE80]",
  GRADE_8:
    "[--ov-accent:#FFCC00] [--ov-accent-fg:#141414] [--ov-accent-text:#B45309] [--ov-tint:#FEF3C7] [--ov-tint-fg:#451A03] [--ov-hero-bg:#FEF3C7] [--ov-hero-fg:#451A03] [--ov-hero-muted:#92400E] [--ov-focus:#B45309] dark:[--ov-accent-text:#FACC15] dark:[--ov-tint:#422006] dark:[--ov-tint-fg:#FEF3C7] dark:[--ov-hero-bg:#422006] dark:[--ov-hero-fg:#FEF3C7] dark:[--ov-hero-muted:#FCD34D] dark:[--ov-focus:#FACC15]",
  GRADE_9:
    "[--ov-accent:#B91C1C] [--ov-accent-fg:#FFFFFF] [--ov-accent-text:#B91C1C] [--ov-tint:#FEE2E2] [--ov-tint-fg:#450A0A] [--ov-hero-bg:#FEE2E2] [--ov-hero-fg:#450A0A] [--ov-hero-muted:#991B1B] [--ov-focus:#B91C1C] dark:[--ov-accent-text:#F87171] dark:[--ov-tint:#450A0A] dark:[--ov-tint-fg:#FEE2E2] dark:[--ov-hero-bg:#450A0A] dark:[--ov-hero-fg:#FEE2E2] dark:[--ov-hero-muted:#FCA5A5] dark:[--ov-focus:#F87171]",
  GRADE_10:
    "[--ov-accent:#1D4ED8] [--ov-accent-fg:#FFFFFF] [--ov-accent-text:#1D4ED8] [--ov-tint:#DBEAFE] [--ov-tint-fg:#172554] [--ov-hero-bg:#DBEAFE] [--ov-hero-fg:#172554] [--ov-hero-muted:#1E40AF] [--ov-focus:#1D4ED8] dark:[--ov-accent-text:#60A5FA] dark:[--ov-tint:#172554] dark:[--ov-tint-fg:#DBEAFE] dark:[--ov-hero-bg:#172554] dark:[--ov-hero-fg:#DBEAFE] dark:[--ov-hero-muted:#BFDBFE] dark:[--ov-focus:#60A5FA]",
};

export function gradeThemeTokensClass(gradeLevel?: string | null): string {
  return GRADE_THEME_TOKENS_CLASS[(gradeLevel ?? "") as GradeLevelValue] ?? GRADE_THEME_TOKENS_CLASS.GRADE_10;
}
