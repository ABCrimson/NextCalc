/**
 * Shared graphql-sse client.
 *
 * One lazily created client per browser tab. `singleConnection: true`
 * multiplexes every subscription over one SSE stream, so the Apollo
 * subscription link and the worksheet collaboration hook share a single
 * connection instead of each holding their own against the browser's
 * per-origin connection cap and the stream route's rate limiter.
 */

import { type Client, createClient } from 'graphql-sse';

let client: Client<true> | null = null;

/** The tab's shared SSE client, or `null` outside the browser (SSR). */
export function getSseClient(): Client<true> | null {
  if (typeof window === 'undefined') return null;
  client ??= createClient({
    url: `${window.location.origin}/api/graphql/stream`,
    singleConnection: true,
  });
  return client;
}
