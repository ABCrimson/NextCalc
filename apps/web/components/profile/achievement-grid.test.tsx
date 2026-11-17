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

describe('AchievementGrid type badge', () => {
  const render1 = (type: string) =>
    render(<AchievementGrid achievements={[{ ...base, type, icon: null, badgeUrl: null }]} />)
      .container;

  it('renders a beginner achievement through DifficultyBadge', () => {
    const badge = render1('beginner').querySelector('[data-slot="badge"]');
    expect(badge?.getAttribute('aria-label')).toBe('badgeLabel:{"level":"beginner"}');
    expect(badge?.className).not.toContain('bg-secondary');
  });

  it('maps the research type to the master difficulty', () => {
    const badge = render1('Research').querySelector('[data-slot="badge"]');
    expect(badge?.getAttribute('aria-label')).toBe('badgeLabel:{"level":"master"}');
  });

  it('renders an unknown type as the secondary Badge with the raw type text', () => {
    const badge = render1('streak').querySelector('[data-slot="badge"]');
    expect(badge?.tagName).toBe('SPAN');
    expect(badge?.className).toContain('bg-secondary');
    expect(badge?.textContent).toBe('streak');
    expect(badge?.hasAttribute('aria-label')).toBe(false);
  });
});
