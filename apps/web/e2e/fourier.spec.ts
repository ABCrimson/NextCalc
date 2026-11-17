import { expect, test } from '@playwright/test';
import { message } from './messages';

/**
 * The page opens on the Dual Sine preset (440 Hz at 1.0 plus 880 Hz at 0.5), 128 samples at
 * 44100 Hz, so the bins sit 44100 / 128 = 344.53 Hz apart. A 440 Hz tone leaks into the
 * neighbouring bins, and an independent 128-point DFT of that signal gives these single-sided
 * amplitudes: bin 1 (344.5 Hz) 0.781, bin 3 (1033.6 Hz) 0.304, bin 2 (689.1 Hz) 0.250.
 * generateSignal scales the peak to 1, so those are amplitudes of the scaled signal; the
 * unscaled signal gives 1.015, 0.395 and 0.325.
 * The strongest bin is therefore 344.5 Hz, and the spectrum overlay prints it as the peak.
 */
const DOMINANT_BIN_HZ = '344.5';

test.describe('Fourier Analysis Page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/fourier');
    await page.waitForLoadState('domcontentloaded');
  });

  test('page loads with heading visible', async ({ page }) => {
    await expect(
      page.getByRole('heading', { level: 1, name: message('fourier.title') }),
    ).toBeVisible();
  });

  test('rendering badge is displayed', async ({ page }) => {
    await expect(page.getByText(message('fourier.fpsRendering'), { exact: true })).toBeVisible();
  });

  test('signal generator card is present', async ({ page }) => {
    await expect(page.getByText(message('fourier.signalGenerator'), { exact: true })).toBeVisible();
  });

  test('frequency sliders are present', async ({ page }) => {
    await expect(page.getByText(message('fourier.frequencyN', { n: 1 }))).toBeVisible();
    await expect(page.getByText(message('fourier.frequencyN', { n: 2 }))).toBeVisible();
  });

  test('algorithm tabs offer FFT and DFT with FFT selected', async ({ page }) => {
    const fft = page.getByRole('tab', { name: message('fourier.fftFast'), exact: true });
    const dft = page.getByRole('tab', { name: message('fourier.dftNaive'), exact: true });
    await expect(fft).toHaveAttribute('aria-selected', 'true');
    await expect(dft).toHaveAttribute('aria-selected', 'false');
  });

  test('preset signal buttons are present', async ({ page }) => {
    for (const key of ['dualSine', 'square', 'sawtooth'] as const) {
      await expect(
        page.getByRole('button', { name: message(`fourier.${key}`), exact: true }),
      ).toBeVisible();
    }
  });

  test('time domain card draws the 128-sample default signal', async ({ page }) => {
    await expect(
      page.getByText(message('fourier.timeDomainSignal'), { exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('img', { name: /\b128\b/ })).toBeVisible();
  });

  test('custom signal input is labelled', async ({ page }) => {
    await expect(page.getByLabel(message('fourier.customSignal'))).toBeVisible();
  });

  test('the FFT spectrum of the default dual sine peaks at the 344.5 Hz bin', async ({ page }) => {
    const peak = message('fourier.spectrumRenderer.peak', {
      value: message('fourier.spectrumRenderer.hertz', { value: DOMINANT_BIN_HZ }),
    });
    await expect(page.getByText(peak, { exact: true })).toBeVisible();
  });

  // The timing chip renders only after hydration and shows the algorithm that produced the
  // spectrum (page.tsx, the `hydrated &&` block). 'FFT' and 'DFT' as exact text match only that
  // chip: the tabs read 'FFT (Fast)' and 'DFT (Naive)', and the badge reads 'FFT O(n log n)'.
  test('the naive DFT finds the same peak bin', async ({ page }) => {
    const dft = page.getByRole('tab', { name: message('fourier.dftNaive'), exact: true });
    await expect(page.getByText('FFT', { exact: true })).toBeVisible();
    await dft.click();
    await expect(dft).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByText('DFT', { exact: true })).toBeVisible();
    const peak = message('fourier.spectrumRenderer.peak', {
      value: message('fourier.spectrumRenderer.hertz', { value: DOMINANT_BIN_HZ }),
    });
    await expect(page.getByText(peak, { exact: true })).toBeVisible();
  });
});
