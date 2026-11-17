import { expect, test } from '@playwright/test';
import { AUTH_ENV_SKIP_REASON, AUTH_TAG, hasAuthEnv } from './auth-state';
import { message } from './messages';

test.describe('Forum New Post Page', () => {
  test('sends a signed-out visitor to sign-in and back here afterwards', async ({ page }) => {
    await page.goto('/en/forum/new');
    await expect(page).toHaveURL(/\/en\/auth\/signin\?callbackUrl=%2Fen%2Fforum%2Fnew$/);
    await expect(page.locator('#main-content')).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 1, name: message('auth.welcomeBack') }),
    ).toBeVisible();
  });

  test.describe('signed in', { tag: AUTH_TAG }, () => {
    test.skip(!hasAuthEnv, AUTH_ENV_SKIP_REASON);

    test('publishes a post and lands on its detail page', async ({ page }) => {
      const title = `E2E post ${Date.now()}`;
      await page.goto('/en/forum/new');
      await expect(
        page.getByRole('heading', { level: 1, name: message('forum.newDiscussion') }),
      ).toBeVisible();

      // PostForm's field labels, tag chips and submit button are not in the
      // message catalogue, so they are named by the component's own copy.
      await page.getByLabel('Title', { exact: true }).fill(title);
      await page
        .getByLabel('Content', { exact: true })
        .fill('Created by the signed-in Playwright suite.');
      await page.getByRole('button', { name: '#calculus', exact: true }).click();
      await page.getByRole('button', { name: 'Publish Post', exact: true }).click();

      await expect(page).toHaveURL(/\/en\/forum\/(?!new$)[^/?#]+$/);
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    });
  });
});
