import type { routing } from '@/i18n/routing';
import type messages from './messages/en.json';

/**
 * Types next-intl's `useTranslations`/`getTranslations` keys against the English
 * catalogue and narrows `Locale` to the routing locales, so a mistyped message key
 * or locale fails `tsc`.
 */
declare module 'next-intl' {
  interface AppConfig {
    Locale: (typeof routing.locales)[number];
    Messages: typeof messages;
  }
}
