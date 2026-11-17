/**
 * User Settings Store
 *
 * Zustand store for user preferences that need to be reactive across
 * components (e.g. the calculator display reads `thousandsSeparator` to format
 * results). Persisted to localStorage under "nextcalc-user-settings-store".
 *
 * The theme lives in the `theme` cookie, written only by `setTheme` in
 * `lib/theme.ts`, and the
 * calculator's angle and compute modes live in the calculator store. This
 * store is for the remaining preferences consumed by other components at
 * render time.
 */

import { create } from 'zustand';
import { devtools, persist } from 'zustand/middleware';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface UserSettingsState {
  /** Format numeric results with locale-appropriate thousands separators. */
  readonly thousandsSeparator: boolean;
}

interface UserSettingsActions {
  setThousandsSeparator: (enabled: boolean) => void;
}

type UserSettingsStore = UserSettingsState & UserSettingsActions;

// ---------------------------------------------------------------------------
// Persistence
// ---------------------------------------------------------------------------

/** Version of the stored envelope; bump it with a `migrate` step. */
const SETTINGS_STORAGE_VERSION = 1;

const DEFAULT_SETTINGS: UserSettingsState = { thousandsSeparator: false };

/**
 * Upgrades an envelope written at an older version. Version 0 (written
 * before versioning) has today's shape: a boolean `thousandsSeparator` is
 * kept. Anything else yields the defaults.
 */
function migrateSettings(persisted: unknown, fromVersion: number): UserSettingsState {
  if (fromVersion !== 0 || typeof persisted !== 'object' || persisted === null) {
    return DEFAULT_SETTINGS;
  }
  const { thousandsSeparator }: { thousandsSeparator?: unknown } = persisted;
  return typeof thousandsSeparator === 'boolean' ? { thousandsSeparator } : DEFAULT_SETTINGS;
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

export const useSettingsStore = create<UserSettingsStore>()(
  devtools(
    persist(
      (set) => ({
        ...DEFAULT_SETTINGS,

        setThousandsSeparator: (enabled: boolean) => {
          set({ thousandsSeparator: enabled }, false, 'setThousandsSeparator');
        },
      }),
      {
        name: 'nextcalc-user-settings-store',
        partialize: (store): UserSettingsState => ({
          thousandsSeparator: store.thousandsSeparator,
        }),
        version: SETTINGS_STORAGE_VERSION,
        migrate: migrateSettings,
      },
    ),
    {
      name: 'settings-store',
      enabled: process.env.NODE_ENV === 'development',
    },
  ),
);

// ---------------------------------------------------------------------------
// Selector hooks (prevents unnecessary re-renders)
// ---------------------------------------------------------------------------

export const useThousandsSeparator = (): boolean => useSettingsStore((s) => s.thousandsSeparator);

export const useSetThousandsSeparator = (): ((enabled: boolean) => void) =>
  useSettingsStore((s) => s.setThousandsSeparator);

// ---------------------------------------------------------------------------
// Formatting utility
// ---------------------------------------------------------------------------

/** A plain decimal literal: optional minus, digits, optional fraction. */
const DECIMAL_LITERAL = /^-?\d+(\.\d+)?$/;

/** Narrows a string to the decimal-literal form `Intl.NumberFormat#format` reads exactly. */
function isDecimalLiteral(value: string): value is `${number}` {
  return DECIMAL_LITERAL.test(value);
}

const DEFAULT_GROUPING_LOCALE = 'en-US';

const groupingFormatters = new Map<string, Intl.NumberFormat>();

/** One grouping formatter per locale; building a formatter is the costly part. */
function groupingFormatter(locale: string): Intl.NumberFormat {
  let formatter = groupingFormatters.get(locale);
  if (formatter === undefined) {
    // 100 is the largest fraction-digit count Intl accepts, so no digit of the
    // input is rounded away.
    formatter = new Intl.NumberFormat(locale, { useGrouping: true, maximumFractionDigits: 100 });
    groupingFormatters.set(locale, formatter);
  }
  return formatter;
}

/**
 * Format a calculator result string with locale-appropriate thousands
 * separators when enabled.
 *
 * Handles:
 * - Plain integers of any length: "12345678901234567890" -> "12,345,678,901,234,567,890"
 * - Decimals: "1234567.89" -> "1,234,567.89"
 * - Negative numbers: "-1234567" -> "-1,234,567"
 * - Finite `number` values
 * - Scientific notation, Infinity/NaN and any other string (symbolic results,
 *   expressions): returned as-is
 *
 * Decimal strings go to `Intl.NumberFormat#format` as strings, which formats
 * them digit for digit (no conversion through a 64-bit float), so bigint and
 * exact-mode results keep every digit. Grouping follows the locale (commas
 * in en-US, dots in de-DE, narrow spaces in fr-FR, and so on). Callers pass the
 * app locale (`useLocale()`); without one the grouping is en-US, the same on the
 * server and the client, never the browser language.
 */
export function formatResultWithSeparators(
  value: string | number | null,
  enabled: boolean,
  locale: string = DEFAULT_GROUPING_LOCALE,
): string {
  if (value === null) return '';
  const str = String(value);

  if (!enabled) return str;

  let formattable: number | `${number}`;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || /[eE]/.test(str)) return str;
    formattable = value;
  } else if (isDecimalLiteral(value)) {
    formattable = value;
  } else {
    return str;
  }

  try {
    return groupingFormatter(locale).format(formattable);
  } catch {
    // If Intl fails for any reason, fall back to the raw string
    return str;
  }
}
