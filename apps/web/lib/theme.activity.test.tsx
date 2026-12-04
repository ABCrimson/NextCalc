import { act, render } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { everyWatchReleased, watchedQueries } from '@/test/activity-kit';
import { useTheme } from './theme';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Wraps MutationObserver so that each instance records whether it was disconnected. */
function recordMutationObservers() {
  const records: Array<{ disconnected: boolean }> = [];
  vi.stubGlobal(
    'MutationObserver',
    class extends MutationObserver {
      private readonly record = { disconnected: false };
      constructor(callback: MutationCallback) {
        super(callback);
        records.push(this.record);
      }
      override disconnect() {
        this.record.disconnected = true;
        super.disconnect();
      }
    },
  );
  return records;
}

/** Subscribes to the theme store, as the theme toggle does. */
function Probe() {
  return <output>{useTheme()}</output>;
}

describe('useTheme under Activity (E9 A2 row 41)', () => {
  it('releases what it started when hidden under Activity', () => {
    const observers = recordMutationObservers();
    const probe = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <Probe />
      </Activity>
    );
    const { rerender } = render(probe('visible'));
    expect(watchedQueries()).toHaveLength(1);
    expect(observers).toHaveLength(1);

    act(() => {
      rerender(probe('hidden'));
    });

    expect(everyWatchReleased()).toBe(true);
    expect(observers.filter((observer) => !observer.disconnected)).toHaveLength(0);
  });
});
