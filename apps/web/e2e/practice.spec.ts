import { expect, test } from '@playwright/test';
import { message } from './messages';

test.describe('Practice Mode Page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/practice');
    await page.waitForLoadState('domcontentloaded');
  });

  test('page loads with heading visible', async ({ page }) => {
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  test('session configuration offers topic, difficulty and question count', async ({ page }) => {
    await expect(
      page.getByRole('combobox', { name: message('practice.topic'), exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('combobox', { name: message('practice.difficultyLevel'), exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('combobox', { name: message('practice.numberOfQuestions'), exact: true }),
    ).toBeVisible();
  });

  test('starting a session shows a question with an answer box and submit button', async ({
    page,
  }) => {
    await page
      .getByRole('button', { name: message('practice.startPracticeSession'), exact: true })
      .click();
    await expect(page.getByText('Practice Session Setup', { exact: true })).toBeVisible();
    await page
      .getByRole('button', { name: message('practice.startPracticeSession'), exact: true })
      .click();

    const session = page.getByRole('region', { name: 'Practice Mode', exact: true });
    await expect(session).toBeVisible();
    await expect(session.getByRole('textbox', { name: 'Answer input', exact: true })).toBeVisible();
    await expect(
      session.getByRole('button', { name: 'Submit Answer', exact: true }),
    ).toBeDisabled();
  });

  test.describe('infinite drill with a fixed seed', () => {
    // Seed 7 of linear-equation-basic generates 10x - 2 = 12, so x = 7/5.
    const DRILL_URL = '/practice?mode=drill&template=linear-equation-basic&seed=7';

    test.beforeEach(async ({ page }) => {
      await page.goto(DRILL_URL);
      await page.waitForLoadState('domcontentloaded');
    });

    test('renders the seeded problem', async ({ page }) => {
      await expect(
        page.getByRole('heading', { level: 1, name: message('practice.drill.title') }),
      ).toBeVisible();
      // KaTeX keeps the TeX source in an <annotation>.
      // A bare count on purpose: an <annotation> has no box, so a visible-only count reads 0.
      await expect(page.locator('annotation', { hasText: '10x - 2 = 12' })).toHaveCount(1);
    });

    test('the correct answer 7/5 shows the correct-feedback state', async ({ page }) => {
      await page
        .getByRole('textbox', { name: message('practice.drill.answerLabel'), exact: true })
        .fill('7/5');
      await page
        .getByRole('button', { name: message('practice.drill.checkAnswer'), exact: true })
        .click();

      await expect(
        page.getByText(message('practice.drill.correct'), { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText(message('practice.drill.incorrect'), { exact: true }),
      ).toHaveCount(0);
    });

    test('a wrong answer shows the incorrect-feedback state', async ({ page }) => {
      await page
        .getByRole('textbox', { name: message('practice.drill.answerLabel'), exact: true })
        .fill('1');
      await page
        .getByRole('button', { name: message('practice.drill.checkAnswer'), exact: true })
        .click();

      await expect(
        page.getByText(message('practice.drill.incorrect'), { exact: true }),
      ).toBeVisible();
      await expect(page.getByText(message('practice.drill.correct'), { exact: true })).toHaveCount(
        0,
      );
    });
  });
});
