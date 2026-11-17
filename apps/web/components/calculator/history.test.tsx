import type { HistoryEntry } from '@nextcalc/types';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { History } from './history';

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
});
