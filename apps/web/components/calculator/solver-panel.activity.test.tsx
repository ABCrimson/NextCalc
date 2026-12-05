/**
 * SolverPanel under the Activity boundary a client navigation toggles: a solve
 * still loading the math engine when the page is hidden finishes while hidden,
 * so the return shows its result without another click, and a solve in flight
 * holds no other transition (a client navigation is one).
 */
import { act, fireEvent, screen } from '@testing-library/react';
import { Activity, type ReactNode, useState, useTransition } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '@/test/renderWithIntl';
import { SolverPanel } from './solver-panel';

vi.unmock('next-intl');

// KaTeX checks document.compatMode once, at module load, and refuses to render in quirks mode,
// which is what happy-dom reports; a real page with a doctype is in standards mode.
Object.defineProperty(document, 'compatMode', { value: 'CSS1Compat', configurable: true });

/**
 * Holds the next dynamic import of the symbolic engine until the returned
 * function is called. A hoisted vi.mock would also hold the panel's static
 * imports that load the same module, so the mock is armed after the panel has
 * loaded.
 */
function holdEngineChunk(): () => void {
  let release: () => void = () => {};
  const loaded = new Promise<void>((resolve) => {
    release = resolve;
  });
  vi.resetModules();
  vi.doMock('@nextcalc/math-engine/symbolic', async (importOriginal) => {
    await loaded;
    return importOriginal();
  });
  return release;
}

/** The panel as its route renders it, inside the Activity boundary a client navigation toggles. */
function Route({ mode }: { mode: 'visible' | 'hidden' }) {
  return (
    <Activity mode={mode}>
      <SolverPanel />
    </Activity>
  );
}

/**
 * A transition outside the panel, as the router's navigation is one: its button reads its count and
 * is busy while the transition is pending.
 */
function Bystander() {
  const [isPending, startTransition] = useTransition();
  const [count, setCount] = useState(0);
  return (
    <button
      type="button"
      aria-busy={isPending}
      onClick={() => startTransition(() => setCount((c) => c + 1))}
    >
      {`Bystander ${count}`}
    </button>
  );
}

async function rerenderIn(rerender: (ui: ReactNode) => void, mode: 'visible' | 'hidden') {
  await act(async () => {
    rerender(<Route mode={mode} />);
  });
}

describe('SolverPanel under Activity', () => {
  afterEach(() => {
    vi.doUnmock('@nextcalc/math-engine/symbolic');
    vi.resetModules();
  });

  it('shows the result of a solve that a hide cut off once the page is shown again', async () => {
    const { rerender } = renderWithIntl(<Route mode="visible" />);
    fireEvent.change(screen.getByLabelText('Solve Equation input'), {
      target: { value: '2*x + 3 = 7' },
    });
    const release = holdEngineChunk();

    fireEvent.click(screen.getByRole('button', { name: 'Show Steps' }));
    expect(await screen.findByRole('button', { name: /Computing/ })).toHaveAttribute(
      'aria-busy',
      'true',
    );

    await rerenderIn(rerender, 'hidden');
    await rerenderIn(rerender, 'visible');
    // The return shows the panel while the solve is still held, its button still busy.
    expect(screen.getByRole('button', { name: /Computing/ })).toBeVisible();
    expect(screen.getByRole('button', { name: /Computing/ })).toHaveAttribute('aria-busy', 'true');

    await act(async () => {
      release();
      await new Promise((resolve) => setTimeout(resolve, 150));
    });

    expect(
      await screen.findByRole('region', { name: 'Step-by-step solution' }, { timeout: 5000 }),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Show Steps' })).not.toHaveAttribute(
      'aria-busy',
      'true',
    );
  });

  it('shows the result of a solve that settled while the page was hidden', async () => {
    const { rerender } = renderWithIntl(<Route mode="visible" />);
    fireEvent.change(screen.getByLabelText('Solve Equation input'), {
      target: { value: '2*x + 3 = 7' },
    });
    const release = holdEngineChunk();

    fireEvent.click(screen.getByRole('button', { name: 'Show Steps' }));
    expect(await screen.findByRole('button', { name: /Computing/ })).toHaveAttribute(
      'aria-busy',
      'true',
    );

    await rerenderIn(rerender, 'hidden');
    // The engine chunk arrives and the solve settles while the page is hidden.
    await act(async () => {
      release();
      await new Promise((resolve) => setTimeout(resolve, 150));
    });
    await rerenderIn(rerender, 'visible');

    expect(
      await screen.findByRole('region', { name: 'Step-by-step solution' }, { timeout: 5000 }),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Show Steps' })).not.toHaveAttribute(
      'aria-busy',
      'true',
    );
  });

  it('lets another transition commit while a solve is held, then shows the result once', async () => {
    renderWithIntl(
      <>
        <Route mode="visible" />
        <Bystander />
      </>,
    );
    fireEvent.change(screen.getByLabelText('Solve Equation input'), {
      target: { value: '2*x + 3 = 7' },
    });
    const release = holdEngineChunk();

    fireEvent.click(screen.getByRole('button', { name: 'Show Steps' }));
    expect(await screen.findByRole('button', { name: /Computing/ })).toHaveAttribute(
      'aria-busy',
      'true',
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Bystander 0' }));
    });
    expect(screen.getByRole('button', { name: 'Bystander 1' })).toHaveAttribute(
      'aria-busy',
      'false',
    );
    expect(screen.getByRole('button', { name: /Computing/ })).toHaveAttribute('aria-busy', 'true');

    await act(async () => {
      release();
      await new Promise((resolve) => setTimeout(resolve, 150));
    });

    expect(
      await screen.findAllByRole('region', { name: 'Step-by-step solution' }, { timeout: 5000 }),
    ).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Show Steps' })).not.toHaveAttribute(
      'aria-busy',
      'true',
    );
  });
});
