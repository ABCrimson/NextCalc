import { readdirSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { type NextRequest, NextRequest as NextRequestCtor, NextResponse } from 'next/server';
import { describe, expect, it, vi } from 'vitest';

type AuthedRequest = NextRequest & { auth: { user: { id: string } } | null };
type Handler = (req: AuthedRequest) => Response | Promise<Response>;

// `auth(handler)` from next-auth resolves the session and calls the handler with
// `req.auth`; the mock hands the handler straight back so a test sets `req.auth`.
vi.mock('next-auth', () => ({
  default: () => ({ auth: (handler: Handler) => handler }),
}));

// next-intl's middleware build imports `next/server` without a file extension,
// which Node's ESM loader rejects when Vitest externalizes it. This stand-in keeps
// the contract proxy.ts relies on (next-intl/dist/esm/development/middleware/
// middleware.js): an unprefixed path redirects to the Accept-Language locale, and
// a prefixed path continues with a copy of the incoming request headers plus
// `x-next-intl-locale` forwarded through `NextResponse.next({ request: { headers } })`.
vi.mock('next-intl/middleware', () => ({
  default:
    (routing: { locales: readonly string[]; defaultLocale: string }) => (req: NextRequest) => {
      const [, first] = req.nextUrl.pathname.split('/');
      if (first && routing.locales.includes(first)) {
        const headers = new Headers(req.headers);
        headers.set('x-next-intl-locale', first);
        return NextResponse.next({ request: { headers } });
      }
      const preferred = req.headers.get('accept-language')?.slice(0, 2) ?? '';
      const locale = routing.locales.includes(preferred) ? preferred : routing.defaultLocale;
      return NextResponse.redirect(new URL(`/${locale}${req.nextUrl.pathname}`, req.url));
    },
}));

const proxyModule = await import('./proxy');
const proxy = proxyModule.default as unknown as Handler;

function request(path: string, loggedIn = false): AuthedRequest {
  const req = new NextRequestCtor(`https://nextcalc.test${path}`, {
    headers: { 'accept-language': 'fr' },
  }) as AuthedRequest;
  req.auth = loggedIn ? { user: { id: 'u1' } } : null;
  return req;
}

function nonceOf(csp: string | null): string | undefined {
  return csp?.match(/'nonce-([^']+)'/)?.[1];
}

describe('proxy CSP nonce', () => {
  it('forwards the CSP to the render as a request header with the same nonce as the response', async () => {
    const res = await proxy(request('/en/plot'));
    const responseCsp = res.headers.get('content-security-policy');
    const overridden = res.headers.get('x-middleware-override-headers')?.split(',') ?? [];

    expect(nonceOf(responseCsp)).toBeTruthy();
    expect(overridden).toContain('content-security-policy');
    expect(res.headers.get('x-middleware-request-content-security-policy')).toBe(responseCsp);
    // next-intl's own request header survives alongside the CSP
    expect(res.headers.get('x-middleware-request-x-next-intl-locale')).toBe('en');
  });

  it('generates a fresh nonce per request', async () => {
    const a = await proxy(request('/en'));
    const b = await proxy(request('/en'));
    expect(nonceOf(a.headers.get('content-security-policy'))).not.toBe(
      nonceOf(b.headers.get('content-security-policy')),
    );
  });
});

describe('proxy security headers', () => {
  it('sets the hardening headers on a rendered page', async () => {
    const res = await proxy(request('/en/plot'));
    const csp = res.headers.get('content-security-policy') ?? '';

    expect(res.headers.get('strict-transport-security')).toBe(
      'max-age=63072000; includeSubDomains; preload',
    );
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(res.headers.get('permissions-policy')).toBe('camera=(), microphone=(), geolocation=()');
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toMatch(/script-src [^;]*'nonce-/);
  });

  it('carries the security headers on a redirect to sign-in', async () => {
    const res = await proxy(request('/en/settings'));
    expect(res.status).toBe(307);
    expect(res.headers.get('strict-transport-security')).toBeTruthy();
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('permissions-policy')).toBeTruthy();
  });
});

describe('proxy auth redirects', () => {
  it('sends a signed-out user to the sign-in page in the locale they were using', async () => {
    const res = await proxy(request('/de/settings'));
    expect(res.status).toBe(307);
    const location = new URL(res.headers.get('location') ?? '');
    expect(location.pathname).toBe('/de/auth/signin');
    expect(location.searchParams.get('callbackUrl')).toBe('/de/settings');
    expect(res.headers.get('content-security-policy')).toBeTruthy();
  });

  it('protects nested paths of a protected route', async () => {
    const res = await proxy(request('/en/profile/u1'));
    expect(new URL(res.headers.get('location') ?? '').pathname).toBe('/en/auth/signin');
  });

  it('does not treat a path that merely shares a prefix as protected', async () => {
    const res = await proxy(request('/en/profiles'));
    expect(res.headers.get('location')).toBeNull();
  });

  it('lets next-intl add the locale to an unprefixed path before any auth redirect', async () => {
    const res = await proxy(request('/settings'));
    expect(new URL(res.headers.get('location') ?? '').pathname).toBe('/fr/settings');
  });

  it('sends a signed-in user from the sign-in page to the home page in the same locale', async () => {
    const res = await proxy(request('/ja/auth/signin', true));
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get('location') ?? '').pathname).toBe('/ja');
  });

  it('sends a signed-in user from the sign-in page to a same-origin callbackUrl', async () => {
    const res = await proxy(request('/ja/auth/signin?callbackUrl=%2Fja%2Fsettings', true));
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get('location') ?? '').pathname).toBe('/ja/settings');
  });

  it('ignores a callbackUrl that resolves to another origin', async () => {
    const res = await proxy(request('/ja/auth/signin?callbackUrl=%2F%5Cevil.example', true));
    expect(res.status).toBe(307);
    const location = new URL(res.headers.get('location') ?? '');
    expect(location.host).toBe('nextcalc.test');
    expect(location.pathname).toBe('/ja');
  });

  it('lets a signed-in user reach a protected route without a redirect', async () => {
    const res = await proxy(request('/en/settings', true));
    expect(res.headers.get('location')).toBeNull();
    expect(res.headers.get('content-security-policy')).toBeTruthy();
  });

  it('lets a signed-in user reach other auth pages such as the error page', async () => {
    const res = await proxy(request('/en/auth/error', true));
    expect(res.headers.get('location')).toBeNull();
  });
});

describe('proxy matcher', () => {
  const { config } = proxyModule;
  const matches = (url: string) => unstable_doesMiddlewareMatch({ config, url });

  it('leaves the generated web app manifest to Next.js', () => {
    expect(matches('/manifest.webmanifest')).toBe(false);
  });

  it('still runs on localized pages', () => {
    expect(matches('/en/settings')).toBe(true);
  });

  // Files served at the root without a locale: a match would redirect them to an HTML
  // page under /<locale>/ and crawlers or browsers would never get the file.
  it.each([
    '/sitemap.xml',
    '/robots.txt',
    '/apple-touch-icon.png',
    '/favicon-16.png',
    '/favicon-32.png',
    '/favicon.ico',
    '/icon.svg',
    '/favicons/favicon-1-prism-core.svg',
    '/api',
    '/api/graphql',
    '/_next/image',
    '/sw.js',
    '/sw.js.map',
    '/swe-worker-abc.js',
    '/icon-192.png',
    '/icon-512-maskable.png',
    '/icons/levels/level-001.svg',
    '/wasm/a.wasm',
  ])('leaves %s to Next.js', (url) => {
    expect(matches(url)).toBe(false);
  });

  // The proxy still owns the sitemap and robots files of a locale prefix, and any page
  // whose path only starts like an excluded file.
  it.each([
    '/',
    '/en',
    '/fr',
    '/en/settings',
    '/de/plot',
    '/sitemap',
    '/sitemaps',
    '/sitemap.xml/extra',
    '/robots',
    '/robots-guide',
    '/robots.txt.html',
    '/apple-touch-icon',
    '/favicon-guide',
    // a dot in the excluded names matches only a dot
    '/sitemapXxml',
    '/robotsXtxt',
    '/apple-touch-iconXpng',
    '/favicon-16Xpng',
    '/en/sitemap.xml',
    '/en/robots.txt',
    // an excluded name is a whole segment, never a prefix
    '/apiary',
    '/icons-of-math',
    '/iconography',
    '/wasm-demo',
    '/favicons-gallery',
    '/swXjs',
    '/en/api',
  ])('still runs on %s', (url) => {
    expect(matches(url)).toBe(true);
  });

  // The list is read from disk, so a file added to public/ later is covered without a
  // test edit. sw.js, sw.js.map and the swe-worker chunk are Serwist build products
  // that exist only after a build, so their names are listed as well.
  it('leaves every file under public/ and the generated service worker files to Next.js', () => {
    const publicDir = resolve(import.meta.dirname, 'public');
    const served = readdirSync(publicDir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map(
        (entry) =>
          `/${relative(publicDir, join(entry.parentPath, entry.name)).replaceAll(sep, '/')}`,
      );
    const urls = new Set([...served, '/sw.js', '/sw.js.map', '/swe-worker-abc.js']);
    expect(urls.size).toBeGreaterThan(100);
    const proxied = [...urls].filter((url) => matches(url));
    expect(proxied).toEqual([]);
  });
});
