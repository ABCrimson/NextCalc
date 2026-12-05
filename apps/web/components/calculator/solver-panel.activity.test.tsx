/**
 * SolverPanel under the Activity boundary a client navigation toggles: a solve
 * still loading the math engine when the page is hidden finishes while hidden,
 * so the return shows its result without another click.
 */
import { act, fireEvent, screen } from '@testing-library/react';
import { Activity, type ReactNode } from 'react';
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
    // React holds the reveal while the solve's transition is pending, so the busy button is read from
    // the DOM: getByRole leaves out the still display:none subtree.
    expect(document.querySelector('button[aria-busy="true"]')).toHaveTextContent('Computing…');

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
});
