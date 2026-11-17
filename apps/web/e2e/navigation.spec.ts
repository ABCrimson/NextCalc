import { expect, test } from '@playwright/test';
import { en, mainNav, navLabel, toolsMenuItem } from './nav-locators';

test.describe('Navigation', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await expect(mainNav(page)).toBeVisible();
  });

  test('navigation bar is present', async ({ page }) => {
    await expect(mainNav(page)).toBeVisible();
  });

  test('nav contains links to key pages', async ({ page }) => {
    const nav = mainNav(page);
    await expect(nav.getByRole('link', { name: navLabel(en.nav.calculator) })).toBeVisible();
    await expect(nav.getByRole('link', { name: navLabel(en.nav.worksheet) })).toBeVisible();
    await expect(nav.getByRole('link', { name: navLabel(en.nav.forum) })).toBeVisible();
  });

  test('command palette opens with Ctrl+K', async ({ page }) => {
    // The calculator keypad mounts client-side, so its presence means the page is
    // hydrated and the palette's global key listener is attached.
    await expect(page.getByRole('group', { name: en.calc.keyboard, exact: true })).toBeVisible();

    await page.keyboard.press('Control+k');

    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByPlaceholder(en.commandPalette.placeholder)).toBeVisible();
  });

  test('clicking a nav link navigates to the correct page', async ({ page }) => {
    await (await toolsMenuItem(page, en.nav.plot)).click();
    await expect(page).toHaveURL(/\/en\/plot/);
  });

  test('logo or brand link returns to home', async ({ page }) => {
    await page.goto('/plot');
    await expect(mainNav(page)).toBeVisible();

    await mainNav(page).getByRole('link', { name: en.nav.home }).click();
    await expect(page).toHaveURL(/\/en\/?$/);
  });
});
