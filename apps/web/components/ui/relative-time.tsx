'use client';
/**
 * Renders <time dateTime={iso}>. Before the browser's clock is known it shows
 * the absolute date in the request locale (UTC, the app's fixed zone); after,
 * the relative form ("3 hours ago"), kept current by useNow(). The absolute
 * form is always in the title attribute unless the caller passes its own.
 * An instant the Date constructor cannot parse renders nothing, and an instant
 * after the browser's clock reads as now.
 */
import { useFormatter } from 'next-intl';
import type { ReactElement } from 'react';
import { useNow } from '@/lib/time/use-now';

/** The absolute form's options: the date only, medium length, in the provider's zone. */
export const ABSOLUTE_DATE = { dateStyle: 'medium' } as const;

export interface RelativeTimeProps {
  /** The instant: a Date, an ISO 8601 string (the GraphQL DateTime scalar) or epoch milliseconds. */
  readonly date: Date | string | number;
  readonly className?: string;
  /** Passed through to format.relativeTime, e.g. 'narrow'. */
  readonly style?: Intl.RelativeTimeFormatStyle;
  /** Replaces the default title (the absolute form). */
  readonly title?: string;
}

export function RelativeTime({
  date,
  className,
  style,
  title,
}: RelativeTimeProps): ReactElement | null {
  const format = useFormatter();
  const now = useNow();
  const instant = new Date(date);
  // An invalid Date throws in toISOString(), and use-intl reports it as a formatting error.
  if (Number.isNaN(instant.getTime())) return null;
  const absolute = format.dateTime(instant, ABSOLUTE_DATE);
  // A server clock ahead of the browser's must not print a future time.
  const past = now !== null && instant.getTime() > now.getTime() ? now : instant;
  const relative =
    now === null
      ? absolute
      : format.relativeTime(past, style === undefined ? { now } : { now, style });
  return (
    <time dateTime={instant.toISOString()} className={className} title={title ?? absolute}>
      {relative}
    </time>
  );
}
