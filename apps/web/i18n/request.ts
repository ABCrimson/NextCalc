import { hasLocale } from 'next-intl';
import { getRequestConfig } from 'next-intl/server';
import { mergeMessages } from './merge-messages';
import { routing } from './routing';

const messageImports = {
  en: () => import('../messages/en.json'),
  ru: () => import('../messages/ru.json'),
  es: () => import('../messages/es.json'),
  uk: () => import('../messages/uk.json'),
  de: () => import('../messages/de.json'),
  fr: () => import('../messages/fr.json'),
  ja: () => import('../messages/ja.json'),
  zh: () => import('../messages/zh.json'),
} as const;

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  // hasLocale() narrows to the Locale union without a cast (v4 type guard).
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;

  // English is the baseline: a key missing from a locale file renders in
  // English instead of surfacing a missing-message error.
  const english = (await messageImports.en()).default;
  const messages =
    locale === 'en' ? english : mergeMessages(english, (await messageImports[locale]()).default);

  return {
    locale,
    messages,
    // Format dates in one fixed zone so server rendering does not depend on
    // the host's local zone; the same value reaches the client provider.
    timeZone: 'UTC',
    // No `now`: this config is evaluated in every render pass, the build
    // prerender of metadata included, where a clock read fails the build (R4).
    // Relative times are a client concern: lib/time/use-now.ts and
    // components/ui/relative-time.tsx read the browser's clock after hydration.
  };
});
