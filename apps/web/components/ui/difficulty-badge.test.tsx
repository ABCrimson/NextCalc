import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DifficultyBadge, type DifficultyLevel, DifficultyScale } from './difficulty-badge';

const LEVELS: readonly DifficultyLevel[] = ['beginner', 'intermediate', 'advanced', 'master'];

/** The scale segments, in document order. */
function segments(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('[role="img"]'));
}

describe('DifficultyScale', () => {
  it('colours only the current segment, each level with its own background class', () => {
    const currentClasses = LEVELS.map((level) => {
      const { container, unmount } = render(<DifficultyScale currentLevel={level} />);
      const bars = segments(container);
      const current = bars[LEVELS.indexOf(level)];
      expect(current?.getAttribute('aria-current')).toBe('true');
      expect(current?.className).not.toContain('bg-muted');
      for (const [i, bar] of bars.entries()) {
        if (i !== LEVELS.indexOf(level)) expect(bar.className).toContain('bg-muted');
      }
      const bg = current?.className.split(/\s+/).find((c) => c.startsWith('bg-'));
      expect(current?.className).toMatch(/(^|\s)dark:bg-\[oklch\(/);
      expect(current?.className).not.toContain('0.92_');
      unmount();
      return bg;
    });
    expect(currentClasses.every((c) => c?.startsWith('bg-[oklch('))).toBe(true);
    expect(new Set(currentClasses).size).toBe(LEVELS.length);
  });

  it('exposes the current level to assistive technology', () => {
    render(<DifficultyScale currentLevel="advanced" />);
    expect(screen.getAllByRole('img')).toHaveLength(LEVELS.length);
    expect(document.querySelectorAll('[aria-current="true"]')).toHaveLength(1);
  });
});

describe('DifficultyBadge', () => {
  it('resolves a numeric rank through lib/difficulty to the expert label key', () => {
    render(<DifficultyBadge level={4} />);
    expect(screen.getByText('expert')).toBeInTheDocument();
  });

  it('rounds and clamps numeric ranks', () => {
    const { unmount } = render(<DifficultyBadge level={9} />);
    expect(screen.getByText('master')).toBeInTheDocument();
    unmount();
    render(<DifficultyBadge level={0} />);
    expect(screen.getByText('beginner')).toBeInTheDocument();
  });

  it.each(['beginner', 'intermediate', 'advanced', 'expert', 'master'] as const)(
    'renders the %s name unchanged',
    (level) => {
      render(<DifficultyBadge level={level} showIcon />);
      expect(screen.getByText(level)).toBeInTheDocument();
    },
  );
});
