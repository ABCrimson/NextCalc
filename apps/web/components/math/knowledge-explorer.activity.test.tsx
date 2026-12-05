import type { Definition } from '@nextcalc/math-engine/knowledge';
import { act, fireEvent, render, screen } from '@testing-library/react';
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

const scrollIntoViewDescriptor = Object.getOwnPropertyDescriptor(
  Element.prototype,
  'scrollIntoView',
);

function stubScrollIntoView() {
  const scrollIntoView = vi.fn();
  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    configurable: true,
    writable: true,
    value: scrollIntoView,
  });
  return scrollIntoView;
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.location.hash = '';
  if (scrollIntoViewDescriptor) {
    Object.defineProperty(Element.prototype, 'scrollIntoView', scrollIntoViewDescriptor);
  } else {
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  }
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

  it('scrolls to a deep-linked card once, not again when Activity shows the page', () => {
    window.location.hash = '#limit';
    const scrollIntoView = stubScrollIntoView();
    const explorer = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <KnowledgeExplorer definitions={defs} />
      </Activity>
    );
    const { rerender } = render(explorer('visible'));
    expect(scrollIntoView).toHaveBeenCalledTimes(1);

    // A return without the hash: no hashchange fires.
    window.location.hash = '';
    act(() => {
      rerender(explorer('hidden'));
    });
    act(() => {
      rerender(explorer('visible'));
    });

    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it('keeps the search typed since the deep link when Activity shows the page again', () => {
    window.location.hash = '#limit';
    stubScrollIntoView();
    const explorer = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <KnowledgeExplorer definitions={defs} />
      </Activity>
    );
    const { rerender } = render(explorer('visible'));
    fireEvent.change(screen.getByLabelText('Search definitions'), {
      target: { value: 'integral' },
    });

    // Back to the same #limit URL: the hash is unchanged on show.
    act(() => {
      rerender(explorer('hidden'));
    });
    act(() => {
      rerender(explorer('visible'));
    });

    expect(screen.getByLabelText('Search definitions')).toHaveValue('integral');
  });

  it('opens the card of a different hash when Activity shows the page again', () => {
    window.location.hash = '#limit';
    stubScrollIntoView();
    const explorer = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <KnowledgeExplorer definitions={defs} />
      </Activity>
    );
    const { rerender } = render(explorer('visible'));
    fireEvent.change(screen.getByLabelText('Search definitions'), {
      target: { value: 'Term limit' },
    });

    // A Link to #integral shows the page hidden at #limit: no hashchange fires.
    act(() => {
      rerender(explorer('hidden'));
    });
    window.location.hash = '#integral';
    act(() => {
      rerender(explorer('visible'));
    });

    expect(screen.getByLabelText('Search definitions')).toHaveValue('');
    expect(screen.getByText('Formal integral')).toBeInTheDocument();
  });

  it('opens a deep-linked card that arrives with a later definitions list', () => {
    window.location.hash = '#late';
    const scrollIntoView = stubScrollIntoView();
    const explorer = (mode: 'visible' | 'hidden', list: Definition[]) => (
      <Activity mode={mode}>
        <KnowledgeExplorer definitions={list} />
      </Activity>
    );
    const { rerender } = render(explorer('visible', defs));
    expect(scrollIntoView).not.toHaveBeenCalled();

    // The hash stays pending across a hide and a show while its id is not listed.
    act(() => {
      rerender(explorer('hidden', defs));
    });
    act(() => {
      rerender(explorer('visible', defs));
    });
    expect(scrollIntoView).not.toHaveBeenCalled();

    // The list that holds the id arrives after the first render.
    rerender(explorer('visible', [...defs, make('late')]));

    expect(screen.getByText('Formal late')).toBeInTheDocument();
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it('opens the card of an earlier hash after a hash that opened nothing', () => {
    window.location.hash = '#limit';
    stubScrollIntoView();
    const explorer = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <KnowledgeExplorer definitions={defs} />
      </Activity>
    );
    const { rerender } = render(explorer('visible'));
    // Collapse the card #limit opened, so only a re-applied hash can open it again.
    fireEvent.click(screen.getByRole('button', { name: /Term limit/ }));
    expect(screen.queryByText('Formal limit')).toBeNull();

    // A link to an id this topic does not list opens nothing.
    window.location.hash = '#elsewhere';
    act(() => {
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    fireEvent.change(screen.getByLabelText('Search definitions'), {
      target: { value: 'integral' },
    });

    // A return to #limit while the page is hidden fires no hashchange.
    act(() => {
      rerender(explorer('hidden'));
    });
    window.location.hash = '#limit';
    act(() => {
      rerender(explorer('visible'));
    });

    expect(screen.getByLabelText('Search definitions')).toHaveValue('');
    expect(screen.getByText('Formal limit')).toBeInTheDocument();
  });
});
