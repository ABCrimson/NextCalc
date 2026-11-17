import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSettingsStore } from '@/lib/stores/settings-store';
import type { HistoryEntry } from '@/types/calculator';
import { History } from './history';

const intl = vi.hoisted(() => ({ locale: 'en' }));

// The shared setup mock pins the locale to 'en'; this file switches it per test.
vi.mock('next-intl', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next-intl')>()),
  useLocale: () => intl.locale,
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key}:${JSON.stringify(values)}` : key,
  useFormatter: () => ({ dateTime: () => '12:00' }),
}));

beforeEach(() => {
  intl.locale = 'en';
  useSettingsStore.setState({ thousandsSeparator: false });
});

const entries: HistoryEntry[] = [0, 1, 2].map((i) => ({
  id: `h${i}`,
  expression: `${i}+1`,
  result: String(i + 1),
  timestamp: new Date(2026, 0, 1, 12, i).toISOString(),
})) as unknown as HistoryEntry[];

describe('History', () => {
  it('tags each virtual row with its index for measurement', () => {
    render(<History entries={entries} />);
    const rows = screen.getAllByRole('listitem');
    expect(rows.map((row) => row.getAttribute('data-index'))).toEqual(['0', '1', '2']);
  });

  it('groups an entry result by the active locale', () => {
    useSettingsStore.setState({ thousandsSeparator: true });
    intl.locale = 'de';
    const entry = {
      id: 'big',
      expression: 'x',
      result: '1234567.5',
      timestamp: new Date(2026, 0, 1).toISOString(),
    } as unknown as HistoryEntry;
    render(<History entries={[entry]} />);
    expect(screen.getByText('= 1.234.567,5')).toBeTruthy();
  });

  it('labels the list and heading through translated keys', () => {
    render(<History entries={entries} />);
    expect(screen.getByRole('list', { name: 'historyLabel' })).toBeTruthy();
    expect(screen.getByText('historyCount:{"count":3}')).toBeTruthy();
  });
});
