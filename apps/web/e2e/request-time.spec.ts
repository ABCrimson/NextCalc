import { expect, test } from '@playwright/test';
import { TOPICS } from '@/lib/learn/topics';

/**
 * Request-time coverage (spec 7 "Unvisited routes" row; spec 6.3's last paragraph; spec 10 items 4
 * and 12). Each of these four routes reads the session, the database or both during its request
 * render. `e2e/csp.spec.ts` loads the same four URLs but asserts no status; this spec pins the
 * status each one answers and keeps all four in every suite run's server log, which the
 * server-log check reads for `Next.js encountered` and `unstable value`, whatever the CSP spec's
 * path lists become.
 *
 * Each case asserts only the status the head gives, never the body: an unknown page answers 200 at
 * the head (ruling 173), and the suite runs with the database unreachable.
 */

const CASES = [
  { url: '/en/share/nonexistent-code', status: 200 },
  { url: '/en/forum/user/nonexistent', status: 200 },
  { url: `/en/learn/${TOPICS[0].slug}`, status: 200 },
  { url: '/en/problems/nonexistent', status: 200 },
] as const;

for (const { url, status } of CASES) {
  test(`${url} answers ${status}`, async ({ page }) => {
    const response = await page.goto(url);
    if (response === null) throw new Error(`${url}: page.goto returned no response`);
    expect(response.status()).toBe(status);
  });
}
