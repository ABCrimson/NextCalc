import { act, render } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { trackListeners } from '@/test/activity-kit';

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string, values?: Record<string, string>) =>
    values ? `${key}:${Object.values(values).join(',')}` : key,
}));

import { ThemeToggle } from './theme-toggle';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ThemeToggle under Activity (E9 A2 row 32)', () => {
  it('releases what it started when hidden under Activity', () => {
    const listeners = trackListeners(document);
    const toggle = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <ThemeToggle />
      </Activity>
    );
    const { rerender } = render(toggle('visible'));
    expect(listeners.count('keydown')).toBe(1);

    act(() => {
      rerender(toggle('hidden'));
    });

    expect(listeners.count('keydown')).toBe(0);
  });
});
