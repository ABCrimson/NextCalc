import { notFound } from 'next/navigation';

/**
 * Catch-all for unknown URLs under a locale.
 *
 * `not-found.tsx` only renders for a segment that matched; without this route
 * an unmatched path such as `/en/does-not-exist` falls through to the
 * framework default 404. Calling `notFound()` here renders the localized
 * `[locale]/not-found.tsx` with an HTTP 404 status.
 *
 * @see https://nextjs.org/docs/app/api-reference/functions/not-found
 */
export default function CatchAllPage(): never {
  notFound();
}
