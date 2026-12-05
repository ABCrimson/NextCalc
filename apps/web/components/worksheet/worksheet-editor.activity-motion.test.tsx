/**
 * The mobile add-cell menu under Activity with the real motion library: a hide closes the menu, and its pills
 * leave the DOM in the hidden render instead of fading out when the page is shown again.
 */

import { act, fireEvent, render, screen } from '@testing-library/react';
import { domAnimation, LazyMotion, MotionConfig, MotionGlobalConfig } from 'motion/react';
import { Activity, type ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useWorksheetStore } from '@/lib/stores/worksheet-store';
import { WorksheetEditor } from './worksheet-editor';

// test/setup.ts replaces motion/react with a stub whose AnimatePresence passes its children through; this file
// runs the real library, so AnimatePresence keeps an exiting child until its exit animation completes.
vi.unmock('motion/react');
vi.mock('@/lib/actions/worksheet', () => ({
  setWorksheetVisibility: vi.fn(),
}));
vi.mock('./cell', () => ({ WorksheetCell: () => <div data-testid="cell" /> }));
vi.mock('./collab-bar', () => ({ CollabBar: () => null }));

// On a manual clock Motion runs every animation in JS and advances it only when a test drives a frame
// (motion-dom 15.0.1 animation/waapi/supports/waapi.mjs:18-24), so no exit can finish on its own here.
beforeEach(() => {
  MotionGlobalConfig.useManualTiming = true;
  useWorksheetStore.getState().resetWorksheet();
  useWorksheetStore.setState({ worksheetId: 'ws-1', version: 1, visibility: 'PRIVATE' });
});

afterEach(() => {
  MotionGlobalConfig.useManualTiming = false;
});

const editor = (mode: 'visible' | 'hidden'): ReactElement => (
  <LazyMotion features={domAnimation}>
    <MotionConfig reducedMotion="never">
      <Activity mode={mode}>
        <WorksheetEditor />
      </Activity>
    </MotionConfig>
  </LazyMotion>
);

describe('WorksheetEditor add-cell menu under Activity with real motion', () => {
  it('drops the add-cell pills during the hidden render, so none fades out on show', () => {
    const { rerender } = render(editor('visible'));
    fireEvent.click(screen.getByRole('button', { name: 'Open add-cell menu' }));
    expect(document.querySelector('[aria-label="Add Math"]')).not.toBeNull();

    act(() => {
      rerender(editor('hidden'));
    });
    expect(document.querySelector('[aria-label="Add Math"]')).toBeNull();
    act(() => {
      rerender(editor('visible'));
    });

    expect(document.querySelector('[aria-label="Add Math"]')).toBeNull();
    expect(screen.getByRole('button', { name: 'Open add-cell menu' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });
});
