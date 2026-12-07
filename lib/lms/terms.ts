export const TERM_ORDER = ["PRELIM", "MIDTERM", "FINALS"] as const;

export type TermValue = (typeof TERM_ORDER)[number];

const TERM_LABELS: Record<TermValue, string> = {
  PRELIM: "Preliminary",
  MIDTERM: "Midterm",
  FINALS: "Finals"
};

export function isTermValue(value: string): value is TermValue {
  return (TERM_ORDER as readonly string[]).includes(value);
}

export function termLabel(term: TermValue): string {
  return TERM_LABELS[term];
}

/**
 * The current term is the first non-finalized term in PRELIM → MIDTERM →
 * FINALS order. Missing rows count as non-finalized, so an empty list returns
 * PRELIM and a subject with only FINALS finalized returns PRELIM.
 */
export function currentTerm(
  terms: { term: TermValue; finalizedAt: Date | null }[]
): TermValue {
  const byTerm = new Map(terms.map((row) => [row.term, row]));

  for (const term of TERM_ORDER) {
    const row = byTerm.get(term);
    if (!row || row.finalizedAt === null) {
      return term;
    }
  }

  return "FINALS";
}
