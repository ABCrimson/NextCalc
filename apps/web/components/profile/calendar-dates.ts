/**
 * Calendar-date helpers for the profile charts.
 *
 * API dates arrive as `YYYY-MM-DD` (optionally followed by a time). The API
 * keys activity by calendar day in the time zone the client sends with the
 * profile query, so cells must use the same local-day keys: each helper builds
 * and reads dates with local getters only, and `toISOString()` (UTC) is never
 * used for keys or labels.
 */

/** Local-time `YYYY-MM-DD` key for a Date. */
export function toLocalDateKey(date: Date): string {
  const y = String(date.getFullYear()).padStart(4, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Parses the `YYYY-MM-DD` prefix of an API date as local midnight of that calendar day. */
export function parseCalendarDate(value: string): Date {
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

export interface CalendarCell {
  dateStr: string;
  count: number;
  inRange: boolean;
  month: number;
}

/**
 * Builds `weeks` Sunday-first columns of 7 days that end with the week
 * containing `today`. Days after `today` are marked `inRange: false`.
 */
export function buildCalendarGrid(
  data: ReadonlyArray<{ date: string; count: number }>,
  today: Date,
  weeks: number,
): CalendarCell[][] {
  const countMap = new Map<string, number>();
  for (const entry of data) {
    countMap.set(entry.date.slice(0, 10), entry.count);
  }

  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const startDate = new Date(
    todayStart.getFullYear(),
    todayStart.getMonth(),
    todayStart.getDate() - todayStart.getDay() - (weeks - 1) * 7,
  );

  const grid: CalendarCell[][] = [];
  for (let w = 0; w < weeks; w++) {
    const week: CalendarCell[] = [];
    for (let d = 0; d < 7; d++) {
      const date = new Date(
        startDate.getFullYear(),
        startDate.getMonth(),
        startDate.getDate() + w * 7 + d,
      );
      const dateStr = toLocalDateKey(date);
      week.push({
        dateStr,
        count: countMap.get(dateStr) ?? 0,
        inRange: date <= todayStart,
        month: date.getMonth(),
      });
    }
    grid.push(week);
  }
  return grid;
}
