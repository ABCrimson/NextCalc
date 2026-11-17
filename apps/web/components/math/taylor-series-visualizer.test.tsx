import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement, type ReactNode, StrictMode } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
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

afterEach(() => {
  vi.useRealTimers();
});

describe('TaylorSeriesVisualizer', () => {
  it('reads each engine term degree instead of assuming consecutive powers', async () => {
    const user = userEvent.setup();
    render(<TaylorSeriesVisualizer />);
    await screen.findByText('1 / 5');

    // (1+x)^2 expanded about a = -1 is exactly (x+1)^2: the engine returns one
    // term, of degree 2 (the constant and linear terms vanish and are omitted).
    await user.click(screen.getByRole('button', { name: /\(1\+x\)²/ }));
    const slider = screen.getAllByRole('slider')[0]!;
    slider.focus();
    await user.keyboard('{ArrowLeft}{ArrowLeft}');

    expect(await screen.findByText('n=2')).toBeInTheDocument();
    expect(screen.queryByText('n=0')).not.toBeInTheDocument();
    expect(screen.getByText('1 / 1')).toBeInTheDocument();
  });

  it('expands ln(1+x) at center 0 with the coefficients 1, -1/2, 1/3', async () => {
    const user = userEvent.setup();
    render(<TaylorSeriesVisualizer />);
    await screen.findByText('1 / 5');

    await user.click(screen.getByRole('button', { name: /ln\(1\+x\)/ }));
    const next = screen.getByRole('button', { name: 'Next term' });
    expect(await screen.findByText(/= 1[.]0000$/)).toBeInTheDocument();
    await user.click(next);
    expect(await screen.findByText(/= -0[.]50000$/)).toBeInTheDocument();
    await user.click(next);
    expect(await screen.findByText(/= 0[.]33333$/)).toBeInTheDocument();
  });

  it('expands ln(1+x), not ln(x), at a non-zero center', async () => {
    const user = userEvent.setup();
    render(<TaylorSeriesVisualizer />);
    await screen.findByText('1 / 5');

    await user.click(screen.getByRole('button', { name: /ln\(1\+x\)/ }));
    const slider = screen.getAllByRole('slider')[0]!;
    slider.focus();
    await user.keyboard('{ArrowRight}');

    // Constant term at a = 0.5 is ln(1.5) = 0.405465 (ln(0.5) would be -0.69315)
    expect(await screen.findByText(/= 0\.40547$/)).toBeInTheDocument();
    expect(screen.queryByText(/-0\.69315/)).not.toBeInTheDocument();
  });

  it('plays through the terms and stops at the last one under StrictMode', async () => {
    render(
      <StrictMode>
        <TaylorSeriesVisualizer />
      </StrictMode>,
    );
    await screen.findByText('1 / 5');

    vi.useFakeTimers({ shouldAdvanceTime: false });
    act(() => {
      screen.getByRole('button', { name: 'Play animation' }).click();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(700 * 3);
    });
    expect(screen.getByText('4 / 5')).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(700 * 4);
    });
    expect(screen.getByText('5 / 5')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Play animation' })).toBeInTheDocument();
  });

  it('gives each plot its own clip path, so two visualizers on one page clip independently', async () => {
    const { container } = render(
      <>
        <TaylorSeriesVisualizer />
        <TaylorSeriesVisualizer />
      </>,
    );
    expect(await screen.findAllByText('1 / 5')).toHaveLength(2);

    const clipIds = [...container.querySelectorAll('clipPath')].map((clip) => clip.id);
    expect(clipIds).toHaveLength(2);
    expect(new Set(clipIds).size).toBe(2);
    for (const id of clipIds) {
      expect(container.querySelectorAll(`[clip-path="url(#${id})"]`)).toHaveLength(1);
    }
  });
});
