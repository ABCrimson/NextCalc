import { Crown, Flame, Gem, Sparkles, Zap } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { type DifficultyName, difficultyName, toDifficultyRank } from '@/lib/difficulty';
import { cn } from '@/lib/utils';

/**
 * Difficulty levels shown on the four-segment `DifficultyScale`, easiest to hardest.
 * `DifficultyBadge` also renders `expert` (see `DifficultyName` in `@/lib/difficulty`).
 */
export type DifficultyLevel = Exclude<DifficultyName, 'expert'>;

/**
 * DifficultyBadge Component
 *
 * Visual indicator for problem difficulty levels.
 *
 * @example
 * ```tsx
 * <DifficultyBadge level="beginner" />
 * <DifficultyBadge level="master" showIcon />
 * ```
 *
 * Features:
 * - Color-coded difficulty levels
 * - Optional icon display
 * - Accessible with proper ARIA labels
 * - Customizable sizing
 *
 * Accessibility:
 * - Semantic badge with clear difficulty indication
 * - Icons include aria-hidden for cleaner screen reader output
 */

export interface DifficultyBadgeProps {
  /** Difficulty name, or a numeric rank (1..5) resolved through `@/lib/difficulty`. */
  level: DifficultyName | number;

  /** Show icon alongside text */
  showIcon?: boolean;

  /** Size variant */
  size?: 'sm' | 'md' | 'lg';

  /** Additional CSS classes */
  className?: string;
}

const difficultyConfig = {
  beginner: {
    icon: Sparkles,
    /** Solid fill of the active segment in DifficultyScale. */
    barClass: 'bg-[oklch(0.62_0.15_145)] dark:bg-[oklch(0.75_0.15_145)]',
    className:
      'bg-[oklch(0.92_0.08_145)] text-[oklch(0.35_0.10_145)] dark:bg-[oklch(0.30_0.06_145/0.30)] dark:text-[oklch(0.75_0.15_145)] border-[oklch(0.80_0.10_145)] dark:border-[oklch(0.40_0.08_145)]',
  },
  intermediate: {
    icon: Zap,
    /** Solid fill of the active segment in DifficultyScale. */
    barClass: 'bg-[oklch(0.62_0.12_250)] dark:bg-[oklch(0.75_0.12_250)]',
    className:
      'bg-[oklch(0.92_0.06_250)] text-[oklch(0.35_0.10_250)] dark:bg-[oklch(0.30_0.06_250/0.30)] dark:text-[oklch(0.75_0.12_250)] border-[oklch(0.78_0.08_250)] dark:border-[oklch(0.40_0.08_250)]',
  },
  advanced: {
    icon: Flame,
    /** Solid fill of the active segment in DifficultyScale. */
    barClass: 'bg-[oklch(0.62_0.15_60)] dark:bg-[oklch(0.75_0.15_60)]',
    className:
      'bg-[oklch(0.92_0.08_60)] text-[oklch(0.40_0.12_60)] dark:bg-[oklch(0.30_0.06_60/0.30)] dark:text-[oklch(0.75_0.15_60)] border-[oklch(0.80_0.10_60)] dark:border-[oklch(0.40_0.08_60)]',
  },
  expert: {
    icon: Gem,
    /** Solid fill of the active segment in DifficultyScale. */
    barClass: 'bg-[oklch(0.62_0.16_25)] dark:bg-[oklch(0.75_0.16_25)]',
    className:
      'bg-[oklch(0.92_0.07_25)] text-[oklch(0.38_0.13_25)] dark:bg-[oklch(0.30_0.06_25/0.30)] dark:text-[oklch(0.75_0.16_25)] border-[oklch(0.80_0.10_25)] dark:border-[oklch(0.40_0.08_25)]',
  },
  master: {
    icon: Crown,
    /** Solid fill of the active segment in DifficultyScale. */
    barClass: 'bg-[oklch(0.62_0.15_300)] dark:bg-[oklch(0.75_0.15_300)]',
    className:
      'bg-[oklch(0.92_0.08_300)] text-[oklch(0.35_0.12_300)] dark:bg-[oklch(0.30_0.06_300/0.30)] dark:text-[oklch(0.75_0.15_300)] border-[oklch(0.78_0.10_300)] dark:border-[oklch(0.40_0.08_300)]',
  },
} as const;

const sizeClasses = {
  sm: 'text-xs px-2 py-0.5',
  md: 'text-sm px-2.5 py-1',
  lg: 'text-base px-3 py-1.5',
} as const;

export function DifficultyBadge({
  level,
  showIcon = false,
  size = 'md',
  className,
}: DifficultyBadgeProps) {
  const t = useTranslations('difficulty');
  const tName = useTranslations('problems.difficulty');
  const name = typeof level === 'number' ? difficultyName(toDifficultyRank(level)) : level;
  const config = difficultyConfig[name];
  const Icon = config.icon;
  const label = tName(name);

  return (
    <Badge
      variant="outline"
      className={cn(
        'font-semibold border',
        config.className,
        sizeClasses[size],
        showIcon && 'gap-1.5',
        className,
      )}
      aria-label={t('badgeLabel', { level: label })}
    >
      {showIcon && <Icon className="size-3.5" aria-hidden="true" />}
      <span>{label}</span>
    </Badge>
  );
}

/**
 * DifficultyScale Component
 *
 * Visual scale showing all difficulty levels with current highlighted.
 *
 * @example
 * ```tsx
 * <DifficultyScale currentLevel="advanced" />
 * ```
 */
export function DifficultyScale({
  currentLevel,
  className,
}: {
  currentLevel: DifficultyLevel;
  className?: string;
}) {
  const t = useTranslations('difficulty');
  const levels: DifficultyLevel[] = ['beginner', 'intermediate', 'advanced', 'master'];

  return (
    <fieldset
      className={cn('flex items-center gap-2 border-0 p-0 m-0', className)}
      aria-label={t('scaleLabel')}
    >
      {levels.map((level) => {
        const isCurrent = level === currentLevel;
        const config = difficultyConfig[level];
        const label = t(level);

        return (
          <div
            key={level}
            role="img"
            className={cn(
              'h-2 flex-1 rounded-full transition-all',
              isCurrent ? config.barClass : 'bg-muted opacity-30',
            )}
            aria-label={isCurrent ? t('currentLabel', { level: label }) : label}
            aria-current={isCurrent ? 'true' : undefined}
          />
        );
      })}
    </fieldset>
  );
}

/**
 * Helper function to get numeric difficulty value (for sorting/filtering)
 */
export function getDifficultyValue(level: DifficultyLevel): number {
  const values: Record<DifficultyLevel, number> = {
    beginner: 1,
    intermediate: 2,
    advanced: 3,
    master: 4,
  };
  return values[level];
}

/**
 * Helper function to compare difficulties
 */
export function compareDifficulty(a: DifficultyLevel, b: DifficultyLevel): number {
  return getDifficultyValue(a) - getDifficultyValue(b);
}
