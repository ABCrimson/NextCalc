import type { Page } from '@playwright/test';

/**
 * How long every inline style must stay unchanged to count as settled, in milliseconds. It must
 * outlast the longest initial Motion `delay` of an entrance under `app/` and `components/`, because
 * during that delay an element sits frozen at its `initial` opacity (often 0) and a short frame count
 * reads it as resting. The longest on a fixed-length list is 1.6 s: the /algorithms grid staggers
 * its 17 cards by `delay: index * 0.1` (`app/[locale]/algorithms/page.tsx`); the home calculator
 * keyboard reaches 0.6 s (`0.3 + rowIdx * 0.04 + colIdx * 0.015`,
 * `components/calculator/keyboard.tsx`). Index staggers over data-sized lists
 * (`components/problems/problem-browser.tsx` `index * 0.05`,
 * `components/algorithms/QuantumSimulator.tsx` `gateIndex * 0.055`,
 * `components/math/practice-mode.tsx` `0.4 + index * 0.05`) pass 2 s from the 42nd, 38th and 34th
 * item; widen the window before an axe scan renders that many. Larger
 * literal delays (3 s to 8 s) belong to `repeat: Infinity` decorative loops, not entrances.
 */
const STILL_WINDOW_MS = 2000;
/** Upper bound on the inline-style stability wait, in milliseconds. */
const SETTLE_CAP_MS = 5000;

/**
 * Brings the page to its resting state before an axe scan, so colour contrast is measured on
 * resting colours rather than on partial-opacity blends mid-entrance: reduced motion emulated,
 * fonts loaded, every `whileInView` entrance triggered by one scroll pass, every finite Web
 * Animation finished, and every inline style unchanged for {@link STILL_WINDOW_MS} ms, capped at
 * {@link SETTLE_CAP_MS} ms. Motion writes its opacity frames into inline styles and, under
 * `MotionConfig reducedMotion="user"`, still runs opacity fades, which `document.getAnimations()`
 * does not list; the inline-style wait covers them, including the delay before they start.
 */
export async function settleForAxe(page: Page): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(
    async ({ windowMs, capMs }) => {
      const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      await document.fonts.ready;
      for (
        let y = 0;
        y < document.documentElement.scrollHeight;
        y += Math.max(200, innerHeight / 2)
      ) {
        scrollTo(0, y);
        await frame();
        await frame();
      }
      scrollTo(0, 0);
      const finite = document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().endTime !== Number.POSITIVE_INFINITY);
      await Promise.all(finite.map((a) => a.finished.catch(() => undefined)));
      await frame();
      await frame();
      const snapshot = () =>
        Array.from(document.querySelectorAll('[style]'), (e) => e.getAttribute('style')).join('|');
      const start = performance.now();
      let last = snapshot();
      let lastChange = start;
      while (performance.now() - lastChange < windowMs && performance.now() - start < capMs) {
        await frame();
        const now = snapshot();
        if (now !== last) {
          lastChange = performance.now();
          last = now;
        }
      }
    },
    { windowMs: STILL_WINDOW_MS, capMs: SETTLE_CAP_MS },
  );
}
