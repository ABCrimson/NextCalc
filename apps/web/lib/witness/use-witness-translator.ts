/**
 * useTranslations('witness') as a WitnessTranslator. global.d.ts types next-intl's keys against
 * messages/en.json, and receipt keys are built at runtime from engine ids, so each key is narrowed
 * against the loaded witness catalogue first (as solver-panel.tsx does for solver.stepRules); an
 * unknown key comes back unchanged and unreported (next-intl itself would render `witness.<key>` and
 * report it through onError).
 */
import {
  type MessageKeys,
  type Messages,
  type NestedKeyOf,
  useMessages,
  useTranslations,
} from 'next-intl';
import { useCallback } from 'react';
import type { WitnessTranslator } from './messages';

type WitnessMessageKey = MessageKeys<Messages['witness'], NestedKeyOf<Messages['witness']>>;

function isWitnessMessageKey(witnessMessages: unknown, key: string): key is WitnessMessageKey {
  let node = witnessMessages;
  for (const segment of key.split('.')) {
    if (typeof node !== 'object' || node === null || !Object.hasOwn(node, segment)) return false;
    node = Reflect.get(node, segment);
  }
  return typeof node === 'string';
}

export function useWitnessTranslator(): WitnessTranslator {
  const t = useTranslations('witness');
  const witnessMessages = useMessages().witness;
  return useCallback<WitnessTranslator>(
    (key, values) => (isWitnessMessageKey(witnessMessages, key) ? t(key, values) : key),
    [t, witnessMessages],
  );
}
