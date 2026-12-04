import { act } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { trackListeners } from '@/test/activity-kit';
import { renderWithIntl } from '@/test/renderWithIntl';
import { Keyboard } from './keyboard';

vi.unmock('next-intl');

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Keyboard under Activity (E9 A2 row 15)', () => {
  it('releases what it started when hidden under Activity', () => {
    const listeners = trackListeners(document);
    const keypad = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <Keyboard onInput={vi.fn()} angleMode="deg" memory={2} />
      </Activity>
    );
    const { rerender } = renderWithIntl(keypad('visible'));
    expect(listeners.count('keydown')).toBe(1);

    act(() => {
      rerender(keypad('hidden'));
    });

    expect(listeners.count('keydown')).toBe(0);
  });
});
