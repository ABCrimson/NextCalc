import { expect, test } from '@playwright/test';
import { message } from './messages';

test.describe('Sign-In Page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/en/auth/signin');
  });

  test('renders a labelled sign-in region inside the main landmark', async ({ page }) => {
    await expect(
      page.locator('#main-content').getByRole('region', { name: message('auth.signInLabel') }),
    ).toBeVisible();
  });

  test('shows the sign-in heading', async ({ page }) => {
    await expect(
      page.getByRole('heading', { level: 1, name: message('auth.welcomeBack') }),
    ).toBeVisible();
  });

  test('offers the GitHub and Google providers', async ({ page }) => {
    // The page renders both provider buttons unconditionally.
    const options = page.getByRole('group', { name: message('auth.signInOptions') });
    await expect(
      options.getByRole('button', { name: message('auth.continueWithGithub') }),
    ).toBeVisible();
    await expect(
      options.getByRole('button', { name: message('auth.continueWithGoogle') }),
    ).toBeVisible();
  });

  test('links back to the localized home page', async ({ page }) => {
    // next-intl prefixes every locale (localePrefix 'always'), so home is /en.
    await expect(page.getByRole('link', { name: message('auth.goHome') })).toHaveAttribute(
      'href',
      '/en',
    );
  });
});
