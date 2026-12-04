import { act, render } from '@testing-library/react';
import { Activity } from 'react';
import { describe, expect, it } from 'vitest';
import { everyWatchReleased, watchedQueries } from '@/test/activity-kit';
import { useReducedMotion } from './use-reduced-motion';

/** Subscribes to the reduced-motion store, as the share button and the variable sliders do. */
function Probe() {
  return <output>{String(useReducedMotion())}</output>;
}

describe('useReducedMotion under Activity (E9 A2 row 37)', () => {
  it('releases what it started when hidden under Activity', () => {
    const probe = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <Probe />
      </Activity>
    );
    const { rerender } = render(probe('visible'));
    expect(watchedQueries()).toHaveLength(1);
    expect(everyWatchReleased()).toBe(false);

    act(() => {
      rerender(probe('hidden'));
    });

    expect(everyWatchReleased()).toBe(true);
  });
});
