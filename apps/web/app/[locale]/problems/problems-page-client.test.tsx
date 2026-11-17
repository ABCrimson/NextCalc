import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Problem } from '@/types/problems';
import ProblemsPageClient, { type ListedProblem } from './problems-page-client';

const { push } = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
}));
vi.mock('@/lib/actions/problems', () => ({ toggleFavorite: vi.fn() }));
// A stub browser: one button per problem that selects it
vi.mock('@/components/problems/problem-browser', () => ({
  ProblemBrowser: (props: { problems: Problem[]; onProblemSelect: (p: Problem) => void }) => (
    <div>
      {props.problems.map((p) => (
        <button key={p.id} type="button" onClick={() => props.onProblemSelect(p)}>
          {p.title}
        </button>
      ))}
    </div>
  ),
}));

const listed: ListedProblem = {
  id: 'cm1abcdefghijklmnopqrstu',
  slug: 'limits-of-sequences',
  title: 'Limits of Sequences',
  description: 'Find the limit.',
  difficulty: 'intermediate',
  topics: ['calculus'],
  createdAt: new Date(0),
  updatedAt: new Date(0),
};

describe('ProblemsPageClient', () => {
  it('opens a selected card by its slug, the segment the detail route resolves', async () => {
    const user = userEvent.setup();
    render(
      <ProblemsPageClient
        problems={[listed]}
        stats={{ problems: 1, topics: 1, difficulties: 1 }}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Limits of Sequences' }));

    expect(push).toHaveBeenCalledWith('/problems/limits-of-sequences');
  });

  it('labels the catalogue counts through ICU plural messages', () => {
    render(
      <ProblemsPageClient problems={[]} stats={{ problems: 250, topics: 1, difficulties: 4 }} />,
    );

    const list = screen.getByRole('list', { name: 'stats.label' });
    expect(list).toHaveTextContent('stats.problems:{"count":250}');
    expect(list).toHaveTextContent('stats.topics:{"count":1}');
    expect(list).toHaveTextContent('stats.difficulties:{"count":4}');
  });
});
