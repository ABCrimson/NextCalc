import type { Definition } from '@nextcalc/math-engine/knowledge';
import { act, render } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { trackListeners } from '@/test/activity-kit';
import { KnowledgeExplorer } from './knowledge-explorer';

// KaTeX renders async in happy-dom: the stub exposes the expression it was given.
vi.mock('@/components/ui/math-renderer', () => ({
  DisplayMath: ({ expression }: { expression: string }) => (
    <span data-testid="display-math">{expression}</span>
  ),
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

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

describe('KnowledgeExplorer under Activity (E9 A2 row 34)', () => {
  it('releases what it started when hidden under Activity', () => {
    const listeners = trackListeners(window);
    const explorer = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <KnowledgeExplorer definitions={defs} />
      </Activity>
    );
    const { rerender } = render(explorer('visible'));
    expect(listeners.count('hashchange')).toBe(1);

    act(() => {
      rerender(explorer('hidden'));
    });

    expect(listeners.count('hashchange')).toBe(0);
  });
});
