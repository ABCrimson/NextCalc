import { render } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ActivityCalendar } from './activity-calendar';

// The calendar keys days in the viewer's local zone. At 20:00 on 16 Nov in Los
// Angeles it is already 17 Nov in UTC, so a UTC key would pick the wrong cell.
beforeAll(() => {
  vi.stubEnv('TZ', 'America/Los_Angeles');
});

afterEach(() => {
  vi.useRealTimers();
});

afterAll(() => {
  vi.unstubAllEnvs();
});

describe('ActivityCalendar', () => {
  it('places today in range under the viewer local day, not the UTC day', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-16T20:00:00'));
    expect(new Date().toISOString()).toBe('2026-11-17T04:00:00.000Z');

    const { container } = render(<ActivityCalendar data={[{ date: '2026-11-16', count: 3 }]} />);
    const labelled = [...container.querySelectorAll('rect[aria-label]')];
    const labels = labelled.map((r) => r.getAttribute('aria-label'));
    expect(labels).toContain('Nov 16, 2026: 3 contributions');
    expect(labels.some((l) => l?.startsWith('Nov 17, 2026'))).toBe(false);
    // Today is the last in-range cell.
    expect(labels.at(-1)).toBe('Nov 16, 2026: 3 contributions');
    expect(labelled).toHaveLength(52 * 7 - 5);
  });

  it('gives every in-range cell a theme-paired fill and the outline stroke', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-16T20:00:00'));
    const { container } = render(<ActivityCalendar data={[]} />);
    const cell = container.querySelector('rect[aria-label]');
    expect(cell?.getAttribute('class')).toMatch(/fill-\[oklch\(0\.93_0\.01_264\)\]/);
    expect(cell?.getAttribute('class')).toMatch(/dark:fill-\[oklch\(0\.25_0\.01_264\)\]/);
    expect(cell?.getAttribute('class')).toMatch(/dark:stroke-/);
    expect(container.innerHTML).not.toMatch(/fill="oklch/);
  });
});
