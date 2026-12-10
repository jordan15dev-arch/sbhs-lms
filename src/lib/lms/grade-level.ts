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

export function gradeLevelLabel(gradeLevel: GradeLevelValue): string {
  return GRADE_LEVEL_LABELS[gradeLevel];
}
