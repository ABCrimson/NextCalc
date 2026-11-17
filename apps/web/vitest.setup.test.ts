import { describe, expect, it } from 'vitest';

/**
 * Guards the global browser mocks in `vitest.setup.ts` against the config's
 * `mockReset: true`, which resets every spy to its creation-time
 * implementation before each test. Each assertion runs in two tests so the
 * second one observes the state after a reset.
 */
describe('vitest.setup global mocks survive mockReset', () => {
  for (const run of ['first', 'second']) {
    it(`window.matchMedia returns a MediaQueryList (${run} test)`, () => {
      const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
      expect(mql).toBeDefined();
      expect(mql.matches).toBe(false);
      expect(mql.media).toBe('(prefers-reduced-motion: reduce)');
      expect(typeof mql.addEventListener).toBe('function');
    });
  }
});
