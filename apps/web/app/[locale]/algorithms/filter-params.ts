import type {
  AlgorithmCategory,
  DifficultyLevel,
} from '@/components/algorithms/algorithm-taxonomy';

/** Every category the landing page can filter by. */
export const ALGORITHM_CATEGORIES = [
  'machine-learning',
  'cryptography',
  'quantum',
  'graph-theory',
  'signal-processing',
  'game-theory',
  'dynamical-systems',
  'numerical-analysis',
] as const satisfies readonly AlgorithmCategory[];

/** Every difficulty level the landing page can filter by. */
export const DIFFICULTY_LEVELS = [
  'beginner',
  'intermediate',
  'advanced',
  'expert',
] as const satisfies readonly DifficultyLevel[];

function readValues<T extends string>(
  params: URLSearchParams,
  name: string,
  allowed: readonly T[],
): T[] {
  const result: T[] = [];
  for (const raw of params.getAll(name)) {
    for (const part of raw.split(',')) {
      const value = allowed.find((candidate) => candidate === part.trim());
      if (value && !result.includes(value)) result.push(value);
    }
  }
  return result;
}

/**
 * Read the category and difficulty filters from the URL. Repeated
 * (`?category=a&category=b`) and comma-separated (`?category=a,b`) values are
 * accepted; unknown values are ignored.
 */
export function parseFilterParams(params: URLSearchParams): {
  categories: AlgorithmCategory[];
  difficulties: DifficultyLevel[];
} {
  return {
    categories: readValues(params, 'category', ALGORITHM_CATEGORIES),
    difficulties: readValues(params, 'difficulty', DIFFICULTY_LEVELS),
  };
}

/**
 * Write the filters back onto a copy of `params`, leaving every other
 * parameter untouched. An empty selection removes the parameter.
 */
export function withFilterParams(
  params: URLSearchParams,
  categories: readonly AlgorithmCategory[],
  difficulties: readonly DifficultyLevel[],
): URLSearchParams {
  const next = new URLSearchParams(params);
  next.delete('category');
  next.delete('difficulty');
  for (const category of categories) next.append('category', category);
  for (const difficulty of difficulties) next.append('difficulty', difficulty);
  return next;
}
