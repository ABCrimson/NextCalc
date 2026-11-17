import { render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key}:${JSON.stringify(values)}` : key,
}));
vi.mock('@/i18n/navigation', () => ({
  Link: ({
    href,
    children,
    className,
  }: {
    href: string;
    children: ReactNode;
    className?: string;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));
vi.mock('motion/react', () => {
  const passthrough = ({ children, className }: { children?: ReactNode; className?: string }) => (
    <div className={className}>{children}</div>
  );
  return { m: { div: passthrough }, useReducedMotion: () => true };
});

import { TOPICS } from '@/lib/learn/topics';
import { LearnContent } from './learn-content';

const allTopics = TOPICS.map((t) => t.topic);

describe('LearnContent', () => {
  it('renders one card per topic and the topics stat matches the grid', () => {
    render(<LearnContent topics={allTopics} definitionCounts={{}} />);
    const grid = screen.getByRole('region', { name: 'exploreByTopic' });
    expect(within(grid).getAllByRole('heading', { level: 3 })).toHaveLength(TOPICS.length);
    expect(screen.getByText(String(TOPICS.length))).toBeInTheDocument();
    expect(within(grid).getByRole('link', { name: 'Logic' })).toHaveAttribute(
      'href',
      '/learn/logic',
    );
  });

  it('gives each card exactly one named link plus the bookmark button', () => {
    render(<LearnContent topics={allTopics} definitionCounts={{}} />);
    const grid = screen.getByRole('region', { name: 'exploreByTopic' });
    const links = within(grid).getAllByRole('link');
    expect(links).toHaveLength(TOPICS.length);
    for (const link of links) expect(link).toHaveAccessibleName();
    expect(within(grid).getAllByRole('button')).toHaveLength(TOPICS.length);
  });
});
