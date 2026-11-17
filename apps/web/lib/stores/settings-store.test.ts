/**
 * formatResultWithSeparators: grouping must never change a digit.
 * Settings persistence: the versioned envelope and its migration.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { formatResultWithSeparators, useSettingsStore } from './settings-store';

describe('formatResultWithSeparators', () => {
  it.each([
    ['1000000', '1,000,000'],
    ['1234567.89', '1,234,567.89'],
    ['-1234567', '-1,234,567'],
    // 20 digits: beyond Number's 2^53 integer range, every digit survives
    ['12345678901234567890', '12,345,678,901,234,567,890'],
    ['-98765432109876543210', '-98,765,432,109,876,543,210'],
    // 21 significant digits with a fraction
    ['1234567890.12345678901', '1,234,567,890.12345678901'],
  ])('groups %s exactly as %s (en-US)', (input, expected) => {
    expect(formatResultWithSeparators(input, true, 'en-US')).toBe(expected);
  });

  it('formats a bigint result value exactly', () => {
    expect(formatResultWithSeparators(String(2n ** 70n), true, 'en-US')).toBe(
      '1,180,591,620,717,411,303,424',
    );
  });

  it('formats finite numbers', () => {
    expect(formatResultWithSeparators(1234.5, true, 'en-US')).toBe('1,234.5');
  });

  it('uses the locale grouping', () => {
    expect(formatResultWithSeparators('12345678901234567890', true, 'de-DE')).toBe(
      '12.345.678.901.234.567.890',
    );
  });

  it.each(['Error', 'Calculating...', '1.23e+25', 'Infinity', 'NaN', '2*x', '0x1F', ' 12', ''])(
    'returns %j unchanged',
    (input) => {
      expect(formatResultWithSeparators(input, true, 'en-US')).toBe(input);
    },
  );

  it('returns the raw string when separators are off', () => {
    expect(formatResultWithSeparators('12345678901234567890', false, 'en-US')).toBe(
      '12345678901234567890',
    );
  });
});

describe('settings persistence', () => {
  const STORAGE_KEY = 'nextcalc-user-settings-store';

  beforeEach(() => {
    localStorage.clear();
    useSettingsStore.setState({ thousandsSeparator: false });
  });

  it('writes the settings in an envelope at version 1', () => {
    useSettingsStore.getState().setThousandsSeparator(true);

    const envelope = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    expect(envelope).toEqual({ state: { thousandsSeparator: true }, version: 1 });
  });

  it('migrates a version-0 envelope with a boolean thousandsSeparator', async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ state: { thousandsSeparator: true }, version: 0 }),
    );

    await useSettingsStore.persist.rehydrate();

    expect(useSettingsStore.getState().thousandsSeparator).toBe(true);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null').version).toBe(1);
  });

  it('falls back to the default for a version-0 envelope with a malformed value', async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ state: { thousandsSeparator: 'yes' }, version: 0 }),
    );

    await useSettingsStore.persist.rehydrate();

    expect(useSettingsStore.getState().thousandsSeparator).toBe(false);
  });
});
