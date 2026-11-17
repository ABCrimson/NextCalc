import type { Messages } from 'next-intl';

type AlgorithmMessages = Messages['algorithms'];

/**
 * Difficulty level for algorithms
 * Used for filtering and visual indicators
 */
export type DifficultyLevel = 'beginner' | 'intermediate' | 'advanced' | 'expert';

/**
 * Algorithm category
 * Determines color scheme and icon
 */
export type AlgorithmCategory =
  | 'machine-learning'
  | 'cryptography'
  | 'quantum'
  | 'graph-theory'
  | 'signal-processing'
  | 'game-theory'
  | 'dynamical-systems'
  | 'numerical-analysis';

/** Maps algorithm categories to their `algorithms.category.*` message keys. */
export const categoryKeyMap: Record<AlgorithmCategory, keyof AlgorithmMessages['category']> = {
  'machine-learning': 'machineLearning',
  cryptography: 'cryptography',
  quantum: 'quantumComputing',
  'graph-theory': 'graphTheory',
  'signal-processing': 'signalProcessing',
  'game-theory': 'gameTheory',
  'dynamical-systems': 'dynamicalSystems',
  'numerical-analysis': 'numericalAnalysis',
};

/** Maps difficulty levels to their `algorithms.difficulty.*` message keys. */
export const difficultyKeyMap: Record<DifficultyLevel, keyof AlgorithmMessages['difficulty']> = {
  beginner: 'beginner',
  intermediate: 'intermediate',
  advanced: 'advanced',
  expert: 'expert',
};

/** Difficulty badge colours: a dark-on-tint pair in the light theme, light-on-tint in the dark theme. */
export const difficultyColors: Record<DifficultyLevel, string> = {
  beginner:
    'bg-green-100 text-green-900 border-green-700/40 dark:bg-green-500/20 dark:text-green-300 dark:border-green-500/30',
  intermediate:
    'bg-blue-100 text-blue-900 border-blue-700/40 dark:bg-blue-500/20 dark:text-blue-300 dark:border-blue-500/30',
  advanced:
    'bg-orange-100 text-orange-900 border-orange-700/40 dark:bg-orange-500/20 dark:text-orange-300 dark:border-orange-500/30',
  expert:
    'bg-red-100 text-red-900 border-red-700/40 dark:bg-red-500/20 dark:text-red-300 dark:border-red-500/30',
};
