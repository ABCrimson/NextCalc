/**
 * formatResultWithSeparators: the grouping follows the locale the caller passes,
 * never the browser language, and one formatter serves each locale.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatResultWithSeparators } from './settings-store';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('formatResultWithSeparators locale', () => {
  it('does not read the browser language', () => {
    vi.stubGlobal('navigator', { language: 'de-DE' });
    expect(formatResultWithSeparators('1234567.5', true)).toBe('1,234,567.5');
    expect(formatResultWithSeparators('1234567.5', true, 'de')).toBe('1.234.567,5');
  });

  it('builds one Intl.NumberFormat per locale', () => {
    const construct = vi.spyOn(Intl, 'NumberFormat');
    formatResultWithSeparators('1000', true, 'fr-CA');
    formatResultWithSeparators('2000', true, 'fr-CA');
    formatResultWithSeparators('3000', true, 'fr-CA');
    expect(construct).toHaveBeenCalledTimes(1);
  });
});
