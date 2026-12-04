import { NextIntlClientProvider } from 'next-intl';
import { act } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NOW_TICK_MS } from '@/lib/time/use-now';
import en from '@/messages/en.json';
import { renderWithIntl } from '@/test/renderWithIntl';
import { RelativeTime } from './relative-time';

vi.unmock('next-intl');

const NOON = '2026-11-19T12:00:00.000Z';
const NINE = '2026-11-19T09:00:00.000Z';

function timeOf(container: HTMLElement): HTMLTimeElement {
  const time = container.querySelector('time');
  if (time === null) throw new Error('no <time> rendered');
  return time;
}

describe('RelativeTime', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOON));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders the relative form with the ISO dateTime and the absolute title', () => {
    const { container } = renderWithIntl(<RelativeTime date={NINE} />);
    const time = timeOf(container);
    expect(time.textContent).toBe('3 hours ago');
    expect(time.getAttribute('datetime')).toBe(NINE);
    expect(time.getAttribute('title')).toBe('Nov 19, 2026');
  });

  it('passes the narrow style through', () => {
    const long = timeOf(renderWithIntl(<RelativeTime date={NINE} />).container).textContent;
    const narrow = timeOf(
      renderWithIntl(<RelativeTime date={NINE} style="narrow" />).container,
    ).textContent;
    expect(narrow).not.toBe(long);
  });

  it('lets a title prop replace the absolute title', () => {
    const { container } = renderWithIntl(<RelativeTime date={NINE} title="Thursday at 9" />);
    expect(timeOf(container).getAttribute('title')).toBe('Thursday at 9');
  });

  it('updates the text on the next tick', async () => {
    const { container } = renderWithIntl(<RelativeTime date="2026-11-19T11:59:30.000Z" />);
    const before = timeOf(container).textContent;
    await act(async () => {
      vi.advanceTimersByTime(NOW_TICK_MS);
    });
    expect(timeOf(container).textContent).not.toBe(before);
  });

  it('renders the absolute date on the server', () => {
    const html = renderToString(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <RelativeTime date={NINE} />
      </NextIntlClientProvider>,
    );
    const host = document.createElement('div');
    host.innerHTML = html;
    const time = timeOf(host);
    expect(time.textContent).toBe('Nov 19, 2026');
    expect(time.getAttribute('datetime')).toBe(NINE);
    expect(time.getAttribute('title')).toBe('Nov 19, 2026');
  });

  it('renders nothing for an instant the Date constructor cannot parse', () => {
    const { container } = renderWithIntl(<RelativeTime date="not a date" />);
    expect(container.innerHTML).toBe('');
    const html = renderToString(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <RelativeTime date="not a date" />
      </NextIntlClientProvider>,
    );
    expect(html).toBe('');
  });

  it('reads an instant after the browser clock as now', () => {
    const atNow = timeOf(renderWithIntl(<RelativeTime date={NOON} />).container).textContent;
    const time = timeOf(renderWithIntl(<RelativeTime date="2026-11-19T12:05:00.000Z" />).container);
    expect(time.textContent).toBe(atNow);
    expect(time.getAttribute('datetime')).toBe('2026-11-19T12:05:00.000Z');
  });
});
