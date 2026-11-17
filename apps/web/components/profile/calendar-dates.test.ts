import { describe, expect, it } from 'vitest';
import { buildCalendarGrid, parseCalendarDate, toLocalDateKey } from './calendar-dates';

// Local-time constructors keep these assertions valid under any TZ
// (run the file with TZ=Asia/Tokyo and TZ=America/Los_Angeles as well).
describe('toLocalDateKey / parseCalendarDate', () => {
  it('round-trips a calendar day at local midnight', () => {
    const d = new Date(2026, 10, 16); // Mon 16 Nov 2026, local midnight
    expect(toLocalDateKey(d)).toBe('2026-11-16');
    expect(toLocalDateKey(parseCalendarDate('2026-11-16'))).toBe('2026-11-16');
    expect(parseCalendarDate('2026-11-16T23:59:59Z').getDate()).toBe(16);
  });
});

describe('buildCalendarGrid', () => {
  const weeks = 52;

  it.each([
    ['Sunday', new Date(2026, 10, 15)],
    ['Monday', new Date(2026, 10, 16)],
    ['Wednesday', new Date(2026, 10, 18)],
    ['Saturday', new Date(2026, 10, 21)],
  ])('includes today as an in-range cell on a %s', (_name, today) => {
    const grid = buildCalendarGrid([], today, weeks);
    const key = toLocalDateKey(today);
    const cells = grid.flat();
    const todayCell = cells.find((c) => c.dateStr === key);
    expect(todayCell?.inRange).toBe(true);
    const lastInRange = cells.filter((c) => c.inRange).at(-1);
    expect(lastInRange?.dateStr).toBe(key);
    expect(grid).toHaveLength(weeks);
    expect(grid[0]?.[0] && new Date(`${grid[0][0].dateStr}T00:00:00`).getDay()).toBe(0);
  });

  it('places a count on its own local day, not the neighbouring one', () => {
    const today = new Date(2026, 10, 16);
    const grid = buildCalendarGrid(
      [
        { date: '2026-11-16', count: 7 },
        { date: '2026-11-15', count: 3 },
      ],
      today,
      weeks,
    );
    const byKey = new Map(grid.flat().map((c) => [c.dateStr, c.count]));
    expect(byKey.get('2026-11-16')).toBe(7);
    expect(byKey.get('2026-11-15')).toBe(3);
    expect(byKey.get('2026-11-17')).toBe(0);
  });

  it('has unique, strictly consecutive day keys', () => {
    const grid = buildCalendarGrid([], new Date(2026, 2, 8), weeks); // spans DST changes in some zones
    const keys = grid.flat().map((c) => c.dateStr);
    expect(new Set(keys).size).toBe(weeks * 7);
    for (let i = 1; i < keys.length; i++) {
      const prev = parseCalendarDate(keys[i - 1] as string);
      const next = parseCalendarDate(keys[i] as string);
      expect(new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() + 1).getTime()).toBe(
        next.getTime(),
      );
    }
  });
});
