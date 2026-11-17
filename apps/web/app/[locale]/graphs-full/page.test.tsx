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

// vitest.setup.ts mocks next-intl so t() echoes the key (with its values as JSON).
function weightFor(from: string, to: string): string {
  return `edges.weightFor:${JSON.stringify({ from, to })}`;
}

function weightField(label: string): HTMLInputElement {
  return screen.getByLabelText(label) as HTMLInputElement;
}

describe('graphs-full edge weights', () => {
  it('keeps a typed 0 in the add-edge weight field instead of turning it into 1', () => {
    render(<GraphAlgorithmsPage />);
    fireEvent.change(weightField('addEdge.weightLabel'), { target: { value: '0' } });
    expect(weightField('addEdge.weightLabel').value).toBe('0');
  });

  it('stores a typed 0 on an existing edge, so Dijkstra A->D costs 0 + 3', () => {
    // Default graph: A-B 4, A-C 2, B-C 1, B-D 5, C-D 3. With A-C = 0 the
    // shortest A->D is A-C-D = 3; coercing 0 to 1 would give 4.
    render(<GraphAlgorithmsPage />);
    fireEvent.change(weightField(weightFor('A', 'C')), { target: { value: '0' } });
    expect(weightField(weightFor('A', 'C')).value).toBe('0');
    fireEvent.click(screen.getByRole('button', { name: 'runAlgorithm' }));
    expect(screen.getByText('results.totalDistance').nextElementSibling?.textContent).toBe('3.00');
  });

  it('shows an inline error and runs nothing when Dijkstra meets a negative weight', () => {
    render(<GraphAlgorithmsPage />);
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.change(weightField(weightFor('C', 'D')), { target: { value: '-2' } });
    expect(weightField(weightFor('C', 'D')).value).toBe('-2');
    expect(screen.getByRole('alert').textContent).toContain('negativeWeightUnsupported');
    fireEvent.click(screen.getByRole('button', { name: 'runAlgorithm' }));
    expect(screen.queryByText('results.totalDistance')).toBeNull();
  });
});

describe('graphs-full landmarks and copy', () => {
  it('renders no <main> of its own: the locale layout supplies the only one', () => {
    const { container } = render(<GraphAlgorithmsPage />);
    expect(container.querySelector('main')).toBeNull();
  });

  it('takes the algorithm copy, the canvas labels and the proof from the graphs messages', () => {
    render(<GraphAlgorithmsPage />);
    expect(screen.getByText('algorithms.dijkstra.description')).toBeTruthy();
    expect(screen.getByRole('application', { name: 'canvas.label' })).toBeTruthy();
    expect(screen.getByRole('list', { name: 'edges.listLabel' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'runAlgorithm' }));
    expect(
      screen.getByText(
        `proof.relaxTitle:${JSON.stringify({ algorithm: 'algorithms.dijkstra.short' })}`,
      ),
    ).toBeTruthy();
    expect(screen.getByText('proof.dijkstraExplanation')).toBeTruthy();
  });
});

describe('graphs-full picker names', () => {
  it('names every select trigger by its visible label', () => {
    render(<GraphAlgorithmsPage />);
    expect(screen.getByRole('combobox', { name: 'config.algorithm' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'config.startNode' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'config.endNode' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'addEdge.from' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'addEdge.to' })).toBeTruthy();
  });
});
