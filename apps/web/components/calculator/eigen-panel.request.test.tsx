/**
 * EigenPanel latest-request guard: a compute that finishes after the matrix
 * changed must not publish its result, and one that finishes after the panel
 * unmounted ends without an error. The math-engine import the compute awaits
 * is held open by a gate, so the edit or unmount lands while the compute is in
 * flight.
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '@/test/renderWithIntl';
import { EigenPanel } from './eigen-panel';
import { eigenPanelMessages } from './eigen-panel.test-messages';

vi.unmock('next-intl');

// Each test registers a fresh mock behind a fresh gate (`vi.resetModules()` drops
// the module the previous test loaded), so every compute awaits a held import.
const gate = { current: Promise.withResolvers<void>() };

const renderPanel = () => renderWithIntl(<EigenPanel />, { messages: eigenPanelMessages });
const computeButton = () => screen.getByRole('button', { name: /compute eigenvalues/i });

/** Opens the gate and lets the held compute run to completion. */
async function releaseCompute() {
  await act(async () => {
    gate.current.resolve();
    await gate.current.promise;
  });
}

beforeEach(() => {
  vi.resetModules();
  const held = Promise.withResolvers<void>();
  gate.current = held;
  vi.doMock('@nextcalc/math-engine/matrix', async (importOriginal) => {
    await held.promise;
    return importOriginal();
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('EigenPanel latest-request guard', () => {
  it('drops a result computed for the matrix that was replaced by a size change', async () => {
    const user = userEvent.setup();
    renderPanel();

    const button = computeButton();
    await user.click(button);
    expect(button.getAttribute('aria-busy')).toBe('true');

    const group = screen.getByRole('radiogroup', { name: 'Matrix size:' });
    await user.click(within(group).getByRole('radio', { name: '3×3' }));
    expect(screen.getByLabelText('Row 3, column 3')).toBeTruthy();

    await releaseCompute();
    await waitFor(() => expect(button.getAttribute('aria-busy')).toBe('false'));
    // The 2×2 result must not be shown under the 3×3 matrix.
    expect(screen.queryByRole('region', { name: 'Eigendecomposition results' })).toBeNull();
  });

  it('drops a result computed for a cell value that was edited meanwhile', async () => {
    const user = userEvent.setup();
    renderPanel();

    const button = computeButton();
    await user.click(button);
    expect(button.getAttribute('aria-busy')).toBe('true');
    fireEvent.change(screen.getByLabelText('Row 1, column 1'), { target: { value: '7' } });

    await releaseCompute();
    await waitFor(() => expect(button.getAttribute('aria-busy')).toBe('false'));
    expect(screen.queryByRole('region', { name: 'Eigendecomposition results' })).toBeNull();
  });

  it('finishes a compute the panel unmounted under without an error', async () => {
    const user = userEvent.setup();
    const { unmount } = renderPanel();

    const button = computeButton();
    await user.click(button);
    unmount();
    // A hide (Activity) and an unmount run the same cleanups, so the compute keeps its id and
    // finishes; its state updates and its scroll-into-view frame find no panel and do nothing.
    const consoleError = vi.spyOn(console, 'error');
    const frame = vi.spyOn(window, 'requestAnimationFrame');

    await releaseCompute();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(frame).toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('still publishes the result of an undisturbed compute', async () => {
    const user = userEvent.setup();
    renderPanel();

    const button = computeButton();
    await user.click(button);
    await releaseCompute();
    expect(await screen.findByRole('region', { name: 'Eigendecomposition results' })).toBeTruthy();
    expect(screen.getByLabelText('Eigenvalue 1 equals 5')).toBeTruthy();
  });
});
