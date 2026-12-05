/**
 * EigenPanel under the Activity boundary a client navigation toggles: a compute
 * still loading the math engine when the page is hidden finishes while hidden,
 * so the return shows its result without another click, and a compute in
 * flight holds no other transition (a client navigation is one).
 */
import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity, type ReactNode, useState, useTransition } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '@/test/renderWithIntl';
import { EigenPanel } from './eigen-panel';
import { eigenPanelMessages } from './eigen-panel.test-messages';

vi.unmock('next-intl');

/**
 * Holds the next dynamic import of the matrix engine until the returned
 * function is called. The mock is armed after the panel has loaded, as the
 * solver panel's Activity test does.
 */
function holdEngineChunk(): () => void {
  const held = Promise.withResolvers<void>();
  vi.resetModules();
  vi.doMock('@nextcalc/math-engine/matrix', async (importOriginal) => {
    await held.promise;
    return importOriginal();
  });
  return () => held.resolve();
}

/** The panel as its route renders it, inside the Activity boundary a client navigation toggles. */
function Route({ mode }: { mode: 'visible' | 'hidden' }) {
  return (
    <Activity mode={mode}>
      <EigenPanel />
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

describe('EigenPanel under Activity', () => {
  afterEach(() => {
    vi.doUnmock('@nextcalc/math-engine/matrix');
    vi.resetModules();
  });

  it('shows the result of a compute that a hide cut off once the page is shown again', async () => {
    const user = userEvent.setup();
    const { rerender } = renderWithIntl(<Route mode="visible" />, {
      messages: eigenPanelMessages,
    });
    const release = holdEngineChunk();

    await user.click(screen.getByRole('button', { name: /compute eigenvalues/i }));
    expect(document.querySelector('button[aria-busy="true"]')).not.toBeNull();

    await rerenderIn(rerender, 'hidden');
    await rerenderIn(rerender, 'visible');
    // The return shows the panel while the compute is still held, its button still busy.
    expect(screen.getByRole('button', { name: /computing/i })).toBeVisible();
    expect(screen.getByRole('button', { name: /computing/i })).toHaveAttribute('aria-busy', 'true');

    await act(async () => {
      release();
      await new Promise((resolve) => setTimeout(resolve, 150));
    });

    expect(
      await screen.findByRole('region', { name: 'Eigendecomposition results' }, { timeout: 5000 }),
    ).toBeVisible();
    expect(screen.getByLabelText('Eigenvalue 1 equals 5')).toBeTruthy();
    expect(screen.getByRole('button', { name: /compute eigenvalues/i })).not.toHaveAttribute(
      'aria-busy',
      'true',
    );
  });

  it('shows the result of a compute that settled while the page was hidden', async () => {
    const user = userEvent.setup();
    const { rerender } = renderWithIntl(<Route mode="visible" />, {
      messages: eigenPanelMessages,
    });
    const release = holdEngineChunk();

    await user.click(screen.getByRole('button', { name: /compute eigenvalues/i }));
    expect(document.querySelector('button[aria-busy="true"]')).not.toBeNull();

    await rerenderIn(rerender, 'hidden');
    // The engine chunk arrives and the compute settles while the page is hidden.
    await act(async () => {
      release();
      await new Promise((resolve) => setTimeout(resolve, 150));
    });
    await rerenderIn(rerender, 'visible');

    expect(
      await screen.findByRole('region', { name: 'Eigendecomposition results' }, { timeout: 5000 }),
    ).toBeVisible();
    expect(screen.getByLabelText('Eigenvalue 1 equals 5')).toBeTruthy();
    expect(screen.getByRole('button', { name: /compute eigenvalues/i })).not.toHaveAttribute(
      'aria-busy',
      'true',
    );
  });

  it('lets another transition commit while a compute is held, then shows the result once', async () => {
    const user = userEvent.setup();
    renderWithIntl(
      <>
        <Route mode="visible" />
        <Bystander />
      </>,
      { messages: eigenPanelMessages },
    );
    const release = holdEngineChunk();

    await user.click(screen.getByRole('button', { name: /compute eigenvalues/i }));
    expect(document.querySelector('button[aria-busy="true"]')).not.toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Bystander 0' }));
    });
    expect(screen.getByRole('button', { name: 'Bystander 1' })).toHaveAttribute(
      'aria-busy',
      'false',
    );

    await act(async () => {
      release();
      await new Promise((resolve) => setTimeout(resolve, 150));
    });

    expect(
      await screen.findAllByRole(
        'region',
        { name: 'Eigendecomposition results' },
        { timeout: 5000 },
      ),
    ).toHaveLength(1);
    expect(screen.getByRole('button', { name: /compute eigenvalues/i })).not.toHaveAttribute(
      'aria-busy',
      'true',
    );
  });
});
