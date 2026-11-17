import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

// Chromium only exposes WebGPU on every platform behind this flag; the other
// engines ignore launch args they do not know.
test.use({ launchOptions: { args: ['--enable-unsafe-webgpu'] } });

test.describe('Plot export', () => {
  test('exported PNG is not blank', async ({ page, browserName }, testInfo) => {
    await page.goto('/plot');
    await page.waitForLoadState('domcontentloaded');

    const capabilities = await page.evaluate(() => {
      const probe = document.createElement('canvas');
      return {
        webgpu: 'gpu' in navigator,
        webgl2: probe.getContext('webgl2') !== null,
      };
    });
    test.skip(
      browserName !== 'chromium' && !capabilities.webgpu && !capabilities.webgl2,
      'Neither WebGPU nor WebGL2 is available in this browser.',
    );
    // The page does not expose which renderer drew the plot, so the report
    // records what the browser offered instead.
    testInfo.annotations.push({
      type: 'backends-offered',
      description: `webgpu=${capabilities.webgpu} webgl2=${capabilities.webgl2}`,
    });

    await page.getByRole('button', { name: /Load sin\(x\) preset/i }).click();
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 10_000 });

    await page.getByRole('button', { name: 'Export plot' }).click();
    await page.getByRole('menuitem', { name: /PNG image/i }).click();

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('menuitem', { name: /1x/ }).click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toMatch(/\.png$/i);
    const bytes = Array.from(await readFile(await download.path()));

    const result = await page.evaluate(async (data) => {
      const bitmap = await createImageBitmap(
        new Blob([new Uint8Array(data)], { type: 'image/png' }),
      );
      const probe = document.createElement('canvas');
      probe.width = bitmap.width;
      probe.height = bitmap.height;
      const ctx = probe.getContext('2d');
      if (!ctx) throw new Error('2D canvas context unavailable');
      ctx.drawImage(bitmap, 0, 0);
      const { data: px } = ctx.getImageData(0, 0, probe.width, probe.height);
      // The top-left pixel is plot background.
      const [r0, g0, b0, a0] = [px[0], px[1], px[2], px[3]];
      let differing = 0;
      for (let i = 0; i < px.length; i += 4) {
        if (px[i] !== r0 || px[i + 1] !== g0 || px[i + 2] !== b0 || px[i + 3] !== a0) differing++;
      }
      return { width: bitmap.width, height: bitmap.height, differing, total: px.length / 4 };
    }, bytes);

    expect(result.width).toBeGreaterThan(0);
    expect(result.height).toBeGreaterThan(0);
    expect(result.differing / result.total).toBeGreaterThan(0.005);
  });
});
