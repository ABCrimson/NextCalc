import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { type Locale, routing } from '@/i18n/routing';

/**
 * Awaits a `[locale]` route's params and returns the segment as a routing `Locale`.
 * An unknown segment renders the 404 page; `hasLocale` narrows the type, so pages
 * and `generateMetadata` pass a `Locale` to next-intl without a cast.
 */
export async function localeFromParams(params: Promise<{ locale: string }>): Promise<Locale> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  return locale;
}
