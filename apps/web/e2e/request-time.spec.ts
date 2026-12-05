import { TOPICS } from '@/lib/learn/topics';
import { en } from './nav-locators';
import { expect, test } from './test';

/**
 * Request-time coverage (spec 7 "Unvisited routes" row; spec 6.3's last paragraph; spec 10 items 4
 * and 12). Each of these four routes reads the session, the database or both during its request
 * render. `e2e/csp.spec.ts` loads the same four URLs but asserts no status; this spec pins the
 * status each one answers and keeps all four in every suite run's server log, which the
 * server-log check reads for `Next.js encountered` and `unstable value`, whatever the CSP spec's
 * path lists become.
 *
 * Each route case pins the status the head gives (an unknown page answers 200 at the head, ruling
 * 173) and what the body renders, since every page body streams after that 200
 * (app/[locale]/loading.tsx): a render that throws shows app/[locale]/error.tsx under the same
 * status, and a request-time error matches neither server-log pattern. The suite runs with the
 * database unreachable, so the forum profile and the problem page render the error boundary (the
 * closed-database lines of Known noise); the share page renders the not-found page and the learn
 * topic renders its page.
 *
 * The file also pins spec 10 item 12's unknown asset path (spec R61): a miss under each path the
 * proxy matcher excludes for static files (proxy.ts, `config.matcher`: `/wasm`, `/favicons`,
 * `/icons`) answers 404, and its Cache-Control holds no `immutable`, so no browser or CDN keeps
 * the miss for a year. The request fixture asks, not `page.goto`: a `.wasm` URL can start a
 * download.
 */

/** What each case's body shows: the page itself, the not-found page or the locale error boundary. */
type Renders = 'page' | 'not-found' | 'error-boundary';

const CASES: readonly { url: string; status: number; renders: Renders }[] = [
  { url: '/en/share/nonexistent-code', status: 200, renders: 'not-found' },
  { url: '/en/forum/user/nonexistent', status: 200, renders: 'error-boundary' },
  { url: `/en/learn/${TOPICS[0].slug}`, status: 200, renders: 'page' },
  { url: '/en/problems/nonexistent', status: 200, renders: 'error-boundary' },
];

for (const { url, status, renders } of CASES) {
  test(`${url} answers ${status}`, async ({ page }) => {
    const response = await page.goto(url);
    if (response === null) throw new Error(`${url}: page.goto returned no response`);
    expect(response.status()).toBe(status);
    const boundaries = page.getByTestId('locale-error-boundary').visible();
    await expect(boundaries).toHaveCount(renders === 'error-boundary' ? 1 : 0);
    if (renders === 'page') {
      await expect(
        page.getByRole('heading', { level: 1, name: TOPICS[0].topic, exact: true }),
      ).toBeVisible();
    }
    if (renders === 'not-found') {
      await expect(
        page.getByRole('heading', { level: 2, name: en.error.notFound.title, exact: true }),
      ).toBeVisible();
    }
  });
}

for (const url of ['/wasm/nope', '/favicons/nope.png', '/icons/nope.svg']) {
  test(`${url} answers 404 without an immutable cache header`, async ({ request }) => {
    const response = await request.get(url, { maxRedirects: 0 });
    expect(response.status()).toBe(404);
    expect(response.headers()['cache-control'] ?? '').not.toContain('immutable');
  });
}
