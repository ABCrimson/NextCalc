import type { AbstractIntlMessages } from 'next-intl';

function isMessageTree(value: unknown): value is AbstractIntlMessages {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Deep-merge a locale's messages over the English baseline. Every key present
 * in `locale` wins; a key missing from `locale` falls back to `base`, so an
 * untranslated string renders in English instead of as a missing-message error.
 */
export function mergeMessages(
  base: AbstractIntlMessages,
  locale: AbstractIntlMessages,
): AbstractIntlMessages {
  const merged: AbstractIntlMessages = { ...base };
  for (const [key, value] of Object.entries(locale)) {
    const fallback = merged[key];
    merged[key] =
      isMessageTree(value) && isMessageTree(fallback) ? mergeMessages(fallback, value) : value;
  }
  return merged;
}
