/**
 * SymbolicPanel under the Activity boundary a client navigation toggles: a
 * computation still loading the math engine when the page is hidden finishes
 * while hidden, so the return shows its result and leaves no busy state behind.
 */
import { act, fireEvent, screen } from '@testing-library/react';
import { Activity, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '@/test/renderWithIntl';
import { SymbolicPanel } from './symbolic-panel';

vi.unmock('next-intl');

vi.mock('@/components/plots/PlotAnalysisPanel', () => ({
  PlotAnalysisPanel: () => <div data-testid="plot-analysis" />,
}));

// KaTeX cannot render in happy-dom's quirks-mode document.
vi.mock('@/components/ui/math-renderer', () => ({
  MathRenderer: () => <span data-testid="math" />,
}));

/**
 * Holds the next dynamic import of the symbolic engine until the returned
 * function is called. A hoisted vi.mock would also hold the static import of
 * `@nextcalc/math-engine`, which loads the same module, so the mock is armed
 * after the panel has loaded.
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
      <SymbolicPanel />
    </Activity>
  );
}

async function rerenderIn(rerender: (ui: ReactNode) => void, mode: 'visible' | 'hidden') {
  await act(async () => {
    rerender(<Route mode={mode} />);
  });
}

describe('SymbolicPanel under Activity', () => {
  afterEach(() => {
    vi.doUnmock('@nextcalc/math-engine/symbolic');
    vi.resetModules();
  });

  it('frees the calculate button when hidden while the engine chunk is still loading', async () => {
    const { rerender } = renderWithIntl(<Route mode="visible" />);
    const release = holdEngineChunk();

    fireEvent.click(screen.getByRole('button', { name: 'Calculate d/dx' }));
    expect(await screen.findByRole('button', { name: 'Calculating...' })).toBeDisabled();

    await rerenderIn(rerender, 'hidden');
    await act(async () => {
      release();
      await new Promise((resolve) => setTimeout(resolve, 150));
    });
    await rerenderIn(rerender, 'visible');

    const button = screen.getByRole('button', { name: 'Calculate d/dx' });
    expect(button).toBeEnabled();
    expect(button).not.toHaveTextContent('Calculating...');
  });

  it('shows the result of a computation that a hide cut off once the page is shown again', async () => {
    const { rerender } = renderWithIntl(<Route mode="visible" />);
    fireEvent.change(screen.getByLabelText(/^Function f/), { target: { value: 'x^2' } });
    const release = holdEngineChunk();

    fireEvent.click(screen.getByRole('button', { name: 'Calculate d/dx' }));
    expect(await screen.findByRole('button', { name: 'Calculating...' })).toBeDisabled();

    await rerenderIn(rerender, 'hidden');
    await rerenderIn(rerender, 'visible');
    expect(screen.getByRole('button', { name: 'Calculating...' })).toBeDisabled();

    await act(async () => {
      release();
      await new Promise((resolve) => setTimeout(resolve, 150));
    });

    const region = await screen.findByRole('region', { name: 'Calculation result' });
    expect(region.textContent).toContain('d/dx [x^2] = (2 * x)');
    expect(screen.getByRole('button', { name: 'Calculate d/dx' })).toBeEnabled();
  });
});
