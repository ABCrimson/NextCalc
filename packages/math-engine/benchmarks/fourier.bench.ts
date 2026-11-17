/**
 * Fourier analysis benchmarks.
 *
 * Run with: `pnpm bench` from the repo root (the root `bench` script runs `vitest bench`; Vitest names this benchmark
 * project `@nextcalc/math-engine (bench)`, which is what `--project` takes)
 *
 * Every signal is generated from a fixed seed (`createSeededRandom`), so each
 * run measures the same inputs. Vitest's benchmark runner warms each function
 * up and samples it repeatedly, so the figures exclude JIT warm-up. The FFT
 * and DFT are compared up to 512 samples; the O(n^2) DFT is left out of the
 * larger sizes, where only the FFT is timed.
 *
 * The FFT run at 16384 samples is a timing only: `performance.memory` is
 * Chromium-only and reads as unavailable under Node, so no memory figure is
 * reported. Series accuracy is not benchmarked either; the fourier tests own it.
 */

import { describe, test } from 'vitest';
import { dft, fft, fourierSeries, powerSpectralDensity } from '../src/fourier/fourier-analysis';
import { createSeededRandom } from '../src/problems/templates/seeded-rng';

/** Seeded signal of `length` samples in [0, 1). */
function generateSignal(seed: string, length: number): number[] {
  const random = createSeededRandom(seed);
  return Array.from({ length }, () => random());
}

/** Unit square wave with period 2π. */
const squareWave = (x: number): number => (Math.sin(x) >= 0 ? 1 : -1);

describe('fourier analysis benchmarks', () => {
  for (const n of [64, 128, 256, 512]) {
    test(`FFT vs DFT, ${n} samples`, async ({ bench }) => {
      const signal = generateSignal(`fft-dft-${n}`, n);
      await bench.compare(
        bench('fft', () => {
          fft(signal);
        }),
        bench('dft', () => {
          dft(signal);
        }),
      );
    });
  }

  for (const n of [1024, 2048, 4096, 8192]) {
    test(`FFT, ${n} samples`, async ({ bench }) => {
      const signal = generateSignal(`fft-${n}`, n);
      await bench('fft', () => {
        fft(signal);
      }).run();
    });
  }

  for (const n of [1024, 4096, 16384, 65536]) {
    test(`power spectral density (Hann window), ${n} samples`, async ({ bench }) => {
      const signal = generateSignal(`psd-${n}`, n);
      await bench('powerSpectralDensity', () => {
        powerSpectralDensity(signal, 1000, 'hann');
      }).run();
    });
  }

  for (const terms of [10, 20, 50, 100, 200]) {
    test(`Fourier series of a square wave, ${terms} terms`, async ({ bench }) => {
      await bench('fourierSeries', () => {
        fourierSeries(squareWave, { period: 2 * Math.PI, terms, samples: 1000 });
      }).run();
    });
  }

  test('FFT on a large input, 16384 samples', async ({ bench }) => {
    const signal = generateSignal('fft-memory-16384', 16384);
    await bench('fft', () => {
      fft(signal);
    }).run();
  });
});
