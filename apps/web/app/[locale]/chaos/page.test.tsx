import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { logisticCtor } = vi.hoisted(() => ({ logisticCtor: vi.fn() }));

vi.mock('@nextcalc/math-engine/chaos', () => ({
  LogisticMap: class {
    constructor(r: number) {
      logisticCtor(r);
    }
    timeSeries(_x0: number, n: number) {
      return Array.from({ length: n }, (_, i) => i / n);
    }
  },
  LorenzAttractor: class {
    simulate(steps: number) {
      return Array.from({ length: steps }, (_, i) => ({ x: i - 3, y: 2 * i, z: -i }));
    }
  },
}));
vi.mock('@/components/chaos/bifurcation-diagram-renderer', () => ({
  BifurcationDiagramRenderer: ({ data }: { data: unknown[] }) => (
    <div data-testid="bifurcation">{data.length}</div>
  ),
}));
vi.mock('@/components/chaos/logistic-map-renderer', () => ({ LogisticMapRenderer: () => null }));
vi.mock('next/dynamic', () => ({ default: () => () => null }));

import ChaosTheoryPage from './page';

const DARK_ONLY = /from-\w+-950|text-\w+-(100|200|300)\b|oklch\(/;

describe('chaos page', () => {
  beforeEach(() => {
    logisticCtor.mockClear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('defers the bifurcation computation until its tab is opened', async () => {
    render(<ChaosTheoryPage />);
    // Let any timer-deferred sweep (HEAD ran it in a 16 ms setTimeout) fire first.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    // Mount runs the Lorenz and logistic simulations (one LogisticMap), not the
    // 500-r bifurcation sweep.
    expect(logisticCtor).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('bifurcation')).toBeNull();

    await userEvent.click(screen.getByRole('tab', { name: 'bifurcation' }));
    await waitFor(() => expect(screen.getByTestId('bifurcation').textContent).toBe('75000'));
    expect(logisticCtor).toHaveBeenCalledTimes(501);
  });

  it('shows the Lorenz axis ranges from a single pass over the data', async () => {
    render(<ChaosTheoryPage />);
    // x spans -3..1996, y 0..3998, z -1999..0 for 2000 steps
    await waitFor(() => expect(screen.getByText(/-3\.0\s*to\s*1996\.0/)).toBeTruthy());
  });

  it('yields to the event loop during the sweep', async () => {
    // Every clock read advances 20 ms, so each r-column exhausts the 16 ms slice.
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => {
      clock += 20;
      return clock;
    });
    const timers = vi.spyOn(globalThis, 'setTimeout');
    render(<ChaosTheoryPage />);
    await userEvent.click(screen.getByRole('tab', { name: 'bifurcation' }));
    await waitFor(() => expect(screen.getByTestId('bifurcation').textContent).toBe('75000'), {
      timeout: 10_000,
    });
    const ctorOrder = logisticCtor.mock.invocationCallOrder;
    // ctorOrder[0] is the mount-time simulation; the sweep starts at [1].
    const first = ctorOrder[1] ?? 0;
    const last = ctorOrder.at(-1) ?? 0;
    const yieldsMidSweep = timers.mock.calls.filter(([, delay], i) => {
      const order = timers.mock.invocationCallOrder[i] ?? 0;
      return delay === 0 && order > first && order < last;
    });
    expect(yieldsMidSweep.length).toBeGreaterThanOrEqual(1);
  }, 20_000);

  it('stops the sweep when the page unmounts mid-run', async () => {
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => {
      clock += 20;
      return clock;
    });
    const { unmount } = render(<ChaosTheoryPage />);
    await userEvent.click(screen.getByRole('tab', { name: 'bifurcation' }));
    await waitFor(() => expect(logisticCtor.mock.calls.length).toBeGreaterThan(3));
    unmount();
    const callsAtUnmount = logisticCtor.mock.calls.length;
    expect(callsAtUnmount).toBeLessThan(500);
    await new Promise((r) => setTimeout(r, 100));
    // At most the column already in flight finishes; the other r-values never run.
    expect(logisticCtor.mock.calls.length).toBeLessThanOrEqual(callsAtUnmount + 1);
    expect(logisticCtor.mock.calls.length).toBeLessThan(500);
  });

  it('lets Regenerate start a sweep again after a hide stopped one mid-run', async () => {
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => {
      clock += 20;
      return clock;
    });
    const page = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <ChaosTheoryPage />
      </Activity>
    );
    const { rerender } = render(page('visible'));
    await userEvent.click(screen.getByRole('tab', { name: 'bifurcation' }));
    await waitFor(() => expect(logisticCtor.mock.calls.length).toBeGreaterThan(3));

    await act(async () => {
      rerender(page('hidden'));
    });
    const callsAtHide = logisticCtor.mock.calls.length;
    await act(async () => {
      rerender(page('visible'));
    });

    await waitFor(() => expect(screen.getByRole('button', { name: 'regenerate' })).toBeEnabled());
    // At most the column in flight at the hide finished; the sweep never completed.
    expect(logisticCtor.mock.calls.length).toBeLessThanOrEqual(callsAtHide + 1);
    expect(logisticCtor.mock.calls.length).toBeLessThan(501);

    await userEvent.click(screen.getByRole('button', { name: 'regenerate' }));
    await waitFor(() => expect(screen.getByTestId('bifurcation').textContent).toBe('75000'), {
      timeout: 10_000,
    });
  }, 20_000);

  it('keeps a Regenerate sweep when the Bifurcation tab is opened again', async () => {
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => {
      clock += 20;
      return clock;
    });
    const page = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <ChaosTheoryPage />
      </Activity>
    );
    const { rerender } = render(page('visible'));
    await userEvent.click(screen.getByRole('tab', { name: 'bifurcation' }));
    await waitFor(() => expect(logisticCtor.mock.calls.length).toBeGreaterThan(3));
    await act(async () => {
      rerender(page('hidden'));
    });
    await act(async () => {
      rerender(page('visible'));
    });
    await waitFor(() => expect(screen.getByRole('button', { name: 'regenerate' })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: 'regenerate' }));
    await waitFor(() => expect(screen.getByTestId('bifurcation').textContent).toBe('75000'), {
      timeout: 10_000,
    });
    const callsAfterRegenerate = logisticCtor.mock.calls.length;

    await userEvent.click(screen.getByRole('tab', { name: 'lorenz' }));
    await userEvent.click(screen.getByRole('tab', { name: 'bifurcation' }));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    expect(logisticCtor.mock.calls.length).toBe(callsAfterRegenerate);
    expect(screen.getByRole('button', { name: 'regenerate' })).toBeEnabled();
  }, 20_000);

  it('runs the mount simulations once, not again on every show', async () => {
    const page = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <ChaosTheoryPage />
      </Activity>
    );
    const { rerender } = render(page('visible'));
    await waitFor(() => expect(logisticCtor).toHaveBeenCalledTimes(1));

    await act(async () => {
      rerender(page('hidden'));
    });
    await act(async () => {
      rerender(page('visible'));
    });

    expect(logisticCtor).toHaveBeenCalledTimes(1);
  });

  it('renders the about cards with theme tokens, not dark-only hues', () => {
    render(<ChaosTheoryPage />);
    const section = screen
      .getByRole('heading', { level: 2, name: 'aboutTitle' })
      .closest('section');
    expect(section).not.toBeNull();
    const nodes = [...(section?.querySelectorAll('[class]') ?? [])];
    expect(nodes.filter((el) => DARK_ONLY.test(el.getAttribute('class') ?? ''))).toEqual([]);
    const cards = nodes.filter((el) => el.querySelector(':scope > h3'));
    expect(cards).toHaveLength(4);
    for (const card of cards) expect(card.className).toContain('bg-card');
  });
});

describe('chaos page slider names', () => {
  it('names every Lorenz slider thumb by its visible label', () => {
    render(<ChaosTheoryPage />);
    expect(screen.getByRole('slider', { name: /prandtlNumber/ })).toBeInTheDocument();
    expect(screen.getByRole('slider', { name: /rayleighNumber/ })).toBeInTheDocument();
    expect(screen.getByRole('slider', { name: /geometricFactor/ })).toBeInTheDocument();
    expect(screen.getByRole('slider', { name: /timeSteps/ })).toBeInTheDocument();
    for (const slider of screen.getAllByRole('slider')) expect(slider).toHaveAccessibleName();
  });
});
