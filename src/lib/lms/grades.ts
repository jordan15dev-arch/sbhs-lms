export type Category = "activities" | "quizzes" | "assignments" | "exam";

export type Weights = Record<Category, number>;

export type GradeAssessmentType = "ACTIVITY" | "QUIZ" | "ASSIGNMENT" | "EXAM";

export type AssessmentLike = {
  type: GradeAssessmentType;
  maxScore: number;
  /** null = no graded submission */
  score: number | null;
};

export type CategoryResult = {
  earned: number;
  possible: number;
  percent: number | null;
  weight: number;
  gradedCount: number;
  totalCount: number;
};

export type GradeResult = {
  grade: number | null;
  categories: Record<Category, CategoryResult>;
};

const TYPE_TO_CATEGORY: Record<GradeAssessmentType, Category> = {
  ACTIVITY: "activities",
  QUIZ: "quizzes",
  ASSIGNMENT: "assignments",
  EXAM: "exam"
};

const CATEGORY_ORDER: Category[] = [
  "activities",
  "quizzes",
  "assignments",
  "exam"
];

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function weightsTotal(weights: Weights): number {
  return CATEGORY_ORDER.reduce((sum, category) => sum + weights[category], 0);
}

export function validateWeights(weights: Weights): string | null {
  for (const category of CATEGORY_ORDER) {
    const value = weights[category];
    if (!Number.isInteger(value) || value < 0) {
      return "Weights must be non-negative whole numbers.";
    }
  }

  if (weightsTotal(weights) !== 100) {
    return "Weights must total 100.";
  }

  return null;
}

function emptyCategory(weight: number): CategoryResult {
  return {
    earned: 0,
    possible: 0,
    percent: null,
    weight,
    gradedCount: 0,
    totalCount: 0
  };
}

/**
 * Group items by type category.
 *
 * Provisional only counts graded items in both the numerator and denominator.
 * Final counts every assessment: an ungraded item contributes 0 earned but its
 * maxScore still counts in `possible`.
 */
function computeCategories(
  items: AssessmentLike[],
  weights: Weights,
  includeUngraded: boolean
): Record<Category, CategoryResult> {
  const categories = {} as Record<Category, CategoryResult>;

  for (const category of CATEGORY_ORDER) {
    categories[category] = emptyCategory(weights[category]);
  }

  for (const item of items) {
    const result = categories[TYPE_TO_CATEGORY[item.type]];
    result.totalCount += 1;

    if (includeUngraded) {
      result.possible += item.maxScore;
      result.earned += item.score ?? 0;
      if (item.score !== null) {
        result.gradedCount += 1;
      }
    } else if (item.score !== null) {
      result.earned += item.score;
      result.possible += item.maxScore;
      result.gradedCount += 1;
    }
  }

  for (const category of CATEGORY_ORDER) {
    const result = categories[category];
    result.percent =
      result.possible > 0
        ? round2((result.earned / result.possible) * 100)
        : null;
  }

  return categories;
}

/** Only graded items count; categories with no graded items are renormalized. */
export function computeProvisional(
  items: AssessmentLike[],
  weights: Weights
): GradeResult {
  const categories = computeCategories(items, weights, false);

  let weighted = 0;
  let activeWeight = 0;

  for (const category of CATEGORY_ORDER) {
    const result = categories[category];
    if (result.gradedCount > 0 && result.percent !== null) {
      weighted += result.percent * result.weight;
      activeWeight += result.weight;
    }
  }

  return {
    grade: activeWeight > 0 ? round2(weighted / activeWeight) : null,
    categories
  };
}

/**
 * Final: every assessment counts, null score = 0.
 * Callers must ensure every nonzero-weight category has at least one
 * assessment; if one does not, it contributes 0 instead of NaN.
 */
export function computeFinal(
  items: AssessmentLike[],
  weights: Weights
): GradeResult {
  const categories = computeCategories(items, weights, true);

  let weighted = 0;

  for (const category of CATEGORY_ORDER) {
    const result = categories[category];
    weighted += (result.percent ?? 0) * result.weight;
  }

  return {
    grade: round2(weighted / 100),
    categories
  };
}

export function formatGrade(value: number | null): string {
  return value === null ? "—" : value.toFixed(1);
}
