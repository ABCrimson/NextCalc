import { test as base, expect } from '@playwright/test';
import { CSP_REPORT_BINDING, type CspViolation, collectContextCspViolations } from './csp-probe';

/**
 * The suite's `test` and `expect`: every spec and auth.setup.ts imports them from here, never from
 * `@playwright/test` (type-only imports stay there).
 *
 * `cspGuard` (spec 10 item 3, K1) is an automatic fixture on the test's browser context: every
 * page the context opens, `context.newPage()` included, records its `securitypolicyviolation`
 * events (e2e/csp-probe.ts), and the case fails when any fired. A context of its own from
 * `browser.newContext()` is outside it: a spec that opens one calls `collectCspViolations` on its
 * page and asserts `cspViolations` itself. e2e/csp-guard.spec.ts checks the guard.
 */
export const test = base.extend<{ cspGuard: undefined }>({
  cspGuard: [
    async ({ context }, use) => {
      const seen: CspViolation[] = [];
      await context.exposeBinding(CSP_REPORT_BINDING, (_source, violation: CspViolation) => {
        seen.push(violation);
      });
      await collectContextCspViolations(context);
      await use(undefined);
      expect(seen, 'securitypolicyviolation events in this test').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
