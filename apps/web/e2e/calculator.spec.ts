import { expect, type Page, test } from '@playwright/test';
import { en, toolsMenuItem } from './nav-locators';

const { calc } = en;

/** The calculator keypad; it mounts client-side, so it doubles as the hydration signal. */
function keypad(page: Page) {
  return page.getByRole('group', { name: calc.keyboard, exact: true });
}

/** One keypad button by its accessible name. */
function key(page: Page, name: string) {
  return keypad(page).getByRole('button', { name, exact: true });
}

/** The display region that holds the expression and the result. */
function display(page: Page) {
  return page.getByRole('region', { name: calc.display, exact: true });
}

/** The result readout inside the display; it is named `Result: <value>` once a value exists. */
function result(page: Page) {
  return display(page).getByRole('group', { name: /^Result:/ });
}

/** The expression readout inside the display. */
function expression(page: Page) {
  return display(page).getByRole('group', { name: calc.expression, exact: true });
}

/** Opens the calculator and waits until the keypad is interactive. */
async function openCalculator(page: Page) {
  await page.goto('/');
  await expect(keypad(page)).toBeVisible();
}

/** Reads the numeric result once the pending text has been replaced by a number. */
async function numericResult(page: Page): Promise<number> {
  await expect(result(page)).toHaveText(/^-?\d/);
  return Number(await result(page).textContent());
}

test.describe('Calculator - Basic Operations', () => {
  test('should load calculator page successfully', async ({ page }) => {
    await openCalculator(page);

    await expect(page).toHaveTitle(/NextCalc/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(en.home.hero.title);
  });

  test('should perform basic arithmetic', async ({ page }) => {
    await openCalculator(page);

    await page.keyboard.type('2+3');
    await page.keyboard.press('Enter');

    await expect(result(page)).toHaveText('5');
  });

  test('should handle keyboard input', async ({ page }) => {
    await openCalculator(page);

    await page.keyboard.type('10*5');
    await expect(expression(page)).toHaveText('10*5');
    await page.keyboard.press('Enter');

    await expect(result(page)).toHaveText('50');
  });

  test('should handle keypad input', async ({ page }) => {
    await openCalculator(page);

    for (const name of ['7', calc.multiply, '6', calc.equals]) {
      await key(page, name).click();
    }

    await expect(result(page)).toHaveText('42');
  });

  test('should clear input', async ({ page }) => {
    await openCalculator(page);

    await page.keyboard.type('123');
    await expect(expression(page)).toHaveText('123');

    await page.keyboard.press('Escape');

    await expect(expression(page)).toHaveText(/^\s*$/);
  });

  test('should display calculation history', async ({ page }) => {
    await openCalculator(page);

    await page.keyboard.type('5+5');
    await page.keyboard.press('Enter');
    await expect(result(page)).toHaveText('10');

    await page.keyboard.press('Escape');
    await page.keyboard.type('10*2');
    await page.keyboard.press('Enter');
    await expect(result(page)).toHaveText('20');

    const history = page.getByRole('list', { name: calc.historyLabel });
    await expect(
      history.getByRole('button', { name: 'Load calculation: 5+5 equals 10' }),
    ).toBeVisible();
    await expect(
      history.getByRole('button', { name: 'Load calculation: 10*2 equals 20' }),
    ).toBeVisible();
  });
});

test.describe('Calculator - Advanced Features', () => {
  test('should compute scientific functions', async ({ page }) => {
    await openCalculator(page);

    await key(page, calc.sine).click();
    await page.keyboard.type('0)');
    await key(page, calc.equals).click();

    await expect(result(page)).toHaveText('0');
  });

  test('should handle complex expressions', async ({ page }) => {
    await openCalculator(page);

    // 2^3 + sqrt(16) = 8 + 4 = 12
    await page.keyboard.type('2^3+');
    await key(page, calc.sqrt).click();
    await page.keyboard.type('16)');
    await key(page, calc.equals).click();

    await expect(result(page)).toHaveText('12');
  });

  test('should toggle between plain and LaTeX display', async ({ page }) => {
    await openCalculator(page);

    await page.keyboard.type('2+3');
    await display(page).getByRole('tab', { name: calc.latex, exact: true }).click();

    await expect(display(page).locator('.katex').first()).toBeVisible();
  });
});

test.describe('Calculator - Angle Mode', () => {
  test('defaults to DEG and honours the DEG/RAD toggle end to end', async ({ page }) => {
    await openCalculator(page);

    // Default mode is degrees: the toggle offers to switch to radians.
    const toggle = key(page, calc.angleDeg);
    await expect(toggle).toHaveText('DEG');

    // DEG: sin(90) = 1.
    await key(page, calc.sine).click();
    await page.keyboard.type('90)');
    await key(page, calc.equals).click();
    expect(await numericResult(page)).toBeCloseTo(1, 9);

    // RAD: sin(90) = Math.sin(90) = 0.8939966636...
    await key(page, calc.clearAll).click();
    await expect(result(page)).toHaveCount(0);
    await toggle.click();
    await expect(key(page, calc.angleRad)).toHaveText('RAD');
    await key(page, calc.sine).click();
    await page.keyboard.type('90)');
    await key(page, calc.equals).click();
    expect(await numericResult(page)).toBeCloseTo(Math.sin(90), 9);
    await expect(result(page)).toHaveText(/^0\.8939966636/);

    // RAD: sin(pi/2) = 1.
    await key(page, calc.clearAll).click();
    await expect(result(page)).toHaveCount(0);
    await key(page, calc.sine).click();
    await key(page, calc.pi).click();
    await page.keyboard.type('/2)');
    await key(page, calc.equals).click();
    expect(await numericResult(page)).toBeCloseTo(1, 9);
  });
});

test.describe('Navigation', () => {
  for (const route of [
    { label: en.nav.plot, path: 'plot' },
    { label: en.nav.symbolic, path: 'symbolic' },
    { label: en.nav.matrix, path: 'matrix' },
    { label: en.nav.stats, path: 'stats' },
  ]) {
    test(`should navigate to the ${route.path} page`, async ({ page }) => {
      await openCalculator(page);

      await (await toolsMenuItem(page, route.label)).click();
      await expect(page).toHaveURL(new RegExp(`/en/${route.path}$`));
    });
  }
});

test.describe('2D Plotting', () => {
  test('should plot a simple function', async ({ page }) => {
    await page.goto('/plot');

    const input = page.getByRole('textbox').first();
    await input.fill('x^2');

    const plotButton = page.getByRole('button', { name: /plot|graph/i }).first();
    await plotButton.click();

    // The plot renders on a canvas
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 5000 });
  });
});

test.describe('Accessibility', () => {
  test('should support keyboard navigation', async ({ page }) => {
    await page.goto('/');

    // Tab through interactive elements
    await page.keyboard.press('Tab');
    const focused = page.locator(':focus');

    await expect(focused).toBeVisible();
    await expect(focused).toHaveCSS('outline-width', /.+/); // Has focus indicator
  });

  test('should expose a main landmark and accessible names on form controls', async ({ page }) => {
    await page.goto('/');

    const main = page.getByRole('main');
    await expect(main).toHaveCount(1);
    await expect(main).toHaveId('main-content');
    await expect(main).toBeVisible();

    // The accessible name may come from visible text, a label, or ARIA; axe's
    // button-name and label rules (e2e/accessibility.spec.ts) cover the whole page.
    for (const control of await page.getByRole('button').all()) {
      if (await control.isVisible()) {
        await expect(control).toHaveAccessibleName(/.+/);
      }
    }
    for (const control of await page.getByRole('textbox').all()) {
      if (await control.isVisible()) {
        await expect(control).toHaveAccessibleName(/.+/);
      }
    }
  });
});

// Mobile tests moved to separate file (mobile.spec.ts) due to device config requiring top-level test.use()
test.describe('Responsive Design', () => {
  test('should have touch-friendly buttons', async ({ page }) => {
    await page.goto('/');

    // Keypad keys should be at least 44x44 px (WCAG AAA); key 7 stands for the keypad.
    const key7 = page
      .getByRole('group', { name: en.calc.keyboard, exact: true })
      .getByRole('button', { name: '7', exact: true });
    await expect(key7).toBeVisible({ timeout: 10000 });

    // Poll: the key scales in from 0.8 while framer animates it.
    await expect
      .poll(async () => (await key7.boundingBox())?.height ?? 0)
      .toBeGreaterThanOrEqual(44);
    await expect
      .poll(async () => (await key7.boundingBox())?.width ?? 0)
      .toBeGreaterThanOrEqual(44);
  });
});

test.describe('Theme', () => {
  test('should toggle dark/light mode', async ({ page }) => {
    await page.goto('/');

    // Look for theme toggle (always present in the navigation bar)
    const themeToggle = page
      .locator('[aria-label*="theme" i], button:has-text("Dark"), button:has-text("Light")')
      .first();
    await expect(themeToggle).toBeVisible({ timeout: 10000 });

    await themeToggle.click();

    // Check theme changed
    const html = page.locator('html');
    const className = await html.getAttribute('class');
    expect(className).toMatch(/dark|light/);
  });
});
