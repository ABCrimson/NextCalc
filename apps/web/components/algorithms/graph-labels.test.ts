import { describe, expect, it } from 'vitest';
import { nextFreeLabel, spreadsheetLabel } from './graph-labels';

describe('spreadsheetLabel', () => {
  it('matches spreadsheet column names', () => {
    expect([0, 1, 25, 26, 27, 51, 52, 701, 702].map(spreadsheetLabel)).toEqual([
      'A',
      'B',
      'Z',
      'AA',
      'AB',
      'AZ',
      'BA',
      'ZZ',
      'AAA',
    ]);
  });

  it('never yields punctuation and is injective over the first 2,000 indices', () => {
    const labels = Array.from({ length: 2000 }, (_, i) => spreadsheetLabel(i));
    expect(labels.every((l) => /^[A-Z]+$/.test(l))).toBe(true);
    expect(new Set(labels).size).toBe(2000);
  });

  it('rejects negative and fractional indices', () => {
    expect(() => spreadsheetLabel(-1)).toThrow(RangeError);
    expect(() => spreadsheetLabel(1.5)).toThrow(RangeError);
  });
});

describe('nextFreeLabel', () => {
  it('fills the first gap', () => {
    expect(nextFreeLabel(['A', 'C', 'D'])).toBe('B');
  });

  it('continues past Z without punctuation', () => {
    const az = Array.from({ length: 26 }, (_, i) => spreadsheetLabel(i));
    expect(nextFreeLabel(az)).toBe('AA');
  });
});
