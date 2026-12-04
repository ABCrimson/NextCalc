import { NextIntlClientProvider } from 'next-intl';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import de from '@/messages/de.json';
import en from '@/messages/en.json';
import { renderWithIntl } from '@/test/renderWithIntl';
import { UpdatedLabel } from './updated-label';

vi.unmock('next-intl');

const NINE = '2026-11-19T09:00:00.000Z';

describe('UpdatedLabel', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-19T12:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reads the browser clock after mount', () => {
    const { container } = renderWithIntl(<UpdatedLabel date={NINE} />);
    expect(container.textContent).toBe('Updated 3 hours ago');
  });

  it('renders the absolute date on the server', () => {
    const html = renderToString(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <UpdatedLabel date={NINE} />
      </NextIntlClientProvider>,
    );
    expect(html).toBe('Updated Nov 19, 2026');
  });

  it('uses the locale message', () => {
    const { container } = renderWithIntl(<UpdatedLabel date={NINE} />, {
      locale: 'de',
      messages: de,
    });
    expect(container.textContent?.startsWith('Aktualisiert')).toBe(true);
  });

  it('renders nothing for an instant the Date constructor cannot parse', () => {
    const { container } = renderWithIntl(<UpdatedLabel date="not a date" />);
    expect(container.textContent).toBe('');
  });
});
