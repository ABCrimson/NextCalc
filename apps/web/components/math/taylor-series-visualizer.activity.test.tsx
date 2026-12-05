import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity, createElement, type ReactElement, type ReactNode } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { TaylorSeriesVisualizer } from './taylor-series-visualizer';

vi.mock('@/components/ui/math-renderer', () => ({
  MathRenderer: ({ expression }: { expression: string }) => <span>{expression}</span>,
}));
// The shared motion mock only covers HTML tags; the plot also animates SVG elements
vi.mock('motion/react', () => {
  const motionProxy = new Proxy(
    {},
    {
      get: (_target, tag: string) => {
        const Tag = tag;
        return ({ children, ...props }: Record<string, unknown>) => {
          const domProps: Record<string, unknown> = {};
          for (const [key, value] of Object.entries(props)) {
            if (
              ![
                'initial',
                'animate',
                'exit',
                'transition',
                'whileHover',
                'whileTap',
                'layoutId',
                'layout',
              ].includes(key)
            ) {
              domProps[key] = value;
            }
          }
          return createElement(Tag, domProps, children as ReactNode);
        };
      },
    },
  );
  return {
    m: motionProxy,
    motion: motionProxy,
    AnimatePresence: ({ children }: { children: ReactNode }) => children,
  };
});
vi.mock('@/components/plots/PlotAnalysisPanel', () => ({
  PlotAnalysisPanel: () => null,
}));

// Warm the dynamically imported engine modules (cold transform exceeds the poll window)
beforeAll(async () => {
  await import('@nextcalc/math-engine/parser');
  await import('@nextcalc/math-engine/symbolic');
});

const page = (mode: 'visible' | 'hidden'): ReactElement => (
  <Activity mode={mode}>
    <TaylorSeriesVisualizer />
  </Activity>
);

describe('TaylorSeriesVisualizer under Activity', () => {
  it('keeps the term the user stepped to across a hide and a show', async () => {
    const user = userEvent.setup();
    const { rerender } = render(page('visible'));
    await screen.findByText('1 / 5');

    const next = screen.getByRole('button', { name: 'Next term' });
    await user.click(next);
    await user.click(next);
    expect(screen.getByText('3 / 5')).toBeInTheDocument();

    await act(async () => rerender(page('hidden')));
    await act(async () => rerender(page('visible')));

    await waitFor(() => expect(screen.queryByText('Computing...')).toBeNull());
    expect(screen.getByText('3 / 5')).toBeInTheDocument();
  });

  it('lets a running playback continue from its term across a hide and a show', async () => {
    const user = userEvent.setup();
    const { rerender } = render(page('visible'));
    await screen.findByText('1 / 5');

    await user.click(screen.getByRole('button', { name: 'Play animation' }));
    await screen.findByText('2 / 5');

    await act(async () => rerender(page('hidden')));
    await act(async () => rerender(page('visible')));

    expect(screen.queryByText('1 / 5')).toBeNull();
    await screen.findByText('5 / 5', undefined, { timeout: 4000 });
  });
});
