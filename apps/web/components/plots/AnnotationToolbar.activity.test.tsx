import { act, render } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { trackListeners } from '@/test/activity-kit';
import { AnnotationToolbar } from './AnnotationToolbar';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('AnnotationToolbar under Activity (E9 A2 row 21)', () => {
  it('releases what it started when hidden under Activity', () => {
    const listeners = trackListeners(window);
    const toolbar = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <AnnotationToolbar
          mode="placing-arrow-tail"
          onModeChange={vi.fn()}
          onClearAll={vi.fn()}
          annotationCount={2}
        />
      </Activity>
    );
    const { rerender } = render(toolbar('visible'));
    expect(listeners.count('keydown')).toBe(1);

    act(() => {
      rerender(toolbar('hidden'));
    });

    expect(listeners.count('keydown')).toBe(0);
  });
});
