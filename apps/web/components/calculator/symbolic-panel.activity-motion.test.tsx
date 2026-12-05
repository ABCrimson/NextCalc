import { act, fireEvent, screen } from '@testing-library/react';
import {
  domAnimation,
  LazyMotion,
  MotionConfig,
  MotionGlobalConfig,
  processFrame,
} from 'motion/react';
import { Activity } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '@/test/renderWithIntl';
import { SymbolicPanel } from './symbolic-panel';

vi.unmock('next-intl');
// test/setup.ts replaces motion/react with a stub whose AnimatePresence passes its children through; this file
// runs the real library, so AnimatePresence keeps an exiting child until its exit animation completes.
vi.unmock('motion/react');

vi.mock('@/components/plots/PlotAnalysisPanel', () => ({
  PlotAnalysisPanel: () => <div data-testid="plot-analysis" />,
}));

// KaTeX cannot render in happy-dom's quirks-mode document.
vi.mock('@/components/ui/math-renderer', () => ({
  MathRenderer: () => <span data-testid="math" />,
}));

// On a manual clock Motion runs every animation in JS and advances it only when a test drives a frame with
// processFrame (motion-dom 15.0.1 frameloop/process-frame.mjs:6-39), so no exit can finish on its own here.
beforeEach(() => {
  MotionGlobalConfig.useManualTiming = true;
});

afterEach(() => {
  MotionGlobalConfig.useManualTiming = false;
});

/** The panel as its route renders it, inside the Activity boundary a client navigation toggles. */
function Route({ mode }: { mode: 'visible' | 'hidden' }) {
  return (
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion="never">
        <Activity mode={mode}>
          <SymbolicPanel />
        </Activity>
      </MotionConfig>
    </LazyMotion>
  );
}

describe('SymbolicPanel copy feedback under Activity with real motion', () => {
  it('drops the copied check during the hidden render, so it does not fade out on show', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { rerender } = renderWithIntl(<Route mode="visible" />);
    fireEvent.click(screen.getByRole('button', { name: 'Calculate d/dx' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Show Steps' }, { timeout: 5000 }));
    const copy = await screen.findByRole(
      'button',
      { name: 'Copy final answer to clipboard' },
      { timeout: 5000 },
    );
    await act(async () => {
      fireEvent.click(copy);
    });
    // mode="wait": the copy icon's exit (0.15 s) runs to its end before the check mounts.
    for (const at of [1_000, 2_000, 3_000]) {
      await act(async () => {
        processFrame(at);
      });
    }
    expect(copy.querySelector('.text-green-500')).not.toBeNull();

    await act(async () => {
      rerender(<Route mode="hidden" />);
    });
    // getByRole skips the display:none subtree of the hidden render, so this reads the button the test held.
    expect(copy.querySelector('.text-green-500')).toBeNull();
    await act(async () => {
      rerender(<Route mode="visible" />);
    });

    expect(
      screen
        .getByRole('button', { name: 'Copy final answer to clipboard' })
        .querySelector('.text-green-500'),
    ).toBeNull();
  });
});
