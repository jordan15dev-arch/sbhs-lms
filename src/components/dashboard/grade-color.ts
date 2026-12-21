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
  /** Small swatch/dot fill. */
  swatchClass: string;
  /** Inset focus ring paired to the tile text color (visible on the fill). */
  focusRingClass: string;
};

const GRADE_COLORS: Record<GradeLevelValue, GradeColor> = {
  GRADE_7: {
    tileClass: "bg-[#15803D] text-[var(--sign-paper)]",
    swatchClass: "bg-[#15803D]",
    focusRingClass: "focus-visible:ring-[var(--sign-paper)]",
  },
  GRADE_8: {
    tileClass: "bg-[#FFCC00] text-[var(--sign-black)]",
    swatchClass: "bg-[#FFCC00]",
    focusRingClass: "focus-visible:ring-[var(--sign-black)]",
  },
  GRADE_9: {
    tileClass: "bg-[#B91C1C] text-[var(--sign-paper)]",
    swatchClass: "bg-[#B91C1C]",
    focusRingClass: "focus-visible:ring-[var(--sign-paper)]",
  },
  GRADE_10: {
    tileClass: "bg-[#1D4ED8] text-[var(--sign-paper)]",
    swatchClass: "bg-[#1D4ED8]",
    focusRingClass: "focus-visible:ring-[var(--sign-paper)]",
  },
};

export function gradeColor(gradeLevel: string): GradeColor {
  return GRADE_COLORS[gradeLevel as GradeLevelValue] ?? GRADE_COLORS.GRADE_7;
}
