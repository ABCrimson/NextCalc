import { test } from './test';

/**
 * The CSP guard's own check (spec 10 item 3, K1). The `cspGuard` fixture of e2e/test.ts fails
 * every case in which a `securitypolicyviolation` fires. This case breaks the production policy on
 * purpose with an inline script that carries no nonce, so it is declared failing with `test.fail`:
 * it counts as expected only while the guard fails it, and a guard that misses the violation turns
 * it into an unexpected pass. The body asserts nothing, so the guard's failure is the only one it
 * can have once the page loads. (Chromium exempts code run through `page.evaluate` from the
 * policy's eval rule, so a `new Function` call there fires no violation; an inserted script does.)
 */
test.fail('a securitypolicyviolation fails the case it fires in', async ({ page }) => {
  await page.goto('/en');
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        // Resolves once the violation event has run: the guard's listener, added by its init
        // script before this one, has reported it by then.
        document.addEventListener('securitypolicyviolation', () => resolve(), { once: true });
        const script = document.createElement('script');
        script.textContent = "document.documentElement.dataset['cspGuardProbe'] = 'ran'";
        // An inline script runs while it is inserted, so a set attribute means the policy let it
        // run: no violation, and nothing to wait for.
        document.body.append(script);
        if (document.documentElement.dataset['cspGuardProbe'] === 'ran') resolve();
      }),
  );
});
