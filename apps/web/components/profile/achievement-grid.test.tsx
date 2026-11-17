import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AchievementGrid } from './achievement-grid';

const base = {
  id: 'a1',
  name: 'First Steps',
  description: 'Solve a problem',
  type: 'beginner',
  points: 10,
  earnedAt: '2026-01-02T00:00:00.000Z',
};

describe('AchievementGrid badge slot', () => {
  it('renders the Trophy svg when both icon and badgeUrl are null', () => {
    const { container } = render(
      <AchievementGrid achievements={[{ ...base, icon: null, badgeUrl: null }]} />,
    );
    const slot = container.querySelector('[aria-hidden="true"].rounded-full');
    expect(slot?.querySelector('svg')).not.toBeNull();
    expect(slot?.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(slot?.querySelector('img')).toBeNull();
  });

  it('still renders an emoji icon', () => {
    const { container } = render(
      <AchievementGrid achievements={[{ ...base, icon: '🔥', badgeUrl: null }]} />,
    );
    const slot = container.querySelector('[aria-hidden="true"].rounded-full');
    expect(slot?.textContent).toBe('🔥');
    expect(slot?.querySelector('svg')).toBeNull();
  });

  it('still renders the badge image when badgeUrl is set', () => {
    const { container } = render(
      <AchievementGrid
        achievements={[{ ...base, icon: null, badgeUrl: 'https://example.com/b.png' }]}
      />,
    );
    const img = container.querySelector('img');
    expect(img?.getAttribute('src')).toBe('https://example.com/b.png');
    expect(container.querySelector('svg')).toBeNull();
  });
});
