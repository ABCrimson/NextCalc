import { fireEvent, render, screen } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

// The shared motion mock lists only some tags; this page also renders m.header.
// Any m.<tag> becomes the plain element without motion props.
vi.mock('motion/react', () => {
  const motionProps = new Set(['initial', 'animate', 'exit', 'transition', 'variants', 'layout']);
  const tags = new Proxy(
    {},
    {
      get:
        (_target, tag: string) =>
        ({ children, ...props }: { children?: ReactNode; [key: string]: unknown }) =>
          createElement(
            tag,
            Object.fromEntries(Object.entries(props).filter(([k]) => !motionProps.has(k))),
            children,
          ),
    },
  );
  return {
    m: tags,
    motion: tags,
    AnimatePresence: ({ children }: { children?: ReactNode }) => children,
    useReducedMotion: () => true,
  };
});

import GraphAlgorithmsPage from './page';

function weightField(label: string): HTMLInputElement {
  return screen.getByLabelText(label) as HTMLInputElement;
}

describe('graphs-full edge weights', () => {
  it('keeps a typed 0 in the add-edge weight field instead of turning it into 1', () => {
    render(<GraphAlgorithmsPage />);
    fireEvent.change(weightField('Edge weight'), { target: { value: '0' } });
    expect(weightField('Edge weight').value).toBe('0');
  });

  it('stores a typed 0 on an existing edge, so Dijkstra A->D costs 0 + 3', () => {
    // Default graph: A-B 4, A-C 2, B-C 1, B-D 5, C-D 3. With A-C = 0 the
    // shortest A->D is A-C-D = 3; coercing 0 to 1 would give 4.
    render(<GraphAlgorithmsPage />);
    fireEvent.change(weightField('Weight for edge A to C'), { target: { value: '0' } });
    expect(weightField('Weight for edge A to C').value).toBe('0');
    fireEvent.click(screen.getByRole('button', { name: /Run Algorithm/ }));
    expect(screen.getByText('Total distance:').nextElementSibling?.textContent).toBe('3.00');
  });

  it('shows an inline error and runs nothing when Dijkstra meets a negative weight', () => {
    render(<GraphAlgorithmsPage />);
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.change(weightField('Weight for edge C to D'), { target: { value: '-2' } });
    expect(weightField('Weight for edge C to D').value).toBe('-2');
    expect(screen.getByRole('alert').textContent).toContain('negativeWeightUnsupported');
    fireEvent.click(screen.getByRole('button', { name: /Run Algorithm/ }));
    expect(screen.queryByText('Total distance:')).toBeNull();
  });
});
