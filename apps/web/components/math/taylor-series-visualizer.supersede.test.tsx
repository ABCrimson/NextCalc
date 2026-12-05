import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement, type ReactNode } from 'react';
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

// Holds the symbolic module back, so a run that needs it stays in flight across an input change
const gate = vi.hoisted(() => {
  let release = () => {};
  const ready = new Promise<void>((r) => {
    release = r;
  });
  return { ready, release: () => release() };
});
vi.mock('@nextcalc/math-engine/symbolic', async (orig) => {
  await gate.ready;
  return orig();
});

// Warm only the parser; the symbolic module stays behind the gate
beforeAll(async () => {
  await import('@nextcalc/math-engine/parser');
});

describe('TaylorSeriesVisualizer with a run still in flight', () => {
  it('recomputes when the inputs return to the completed ones mid-run, so Computing... clears', async () => {
    const user = userEvent.setup();
    render(<TaylorSeriesVisualizer />);
    await screen.findByText('1 / 5');

    // Center 0.5 skips the precomputed coefficients and waits on the gated symbolic module
    screen.getAllByRole('slider')[0]!.focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByText('Computing...')).toBeInTheDocument();

    // Back to the inputs of the completed run before the gated run answers
    await user.keyboard('{ArrowLeft}');
    gate.release();
    await act(async () => {
      await gate.ready;
    });

    await waitFor(() => expect(screen.queryByText('Computing...')).toBeNull());
    expect(screen.getByText('1 / 5')).toBeInTheDocument();
  });
});
