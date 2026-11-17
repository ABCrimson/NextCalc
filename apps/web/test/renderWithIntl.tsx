import { type RenderOptions, type RenderResult, render } from '@testing-library/react';
import {
  type AbstractIntlMessages,
  type IntlError,
  IntlErrorCode,
  type Locale,
  NextIntlClientProvider,
} from 'next-intl';
import type { ReactElement, ReactNode } from 'react';
import en from '@/messages/en.json';

export interface RenderWithIntlOptions extends Omit<RenderOptions, 'wrapper'> {
  /** Locale passed to the provider. Defaults to `en`. */
  locale?: Locale;
  /** Message catalogue. Defaults to the shipped `messages/en.json`. */
  messages?: AbstractIntlMessages;
}

/**
 * Throws on every next-intl error, so a missing or misnamed key, or a message
 * whose ICU arguments do not match the call, fails the test instead of
 * rendering the raw key.
 */
function throwOnIntlError(error: IntlError): never {
  if (error.code === IntlErrorCode.MISSING_MESSAGE) {
    throw new Error(`Missing message: ${error.originalMessage ?? error.message}`);
  }
  throw error;
}

/**
 * Renders `ui` inside the real `NextIntlClientProvider` with the shipped
 * message catalogue.
 *
 * `vitest.setup.ts` mocks `next-intl` globally so `useTranslations` echoes the
 * key. A test that uses this helper must lift that mock with
 * `vi.unmock('next-intl')` at the top of the file, otherwise the component
 * still receives the echoing mock. `rerender` keeps the same provider.
 */
export function renderWithIntl(
  ui: ReactElement,
  { locale = 'en', messages = en, ...options }: RenderWithIntlOptions = {},
): RenderResult {
  const withIntl = (node: ReactNode) => (
    <NextIntlClientProvider
      locale={locale}
      messages={messages}
      timeZone="UTC"
      onError={throwOnIntlError}
    >
      {node}
    </NextIntlClientProvider>
  );
  const result = render(withIntl(ui), options);
  return { ...result, rerender: (next: ReactNode) => result.rerender(withIntl(next)) };
}
