import type { Locator, Page } from '@playwright/test';
import messages from '../messages/en.json';

/** The English catalogue: specs read UI copy from it instead of hard-coding strings. */
export const en = messages;

/** The primary navigation landmark rendered by `components/layout/navigation.tsx`. */
export function mainNav(page: Page): Locator {
  return page.getByRole('navigation', { name: en.accessibility.mainNavigation });
}

/**
 * Matches an item whose accessible name starts with the nav label. Nav links are
 * named `<label> - <description>` and menu items `<label> <description>`.
 */
export function navLabel(label: string): RegExp {
  return new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
}

/** Opens the desktop "Tools" dropdown and returns its menu item for `label`. */
export async function toolsMenuItem(page: Page, label: string): Promise<Locator> {
  await mainNav(page).getByRole('button', { name: en.nav.toolsMenu }).click();
  return page.getByRole('menuitem', { name: navLabel(label) });
}
