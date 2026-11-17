/**
 * Single difficulty vocabulary for the web app.
 *
 * Problem data carries a numeric rank (1 easiest .. 5 hardest). Every UI that
 * shows a difficulty maps the rank through this module so names, order and badge
 * variants cannot diverge between components.
 */

/** Difficulty rank, 1 (easiest) to 5 (hardest). */
export type DifficultyRank = 1 | 2 | 3 | 4 | 5;

/** Difficulty name; also the `problems.difficulty.*` message key. */
export type DifficultyName = 'beginner' | 'intermediate' | 'advanced' | 'expert' | 'master';

/** Badge variants (`components/ui/badge.tsx`) that carry a difficulty colour. */
export type DifficultyBadgeVariant = DifficultyName;

const NAMES = ['beginner', 'intermediate', 'advanced', 'expert', 'master'] as const;

/**
 * Rounds a number to the nearest rank and clamps it into 1..5.
 * NaN resolves to the lowest rank.
 */
export function toDifficultyRank(n: number): DifficultyRank {
  if (Number.isNaN(n)) return 1;
  const rounded = Math.min(5, Math.max(1, Math.round(n)));
  return rounded as DifficultyRank;
}

/** Maps a rank to its difficulty name. */
export function difficultyName(rank: DifficultyRank): DifficultyName {
  return NAMES[rank - 1] ?? 'beginner';
}

/** Maps a rank to the matching `Badge` variant. */
export function difficultyBadgeVariant(rank: DifficultyRank): DifficultyBadgeVariant {
  return difficultyName(rank);
}
