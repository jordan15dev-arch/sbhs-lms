// Legacy seeded grade codes. Supported grade levels are now database rows
// (GradeLevel table, SEC-18); these constants remain for legacy audit
// payloads and the current catalogue filter until the UI phase reads the
// table. Display helpers accept any code string.
export const GRADE_LEVELS = ["GRADE_7", "GRADE_8", "GRADE_9", "GRADE_10"] as const;

export type GradeLevelValue = (typeof GRADE_LEVELS)[number];

const GRADE_LEVEL_LABELS: Record<GradeLevelValue, string> = {
  GRADE_7: "Grade 7",
  GRADE_8: "Grade 8",
  GRADE_9: "Grade 9",
  GRADE_10: "Grade 10"
};

export function isGradeLevelValue(value: string): value is GradeLevelValue {
  return (GRADE_LEVELS as readonly string[]).includes(value);
}

/** Display label for a grade code; unknown codes degrade gracefully. */
export function gradeLevelLabel(gradeLevel: string): string {
  const known = GRADE_LEVEL_LABELS[gradeLevel as GradeLevelValue];
  if (known) return known;
  const suffix = gradeLevel.replace(/^GRADE_/, "");
  return suffix === gradeLevel ? gradeLevel : `Grade ${suffix}`;
}
