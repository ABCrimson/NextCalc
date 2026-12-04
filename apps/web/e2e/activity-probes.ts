/**
 * Measurements for e2e/activity.spec.ts: what a navigation keeps in the document
 * (spec 6.4, 6.6). Tasks 21 and 25 append the hidden-route and duplicate-id probes.
 */
import { expect, type Page } from '@playwright/test';

/** `networkidle`, then one second, so effects that run after hydration have run (zz-spike5.spec.ts:106-109). */
export async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1_000);
}

export type PageProblems = { pageErrors: string[]; consoleErrors: string[] };

/** The two script URLs that a non-Vercel host answers with HTML (section B of the plan, Known noise). */
const KNOWN_NOISE_SCRIPTS = [
  '/_vercel/insights/script.js',
  '/_vercel/speed-insights/script.js',
] as const;

/** Collects uncaught page errors and console errors from now on, minus the two known-noise script URLs. */
export function collectPageProblems(page: Page): PageProblems {
  const problems: PageProblems = { pageErrors: [], consoleErrors: [] };
  page.on('pageerror', (error) => problems.pageErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const text = message.text();
    if (KNOWN_NOISE_SCRIPTS.some((path) => text.includes(path))) return;
    problems.consoleErrors.push(text);
  });
  return problems;
}

export type FrameSnapshot = {
  lang: string | null;
  htmlCount: number;
  mainCount: number;
  mainContentCount: number;
  hiddenMainCount: number;
  dataTheme: string | null;
  inlineThemeScripts: number;
};

/** The document frame: <html>, the <main> landmarks and the inline theme scripts in <head>. */
export async function frameSnapshot(page: Page): Promise<FrameSnapshot> {
  return page.evaluate(() => {
    // A <main> counts as hidden under a `hidden` attribute or a display: none ancestor,
    // which is how Activity hides a route.
    const isHidden = (element: Element): boolean => {
      for (let node: Element | null = element; node !== null; node = node.parentElement) {
        if (node.hasAttribute('hidden') || getComputedStyle(node).display === 'none') return true;
      }
      return false;
    };
    const mains = Array.from(document.querySelectorAll('main'));
    const inlineHeadScripts = Array.from(document.head.querySelectorAll('script')).filter(
      (script) => !script.src,
    );
    return {
      lang: document.documentElement.getAttribute('lang'),
      htmlCount: document.querySelectorAll('html').length,
      mainCount: mains.length,
      mainContentCount: document.querySelectorAll('#main-content').length,
      hiddenMainCount: mains.filter(isHidden).length,
      dataTheme: document.documentElement.getAttribute('data-theme'),
      inlineThemeScripts: inlineHeadScripts.filter((script) =>
        (script.textContent ?? '').includes('data-theme'),
      ).length,
    };
  });
}

/** The window property the marker lives in; a document load drops it, a client navigation keeps it. */
const MARKER_KEY = '__activityMarker';

export async function setWindowMarker(page: Page, value: string): Promise<void> {
  await page.evaluate(
    ([key, marker]) => {
      Reflect.set(window, key, marker);
    },
    [MARKER_KEY, value] as const,
  );
}

export async function windowMarker(page: Page): Promise<unknown> {
  return page.evaluate((key) => Reflect.get(window, key), MARKER_KEY);
}

/** Opens the language menu (retrying the click until the item shows) and picks `to`; waits for `url`, then settles. */
export async function pickLocale(page: Page, from: string, to: string, url: RegExp): Promise<void> {
  // The switch's accessible name is `Language: ` and the locale's name (navigation.tsx:129).
  const trigger = page.getByRole('button', { name: `Language: ${from}`, exact: true });
  const item = page.getByRole('menuitem', { name: to, exact: true });
  // The menu opens only after hydration, so the first click can land on inert markup.
  await expect(async () => {
    await trigger.click();
    await expect(item).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await item.click();
  await page.waitForURL(url);
  await settle(page);
}
