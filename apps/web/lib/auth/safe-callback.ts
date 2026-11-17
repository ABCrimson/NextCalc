/**
 * Post-sign-in redirect target sanitiser.
 *
 * A `callbackUrl` query value is attacker-controlled. String prefix checks
 * miss forms the WHATWG URL parser normalises into another host: a backslash
 * counts as `/` for special schemes (`/\evil.example` → `//evil.example`),
 * tabs and newlines are stripped (`/\t/evil.example`), and dot segments
 * collapse (`/..//evil.example` → `//evil.example`). This helper parses the
 * value the way the browser will, then re-parses the path it would return, and
 * keeps it only when both stay on the app's own origin.
 */

/**
 * Origin used to resolve relative values when the caller passes none. The
 * `.invalid` TLD is reserved (RFC 2606), so no absolute URL can match it and
 * only relative same-origin paths are accepted.
 */
const PLACEHOLDER_ORIGIN = 'https://app.invalid';

/**
 * Returns a same-origin path (pathname + search + hash) for `raw`, or `/`
 * when `raw` is missing, unparseable, or it or the returned path resolves to
 * any other origin.
 *
 * @param raw - The untrusted redirect target, e.g. `searchParams.get('callbackUrl')`.
 * @param origin - The app's origin (`location.origin`). When given, absolute
 *   URLs on this origin are accepted too; when omitted, only relative paths are.
 */
export function safeCallbackUrl(raw: string | null | undefined, origin?: string): string {
  if (!raw) return '/';
  const base = origin ?? PLACEHOLDER_ORIGIN;
  const parsed = URL.parse(raw, base);
  if (!parsed || parsed.origin !== new URL(base).origin) return '/';
  // Dot-segment removal can leave a pathname that starts with `//`
  // (`/..//evil.example` → `//evil.example`), which a browser reads as
  // protocol-relative, so the returned string must itself resolve here.
  const path = `${parsed.pathname}${parsed.search}${parsed.hash}`;
  return URL.parse(path, base)?.origin === parsed.origin ? path : '/';
}
