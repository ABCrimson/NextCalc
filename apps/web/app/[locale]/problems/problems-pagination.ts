/** Problems per page: the largest page ProblemManager.getProblems serves. */
export const PROBLEMS_PAGE_SIZE = 100;

/** The 1-based page a `?page=` value names; anything else is page 1. */
export function parsePage(raw: string | string[] | undefined): number {
  const value = Number(Array.isArray(raw) ? raw[0] : raw);
  return Number.isSafeInteger(value) && value >= 1 ? value : 1;
}
