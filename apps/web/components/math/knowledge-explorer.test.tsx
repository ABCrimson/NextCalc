import { type Definition, getDefinition } from '@nextcalc/math-engine/knowledge';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KnowledgeExplorer } from './knowledge-explorer';

const make = (id: string, related: string[] = []) =>
  ({
    id,
    term: `Term ${id}`,
    formal: `Formal ${id}`,
    intuitive: `Intuitive ${id}`,
    topic: 'calculus',
    difficulty: 1,
    latex: 'x^{2}',
    examples: [],
    prerequisites: [],
    related,
    seeAlso: [],
  }) as unknown as Definition;

const defs = [make('limit', ['integral']), make('integral')];

afterEach(() => {
  window.location.hash = '';
});

// KaTeX renders async in happy-dom: the stub exposes the expression it was given.
vi.mock('@/components/ui/math-renderer', () => ({
  DisplayMath: ({ expression }: { expression: string }) => (
    <span data-testid="display-math">{expression}</span>
  ),
}));

describe('KnowledgeExplorer related-concept anchors', () => {
  it('gives every card the id its related links point at', () => {
    const { container } = render(<KnowledgeExplorer definitions={defs} />);
    expect(container.querySelector('#limit')).not.toBeNull();
    expect(container.querySelector('#integral')).not.toBeNull();
  });

  it('expands the card named by the hash and renders its LaTeX through DisplayMath', () => {
    window.location.hash = '#integral';
    render(<KnowledgeExplorer definitions={defs} />);
    expect(screen.getByText('Formal integral')).toBeInTheDocument();
    expect(screen.queryByText('Formal limit')).not.toBeInTheDocument();
    expect(screen.getByTestId('display-math').textContent).toBe('x^{2}');
  });

  it('ignores a malformed percent-encoded hash instead of throwing', () => {
    window.location.hash = '#100%';
    const { container } = render(<KnowledgeExplorer definitions={defs} />);
    expect(container.querySelector('#limit')).not.toBeNull();
    expect(container.querySelector('#integral')).not.toBeNull();
  });

  it('follows hashchange and clears filters that hide the target', async () => {
    const { container } = render(<KnowledgeExplorer definitions={defs} />);
    expect(screen.queryByText('Formal limit')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Search definitions'), {
      target: { value: 'Term integral' },
    });
    expect(container.querySelector('#limit')).toBeNull();
    await act(async () => {
      window.location.hash = '#limit';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect((screen.getByLabelText('Search definitions') as HTMLInputElement).value).toBe('');
    expect(container.querySelector('#limit')).not.toBeNull();
    expect(screen.getByText('Formal limit')).toBeInTheDocument();
    expect(container.querySelector('a[href="#integral"]')).not.toBeNull();
  });
});

describe('KnowledgeExplorer related, prerequisite and see-also labels', () => {
  it('labels a related id with the term of that definition and keeps the #id link', () => {
    const limit = getDefinition('limit');
    expect(limit?.term).toBeTruthy();
    window.location.hash = '#integral';
    const { container } = render(
      <KnowledgeExplorer
        definitions={[make('integral', ['limit', 'unknown-id']), make('limit')]}
      />,
    );
    const link = container.querySelector('a[href="#limit"]');
    expect(link?.textContent).toBe(limit?.term);
    // An id without a definition falls back to the id itself.
    expect(container.querySelector('a[href="#unknown-id"]')?.textContent).toBe('unknown-id');
  });

  it('labels prerequisite ids with definition terms', () => {
    window.location.hash = '#integral';
    const definition = { ...make('integral'), prerequisites: ['limit'] } as unknown as Definition;
    render(<KnowledgeExplorer definitions={[definition, make('limit')]} />);
    expect(screen.getByText(getDefinition('limit')?.term ?? 'missing')).toBeInTheDocument();
  });

  it('renders seeAlso strings as badges', () => {
    window.location.hash = '#integral';
    const definition = {
      ...make('integral'),
      seeAlso: ['area under a curve', 'antiderivative'],
    } as unknown as Definition;
    render(<KnowledgeExplorer definitions={[definition]} />);
    expect(screen.getByText('area under a curve')).toBeInTheDocument();
    expect(screen.getByText('antiderivative')).toBeInTheDocument();
  });
});
