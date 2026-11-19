/**
 * The line namespace (spec 4.4). useLineTranslator is useTranslations('line') for keys built at runtime
 * from engine lists: global.d.ts types next-intl's keys from messages/en.json, which a runtime key cannot
 * satisfy, so each key is narrowed against the loaded line catalogue first, as useWitnessTranslator does;
 * an unknown key comes back unchanged. The lists below are what test/i18n/line-keys.test.ts iterates.
 */
import {
  type MessageKeys,
  type Messages,
  type NestedKeyOf,
  useMessages,
  useTranslations,
} from 'next-intl';
import { useCallback } from 'react';

export type LineTranslator = (
  key: string,
  values?: Readonly<Record<string, string | number>>,
) => string;

type LineMessageKey = MessageKeys<Messages['line'], NestedKeyOf<Messages['line']>>;

function isLineMessageKey(lineMessages: unknown, key: string): key is LineMessageKey {
  let node = lineMessages;
  for (const segment of key.split('.')) {
    if (typeof node !== 'object' || node === null || !Object.hasOwn(node, segment)) return false;
    node = Reflect.get(node, segment);
  }
  return typeof node === 'string';
}

/** useTranslations('line') narrowed for runtime keys, the useWitnessTranslator pattern (use-witness-translator.ts:18-35). */
export function useLineTranslator(): LineTranslator {
  const t = useTranslations('line');
  const lineMessages = useMessages().line;
  return useCallback<LineTranslator>(
    (key, values) => (isLineMessageKey(lineMessages, key) ? t(key, values) : key),
    [t, lineMessages],
  );
}

/** The try-chips of spec 4.3, the same in every locale; chip n is labelled by line.tryChips.<n>.label. */
export const TRY_CHIP_INPUTS = ['x^3 - 3x^2 + 2x', 'sin(30)', 'x(x-1) ?= x^2 - x'] as const; // tryChips.1..3 (spec 4.3 Empty)
/** How many try-chips the Line shows: the third needs the check view, which is S4's (spec 3.9.2 row 23). */
export const TRY_CHIPS_SHOWN = 2;

/** Every line key that no runtime list produces, relative to the namespace. */
export const LINE_EXTRA_KEYS: readonly string[] = [
  'input.label',
  'input.placeholder',
  'example',
  'readAs',
  'withheld.summary',
  'withheld.report',
  'status.checking',
  'status.settled',
  'angle.rad',
  'angle.deg',
  'graph.showValues',
  'graph.hideValues',
];
