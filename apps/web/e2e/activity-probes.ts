/**
 * Measurements for e2e/activity.spec.ts: what a navigation keeps in the document
 * (spec 6.4, 6.6). Tasks 21 and 25 append the hidden-route and duplicate-id probes.
 */
import { expect, type Page } from '@playwright/test';

/**
 * `networkidle`, then one second, so effects that run after hydration have run (the spike's settle
 * in docs/superpowers/evidence/2026-11-19-cache-components/spikes/zz-spike5.spec.ts.txt).
 */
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
  // The switch's accessible name is `Language: ` and the locale's name (navigation.tsx,
  // LanguageSwitcher's aria-label).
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

/** Init script: counts live listeners on `window` and `document` per `<target>:<type>`, and every requestAnimationFrame call. */
export async function installListenerLedger(page: Page): Promise<void> {
  await page.addInitScript(() => {
    type Entry = { key: string; listener: unknown; capture: boolean };
    const live: Entry[] = [];
    const w: Record<string, unknown> = Object(window);
    w['__listenerLedger'] = live;
    w['__frameCount'] = 0;
    // The browser identifies a listener by its function and capture flag, so a repeated add is one listener.
    const captureOf = (options: unknown): boolean =>
      typeof options === 'boolean' ? options : Reflect.get(Object(options), 'capture') === true;
    const targetName = (target: EventTarget): string | null =>
      target === window ? 'window' : target === document ? 'document' : null;
    const indexOf = (key: string, listener: unknown, capture: boolean): number =>
      live.findIndex((e) => e.key === key && e.listener === listener && e.capture === capture);
    const add = EventTarget.prototype.addEventListener;
    const remove = EventTarget.prototype.removeEventListener;
    EventTarget.prototype.addEventListener = function (
      this: EventTarget,
      type: string,
      listener: EventListenerOrEventListenerObject | null,
      options?: boolean | AddEventListenerOptions,
    ): void {
      const name = targetName(this);
      const once = typeof options === 'object' && options.once === true;
      if (name !== null && listener !== null && !once) {
        const key = `${name}:${type}`;
        const capture = captureOf(options);
        if (indexOf(key, listener, capture) === -1) {
          live.push({ key, listener, capture });
          // A listener added with a signal leaves when the signal aborts.
          const signal = typeof options === 'object' ? options.signal : undefined;
          signal?.addEventListener(
            'abort',
            () => {
              const at = indexOf(key, listener, capture);
              if (at !== -1) live.splice(at, 1);
            },
            { once: true },
          );
        }
      }
      add.call(this, type, listener, options);
    };
    EventTarget.prototype.removeEventListener = function (
      this: EventTarget,
      type: string,
      listener: EventListenerOrEventListenerObject | null,
      options?: boolean | EventListenerOptions,
    ): void {
      const name = targetName(this);
      if (name !== null) {
        const at = indexOf(`${name}:${type}`, listener, captureOf(options));
        if (at !== -1) live.splice(at, 1);
      }
      remove.call(this, type, listener, options);
    };
    const request = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback: FrameRequestCallback): number => {
      w['__frameCount'] = Number(w['__frameCount']) + 1;
      return request(callback);
    };
  });
}

/** The live listener count for each key, e.g. `document:keydown`; 0 for a key with none. */
export async function globalListeners(
  page: Page,
  keys: readonly string[],
): Promise<Record<string, number>> {
  return page.evaluate(
    (wanted) => {
      const ledger = Reflect.get(window, '__listenerLedger');
      const live: Array<{ key: string }> = Array.isArray(ledger) ? ledger : [];
      return Object.fromEntries(
        wanted.map((key) => [key, live.filter((entry) => entry.key === key).length]),
      );
    },
    [...keys],
  );
}

/** requestAnimationFrame calls made during one second of waiting. */
export async function framesInOneSecond(page: Page): Promise<number> {
  const count = () => page.evaluate(() => Number(Reflect.get(window, '__frameCount')));
  const before = await count();
  await page.waitForTimeout(1_000);
  return (await count()) - before;
}

/**
 * Every id value that more than one element of the document carries, with its count (the spike's
 * duplicateIds in
 * docs/superpowers/evidence/2026-11-19-cache-components/spikes/zz-spike5.spec.ts.txt, without its
 * 30-entry cap).
 */
export async function duplicateIds(page: Page): Promise<Array<[string, number]>> {
  return page.evaluate(() => {
    const counts = new Map<string, number>();
    for (const element of Array.from(document.querySelectorAll('[id]'))) {
      counts.set(element.id, (counts.get(element.id) ?? 0) + 1);
    }
    return Array.from(counts.entries()).filter(([, count]) => count > 1);
  });
}
