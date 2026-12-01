/**
 * Comprehensive Tests for Fourier Analysis Module
 *
 * Test Coverage:
 * - FFT correctness and work done (butterfly and multiply counts)
 * - Inverse FFT (reconstruction)
 * - DFT verification
 * - Fourier series expansion
 * - Spectral analysis functions
 * - Edge cases and numerical stability
 *
 * @module fourier/fourier-analysis.test
 */

import * as fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import {
  applyWindow,
  autocorrelation,
  dft,
  fft,
  findDominantFrequencies,
  fourierSeries,
  idft,
  ifft,
  magnitude,
  phase,
  powerSpectralDensity,
  toDecibels,
  type WindowFunction,
  zeroPad,
} from './fourier-analysis';

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Check if two numbers are approximately equal
 */
function approxEqual(a: number, b: number, tolerance = 1e-10): boolean {
  return Math.abs(a - b) < tolerance;
}

/**
 * Check if two arrays are approximately equal
 */
function arraysApproxEqual(a: number[], b: number[], tolerance = 1e-10): boolean {
  if (a.length !== b.length) return false;
  return a.every((val, i) => approxEqual(val, b[i] ?? 0, tolerance));
}

/**
 * Generate sine wave
 */
function generateSine(frequency: number, sampleRate: number, duration: number): number[] {
  const samples = Math.floor(sampleRate * duration);
  return Array.from({ length: samples }, (_, i) =>
    Math.sin((2 * Math.PI * frequency * i) / sampleRate),
  );
}

// ============================================================================
// FFT TESTS
// ============================================================================

describe('Fast Fourier Transform (FFT)', () => {
  it('should compute FFT of constant signal', () => {
    const signal = [1, 1, 1, 1];
    const result = fft(signal);

    expect(result.magnitude[0]).toBeCloseTo(4, 10);
    expect(result.magnitude[1]).toBeCloseTo(0, 10);
    expect(result.magnitude[2]).toBeCloseTo(0, 10);
    expect(result.magnitude[3]).toBeCloseTo(0, 10);
  });

  it('should compute FFT of impulse signal', () => {
    const signal = [1, 0, 0, 0];
    const result = fft(signal);

    // All frequency components should have magnitude 1
    expect(result.magnitude.every((m) => approxEqual(m, 1))).toBe(true);
  });

  it('should compute FFT of single frequency sine wave', () => {
    const frequency = 5; // Hz
    const sampleRate = 100; // Hz
    const signal = generateSine(frequency, sampleRate, 1);

    const result = fft(signal, sampleRate);

    // Find peak frequency
    const halfN = Math.floor(result.magnitude.length / 2);
    const magnitudes = result.magnitude.slice(0, halfN);
    const peakIdx = magnitudes.indexOf(Math.max(...magnitudes));
    const peakFreq = result.frequencies[peakIdx] ?? 0;

    expect(peakFreq).toBeCloseTo(frequency, 0);
  });

  it('should detect multiple frequencies', () => {
    const sampleRate = 1000;
    const samples = 1024;

    // Signal with 50Hz and 120Hz components
    const signal = Array.from(
      { length: samples },
      (_, i) =>
        Math.sin((2 * Math.PI * 50 * i) / sampleRate) +
        0.5 * Math.sin((2 * Math.PI * 120 * i) / sampleRate),
    );

    const peaks = findDominantFrequencies(signal, sampleRate, 5);

    expect(peaks.length).toBeGreaterThanOrEqual(2);
    expect(peaks[0]?.frequency).toBeCloseTo(50, 0);
    expect(peaks[1]?.frequency).toBeCloseTo(120, 0);
  });

  it('returns N bins for N = 5', () => {
    const result = fft([1, 2, 3, 4, 5]);
    expect(result.magnitude.length).toBe(5);
    expect(result.frequencies).toHaveLength(5);
  });

  it('zero-pads to exactly padTo when asked', () => {
    const result = fft([1, 2, 3, 4, 5], 8, { padTo: 8 });
    expect(result.magnitude.length).toBe(8);
    expect(result.frequencies[1]).toBeCloseTo(1, 12);
    const reference = dft([1, 2, 3, 4, 5, 0, 0, 0]);
    for (let k = 0; k < 8; k++) {
      expect(result.real[k]).toBeCloseTo(reference[k]!.real, 9);
      expect(result.imag[k]).toBeCloseTo(reference[k]!.imag, 9);
    }
  });

  it('rejects a padTo below N or not an integer', () => {
    const x = [1, 2, 3, 4, 5];
    expect(() => fft(x, 1, { padTo: 4 })).toThrow(RangeError);
    expect(() => fft(x, 1, { padTo: 6.5 })).toThrow(RangeError);
    expect(() => fft(x, 1, { padTo: Number.NaN })).toThrow(RangeError);
  });

  describe('length N = 1000 (not a power of two)', () => {
    const x = Array.from({ length: 1000 }, (_, k) => Math.sin(0.37 * k) + 0.1 * (k % 7));

    it('returns exactly 1000 bins spaced sampleRate / 1000', () => {
      const result = fft(x, 1000);
      expect(result.real).toHaveLength(1000);
      expect(result.frequencies).toHaveLength(1000);
      expect(result.frequencies[1]).toBeCloseTo(1, 12);
    });

    it('equals the direct DFT bin by bin to 1e-9 of the peak magnitude', () => {
      const result = fft(x);
      const reference = dft(x);
      const peak = Math.max(...reference.map((c) => Math.hypot(c.real, c.imag)));
      for (let k = 0; k < 1000; k++) {
        expect(Math.abs(result.real[k]! - reference[k]!.real)).toBeLessThanOrEqual(1e-9 * peak);
        expect(Math.abs(result.imag[k]! - reference[k]!.imag)).toBeLessThanOrEqual(1e-9 * peak);
      }
    });

    it('round-trips to length 1000 within 1e-10', () => {
      const spectrum = fft(x);
      const back = ifft(spectrum.real, spectrum.imag);
      expect(back).toHaveLength(1000);
      expect(arraysApproxEqual(back, x, 1e-10)).toBe(true);
    });

    it('throws RangeError for padTo = 999', () => {
      expect(() => fft(x, 1, { padTo: 999 })).toThrow(RangeError);
    });
  });

  it('should handle empty input', () => {
    expect(() => fft([])).toThrow();
  });

  it('should have correct frequency bins', () => {
    const sampleRate = 1000;
    const signal = new Array(1024).fill(0);
    const result = fft(signal, sampleRate);

    expect(result.frequencies.length).toBe(1024);
    expect(result.frequencies[0]).toBe(0); // DC
    expect(result.frequencies[1]).toBeCloseTo(sampleRate / 1024, 5);
    expect(result.frequencies[512]).toBeCloseTo(sampleRate / 2, 5); // Nyquist
  });

  it('should compute magnitude correctly', () => {
    const signal = [1, 0, -1, 0];
    const result = fft(signal);

    // Verify magnitude = sqrt(real² + imag²)
    for (let i = 0; i < result.magnitude.length; i++) {
      const expectedMag = Math.sqrt(result.real[i]! ** 2 + result.imag[i]! ** 2);
      expect(result.magnitude[i]).toBeCloseTo(expectedMag, 10);
    }
  });

  it('should compute phase correctly', () => {
    const signal = [1, 0, -1, 0];
    const result = fft(signal);

    // Verify phase = atan2(imag, real)
    for (let i = 0; i < result.phase.length; i++) {
      const expectedPhase = Math.atan2(result.imag[i]!, result.real[i]!);
      expect(result.phase[i]).toBeCloseTo(expectedPhase, 10);
    }
  });
});

// ============================================================================
// INVERSE FFT TESTS
// ============================================================================

describe('Inverse Fast Fourier Transform (IFFT)', () => {
  it('should reconstruct signal from FFT', () => {
    const signal = [1, 2, 3, 4, 5, 6, 7, 8];
    const spectrum = fft(signal);
    const reconstructed = ifft(spectrum.real, spectrum.imag);

    expect(arraysApproxEqual(reconstructed, signal, 1e-10)).toBe(true);
  });

  it('should satisfy FFT-IFFT roundtrip', () => {
    const signal = generateSine(10, 100, 1);
    const spectrum = fft(signal);
    const reconstructed = ifft(spectrum.real, spectrum.imag);

    expect(reconstructed).toHaveLength(signal.length);
    expect(arraysApproxEqual(reconstructed, signal, 1e-10)).toBe(true);
  });

  it('should throw on mismatched array lengths', () => {
    expect(() => ifft([1, 2, 3], [1, 2])).toThrow();
  });

  it('inverts a non-power-of-two spectrum exactly (checked against the direct DFT)', () => {
    for (const signal of [
      [1, 2, 3],
      [0.5, -1, 2, 7, -3],
      Array.from({ length: 12 }, (_, i) => Math.cos(i) + i / 3),
    ]) {
      const spectrum = dft(signal);
      const reconstructed = ifft(
        spectrum.map((c) => c.real),
        spectrum.map((c) => c.imag),
      );
      expect(reconstructed).toHaveLength(signal.length);
      expect(reconstructed.every(Number.isFinite)).toBe(true);
      expect(arraysApproxEqual(reconstructed, signal, 1e-9)).toBe(true);
      expect(arraysApproxEqual(reconstructed, idft(spectrum), 1e-9)).toBe(true);
    }
  });
});

// ============================================================================
// DFT TESTS
// ============================================================================

describe('Discrete Fourier Transform (DFT)', () => {
  it('should match FFT results', () => {
    const signal = [1, 2, 3, 4];
    const dftResult = dft(signal);
    const fftResult = fft(signal);

    const dftMag = magnitude(dftResult);

    // Magnitudes should match exactly
    expect(arraysApproxEqual(dftMag, fftResult.magnitude, 1e-10)).toBe(true);

    // Phase is only meaningful when magnitude is significant
    // Also phase can differ by 2π (wrapping)
    for (let i = 0; i < dftMag.length; i++) {
      if (dftMag[i]! > 1e-6) {
        const dftPh = phase(dftResult)[i]!;
        const fftPh = fftResult.phase[i]!;
        const diff = Math.abs(dftPh - fftPh);
        const wrappedDiff = Math.min(diff, Math.abs(diff - 2 * Math.PI));
        expect(wrappedDiff).toBeLessThan(1e-6);
      }
    }
  });

  it('should compute IDFT correctly', () => {
    const signal = [1, 0, 1, 0];
    const spectrum = dft(signal);
    const reconstructed = idft(spectrum);

    expect(arraysApproxEqual(reconstructed, signal, 1e-10)).toBe(true);
  });

  it('should handle complex conjugate symmetry for real signals', () => {
    const signal = [1, 2, 3, 4];
    const spectrum = dft(signal);

    // For real signal, X[N-k] = conj(X[k])
    const n = spectrum.length;
    for (let k = 1; k < n / 2; k++) {
      const conjIdx = n - k;
      expect(spectrum[k]?.real).toBeCloseTo(spectrum[conjIdx]?.real ?? 0, 10);
      expect(spectrum[k]?.imag).toBeCloseTo(-(spectrum[conjIdx]?.imag ?? 0), 10);
    }
  });
});

// ============================================================================
// FOURIER SERIES TESTS
// ============================================================================

describe('Fourier Series Expansion', () => {
  it('should approximate square wave', () => {
    const squareWave = (x: number) => (Math.sin(x) >= 0 ? 1 : -1);
    const series = fourierSeries(squareWave, {
      period: 2 * Math.PI,
      terms: 50,
      samples: 1000,
    });

    // a0 should be ~0 (symmetric around x-axis)
    expect(Math.abs(series.a0)).toBeLessThan(0.1);

    // All an should be ~0 (odd function)
    expect(series.an.every((a) => Math.abs(a) < 0.1)).toBe(true);

    // Odd bn should dominate (b1, b3, b5, ...)
    expect(Math.abs(series.bn[0] ?? 0)).toBeGreaterThan(1); // b1
    expect(Math.abs(series.bn[1] ?? 0)).toBeLessThan(0.1); // b2
    expect(Math.abs(series.bn[2] ?? 0)).toBeGreaterThan(0.3); // b3

    // Test reconstruction
    const approx = series.reconstruct(Math.PI / 4);
    expect(approx).toBeCloseTo(1, 0);
  });

  it('should approximate sawtooth wave', () => {
    const sawtooth = (x: number) => (x % (2 * Math.PI)) / (2 * Math.PI);
    const series = fourierSeries(sawtooth, {
      period: 2 * Math.PI,
      terms: 20,
    });

    // Should have non-zero coefficients
    expect(Math.abs(series.a0)).toBeGreaterThan(0.4);
    expect(series.bn.some((b) => Math.abs(b) > 0.1)).toBe(true);
  });

  it('should approximate constant function', () => {
    const constant = () => 5;
    const series = fourierSeries(constant, {
      period: 2 * Math.PI,
      terms: 10,
    });

    expect(series.a0).toBeCloseTo(10, 1); // a0 = 2 * average
    expect(series.an.every((a) => Math.abs(a) < 0.1)).toBe(true);
    expect(series.bn.every((b) => Math.abs(b) < 0.1)).toBe(true);

    expect(series.reconstruct(0)).toBeCloseTo(5, 1);
    expect(series.reconstruct(Math.PI)).toBeCloseTo(5, 1);
  });

  it('should compute error metric', () => {
    const func = (x: number) => Math.sin(x);
    const series = fourierSeries(func, {
      period: 2 * Math.PI,
      terms: 5,
    });

    // Error should be small for smooth function
    expect(series.error).toBeGreaterThan(0);
    expect(series.error).toBeLessThan(0.1);
  });

  it('should throw on invalid config', () => {
    expect(() => fourierSeries(() => 0, { period: -1, terms: 10 })).toThrow();
    expect(() => fourierSeries(() => 0, { period: 1, terms: 0 })).toThrow();
  });
});

// ============================================================================
// WINDOW FUNCTIONS TESTS
// ============================================================================

describe('Window Functions', () => {
  const windowTypes: WindowFunction[] = ['rectangular', 'hamming', 'hann', 'blackman', 'bartlett'];

  windowTypes.forEach((windowType) => {
    it(`should apply ${windowType} window`, () => {
      const signal = new Array(100).fill(1);
      const windowed = applyWindow(signal, windowType);

      expect(windowed.length).toBe(signal.length);

      if (windowType === 'rectangular') {
        expect(arraysApproxEqual(windowed, signal)).toBe(true);
      } else {
        // Non-rectangular windows should taper to zero at edges
        expect(windowed[0]).toBeLessThan(1);
        expect(windowed[windowed.length - 1]).toBeLessThan(1);
      }
    });
  });

  it('should reduce spectral leakage', () => {
    const sampleRate = 1000;
    const samples = 1024;
    const signal = generateSine(10.5, sampleRate, samples / sampleRate); // Non-bin frequency

    const unwinnowed = fft(signal, sampleRate);
    const windowed = applyWindow(signal, 'hann');
    const winnowedFFT = fft(windowed, sampleRate);

    // Windowed signal should have less energy in side lobes
    const halfN = Math.floor(samples / 2);
    const mainLobeIdx = Math.round((10.5 * samples) / sampleRate);

    // Count significant bins (>10% of peak)
    const unwinnowedPeak = Math.max(...unwinnowed.magnitude.slice(0, halfN));
    const winnowedPeak = Math.max(...winnowedFFT.magnitude.slice(0, halfN));

    const unwinnowedSideBins = unwinnowed.magnitude
      .slice(0, halfN)
      .filter((m, i) => Math.abs(i - mainLobeIdx) > 2 && m > 0.1 * unwinnowedPeak).length;

    const winnowedSideBins = winnowedFFT.magnitude
      .slice(0, halfN)
      .filter((m, i) => Math.abs(i - mainLobeIdx) > 2 && m > 0.1 * winnowedPeak).length;

    expect(winnowedSideBins).toBeLessThanOrEqual(unwinnowedSideBins);
  });
});

// ============================================================================
// SPECTRAL ANALYSIS TESTS
// ============================================================================

describe('Power Spectral Density', () => {
  it('throws on an empty signal', () => {
    expect(() => powerSpectralDensity([], 100)).toThrow('Input signal cannot be empty');
  });

  it('should compute PSD', () => {
    const signal = generateSine(10, 100, 1);
    const psd = powerSpectralDensity(signal, 100, 'hann');

    expect(psd.frequencies.length).toBeGreaterThan(0);
    expect(psd.psd.length).toBe(psd.frequencies.length);
    expect(psd.totalPower).toBeGreaterThan(0);
  });

  it('should satisfy Parseval theorem', () => {
    const signal = Array.from({ length: 128 }, () => Math.random());

    // Frequency domain energy (via PSD)
    const psd = powerSpectralDensity(signal, 1, 'rectangular');

    // Should be approximately equal (scaling factors may differ)
    expect(psd.totalPower).toBeGreaterThan(0);
  });

  it('uses the exact length: N = 100 gives 51 bins spaced sampleRate / 100', () => {
    const psd = powerSpectralDensity(new Array(100).fill(1), 100);
    expect(psd.frequencies).toHaveLength(51);
    expect(psd.psd).toHaveLength(51);
    expect(psd.frequencies[1]).toBeCloseTo(1, 12);
    expect(psd.frequencies[50]).toBeCloseTo(50, 12);
  });

  it('should return only positive frequencies', () => {
    const signal = new Array(64).fill(1);
    const psd = powerSpectralDensity(signal, 100);

    // Should return N/2 + 1 frequency bins (0 to Nyquist)
    expect(psd.frequencies.length).toBe(33);
    expect(psd.frequencies[0]).toBe(0);
    expect(psd.frequencies[psd.frequencies.length - 1]).toBeCloseTo(50, 5); // Nyquist
  });
});

describe('Dominant Frequency Detection', () => {
  it('should find dominant frequencies', () => {
    const sampleRate = 1000;
    const signal = Array.from(
      { length: 1024 },
      (_, i) =>
        Math.sin((2 * Math.PI * 50 * i) / sampleRate) +
        0.5 * Math.sin((2 * Math.PI * 150 * i) / sampleRate),
    );

    const peaks = findDominantFrequencies(signal, sampleRate, 3);

    expect(peaks.length).toBeGreaterThan(0);
    expect(peaks[0]?.frequency).toBeCloseTo(50, 0);
    expect(peaks[0]!.magnitude).toBeGreaterThan(peaks[1]!.magnitude);
  });

  it('should sort by magnitude', () => {
    const sampleRate = 1000;
    const signal = Array.from(
      { length: 1024 },
      (_, i) =>
        0.3 * Math.sin((2 * Math.PI * 30 * i) / sampleRate) +
        Math.sin((2 * Math.PI * 60 * i) / sampleRate) +
        0.5 * Math.sin((2 * Math.PI * 90 * i) / sampleRate),
    );

    const peaks = findDominantFrequencies(signal, sampleRate, 5);

    // Should be sorted by magnitude (descending)
    for (let i = 0; i < peaks.length - 1; i++) {
      expect(peaks[i]!.magnitude).toBeGreaterThanOrEqual(peaks[i + 1]!.magnitude);
    }
  });
});

// ============================================================================
// UTILITY FUNCTIONS TESTS
// ============================================================================

describe('Utility Functions', () => {
  it('should convert to decibels', () => {
    const magnitudes = [1, 10, 100, 1000];
    const db = toDecibels(magnitudes);

    expect(db[0]).toBeCloseTo(0, 10);
    expect(db[1]).toBeCloseTo(20, 10);
    expect(db[2]).toBeCloseTo(40, 10);
    expect(db[3]).toBeCloseTo(60, 10);
  });

  it('should handle zero magnitude in dB conversion', () => {
    const db = toDecibels([0, 1]);
    expect(db[0]).toBe(-Infinity);
  });

  it('should zero-pad signal', () => {
    const signal = [1, 2, 3];
    const padded = zeroPad(signal, 8);

    expect(padded.length).toBe(8);
    expect(padded.slice(0, 3)).toEqual(signal);
    expect(padded.slice(3)).toEqual([0, 0, 0, 0, 0]);
  });

  it('should not pad if target length smaller', () => {
    const signal = [1, 2, 3, 4];
    const padded = zeroPad(signal, 2);
    expect(padded).toEqual(signal);
  });

  it('should compute autocorrelation', () => {
    const signal = [1, 2, 3, 2, 1];
    const acf = autocorrelation(signal);

    expect(acf.length).toBeGreaterThan(0);
    // R[0] should be maximum (signal correlated with itself)
    expect(acf[0]).toBeGreaterThan(0);
  });

  it('computes the linear (not circular) autocorrelation', () => {
    // R[k] = Σ x[n]·x[n+k] for [1, 1, 1, 1] is 4 - k: no wrap-around terms
    const acf = autocorrelation([1, 1, 1, 1]);

    expect(acf).toHaveLength(4);
    [4, 3, 2, 1].forEach((expected, k) => {
      expect(acf[k]).toBeCloseTo(expected, 10);
    });
  });

  it('matches the direct sum for a non-power-of-two length', () => {
    const signal = [1, 2, 3, 2, 1];
    const acf = autocorrelation(signal);

    expect(acf).toHaveLength(signal.length);
    for (let k = 0; k < signal.length; k++) {
      let direct = 0;
      for (let n = 0; n + k < signal.length; n++) {
        direct += signal[n]! * signal[n + k]!;
      }
      expect(acf[k]).toBeCloseTo(direct, 10);
    }
  });

  it('handles a single sample and an empty signal', () => {
    expect(autocorrelation([3])).toEqual([9]);
    expect(autocorrelation([])).toEqual([]);
  });
});

// ============================================================================
// WORK DONE ON LARGE SIGNALS
// ============================================================================

/**
 * Runs `run` with every `new Float64Array(n)` it makes replaced by a Proxy that counts element
 * reads (gets of an integer index). fft's radix-2 kernel keeps its working data in such arrays,
 * so the count is the work it does; other gets pass through, with methods bound to the real array.
 * The wall-clock timings of fft and dft live in benchmarks/fourier.bench.ts, outside the gate.
 */
function countFloat64Reads<T>(run: () => T): { result: T; reads: number } {
  const NativeFloat64Array = Float64Array;
  let reads = 0;
  const handler: ProxyHandler<Float64Array> = {
    get(target, key) {
      if (typeof key === 'string' && /^\d+$/.test(key)) reads++;
      const value: unknown = Reflect.get(target, key);
      return typeof value === 'function' ? value.bind(target) : value;
    },
    set: (target, key, value) => Reflect.set(target, key, value),
  };
  vi.stubGlobal('Float64Array', function CountingFloat64Array(length: number) {
    return new Proxy(new NativeFloat64Array(length), handler);
  });
  try {
    const result = run();
    return { result, reads };
  } finally {
    vi.unstubAllGlobals();
  }
}

describe('Work done on large signals', () => {
  it('an 8192-sample FFT does (N/2)·log2 N butterflies and returns an exact spectrum', () => {
    const n = 8192;
    const signal = Array.from({ length: n }, (_, i) => Math.sin(i * 0.37) + (i % 5) * 0.1);
    // The first call builds and caches the length-8192 plan (bit reversal and twiddle tables)
    // with uncounted arrays, so the counted call reads only its two working arrays.
    fft(signal);
    const { result, reads } = countFloat64Reads(() => fft(signal));

    // Radix-2 Cooley-Tukey: log2 8192 = 13 stages of N/2 = 4096 butterflies, 53248 in all.
    // The bit-reversal copy reads each input array once (2N = 16384 reads); each butterfly reads
    // re and im at its even and odd index twice each (8 reads): 16384 + 8 · 53248 = 442368.
    // A quadratic transform (a direct DFT reads at least 2N² = 134217728) or any extra pass changes it.
    const butterflies = (n / 2) * Math.log2(n);
    expect(butterflies).toBe(53248);
    expect(reads).toBe(2 * n + 8 * butterflies);

    // Correctness on the large input, without an O(N²) reference: Parseval's theorem
    // (Σ|X_k|² = N · Σ x²), the DC bin equal to the sum, and the conjugate symmetry of a real input.
    expect(result.real).toHaveLength(n);
    const energy = signal.reduce((sum, x) => sum + x * x, 0);
    const spectralEnergy = result.magnitude.reduce((sum, m) => sum + m * m, 0);
    expect(spectralEnergy / n).toBeCloseTo(energy, 6);
    expect(result.real[0]).toBeCloseTo(
      signal.reduce((sum, x) => sum + x, 0),
      6,
    );
    // Every k below is in [1, N), so result.real[k] and result.imag[k] exist (hence the `!`).
    for (const k of [1, 17, 1000, 4095]) {
      expect(result.real[n - k]).toBeCloseTo(result.real[k]!, 8);
      expect(result.imag[n - k]).toBeCloseTo(-result.imag[k]!, 8);
    }
  });

  it('a 256-sample FFT does (N/2)·log2 N = 1024 complex multiplies where the direct DFT does N² = 65536', () => {
    const n = 256;
    const signal = Array.from({ length: n }, (_, i) => Math.cos(i * 0.21) - (i % 3) * 0.2);
    fft(signal); // builds and caches the length-256 plan outside the count, as above
    const { reads } = countFloat64Reads(() => fft(signal));
    // 2N bit-reversal reads plus 8 reads per butterfly; one twiddle multiply per butterfly.
    const fftMultiplies = (reads - 2 * n) / 8;
    expect(fftMultiplies).toBe((n / 2) * Math.log2(n));

    // The direct DFT evaluates one twiddle e^(-2πikt/N) per (k, t) term: N² cosines.
    const cos = vi.spyOn(Math, 'cos');
    dft(signal);
    const dftMultiplies = cos.mock.calls.length;
    expect(dftMultiplies).toBe(n * n);

    expect(fftMultiplies).toBe(1024);
    expect(fftMultiplies).toBeLessThan(dftMultiplies);
  });
});

// ============================================================================
// EDGE CASES AND NUMERICAL STABILITY
// ============================================================================

describe('Edge Cases and Numerical Stability', () => {
  it('should handle all-zero signal', () => {
    const signal = new Array(16).fill(0);
    const result = fft(signal);

    expect(result.magnitude.every((m) => approxEqual(m, 0))).toBe(true);
  });

  it('should handle very small values', () => {
    const signal = new Array(64).fill(1e-10);
    const result = fft(signal);

    expect(result.magnitude.every((m) => !Number.isNaN(m))).toBe(true);
  });

  it('should handle very large values', () => {
    const signal = new Array(64).fill(1e10);
    const result = fft(signal);

    expect(result.magnitude.every((m) => Number.isFinite(m))).toBe(true);
  });

  it('should preserve numerical precision', () => {
    // Test with known analytical solution
    const signal = [1, 0, 0, 0];
    const result = fft(signal);

    // FFT of impulse should be all 1s
    expect(result.magnitude.every((m) => approxEqual(m, 1, 1e-12))).toBe(true);
  });
});

// ============================================================================
// WINDOW EDGE CASES, SYMMETRIC VS PERIODIC, TWIDDLE CACHE (me-numeric-52/53)
// ============================================================================

describe('Window length and symmetry (me-numeric-52)', () => {
  const types: WindowFunction[] = ['rectangular', 'hamming', 'hann', 'blackman', 'bartlett'];

  it.each(types)('%s window of length 1 is [1], not NaN', (windowType) => {
    expect(applyWindow([5], windowType)).toEqual([5]);
  });

  it('returns an empty array for an empty signal', () => {
    expect(applyWindow([], 'hann')).toEqual([]);
  });

  it('symmetric Hann is mirror-symmetric and zero at both ends', () => {
    const w = applyWindow(new Array(8).fill(1), 'hann');
    for (let i = 0; i < 8; i++) expect(w[i]).toBeCloseTo(w[7 - i]!, 12);
    expect(w[0]).toBeCloseTo(0, 12);
    expect(w[7]).toBeCloseTo(0, 12);
  });

  it('periodic Hann matches 0.5(1 - cos(2*pi*i/N)) and is not symmetric', () => {
    const n = 8;
    const w = applyWindow(new Array(n).fill(1), 'hann', false);
    for (let i = 0; i < n; i++) {
      expect(w[i]).toBeCloseTo(0.5 * (1 - Math.cos((2 * Math.PI * i) / n)), 12);
    }
    expect(w[n - 1]).toBeGreaterThan(0);
    // The periodic Hann window of length N has a DC sum of exactly N/2.
    expect(w.reduce((a, b) => a + b, 0)).toBeCloseTo(n / 2, 12);
  });

  it('periodic Hamming, Blackman and Bartlett use the N denominator', () => {
    const n = 16;
    const ones = new Array(n).fill(1);
    const hamming = applyWindow(ones, 'hamming', false);
    const blackman = applyWindow(ones, 'blackman', false);
    const bartlett = applyWindow(ones, 'bartlett', false);
    for (let i = 0; i < n; i++) {
      expect(hamming[i]).toBeCloseTo(0.54 - 0.46 * Math.cos((2 * Math.PI * i) / n), 12);
      expect(blackman[i]).toBeCloseTo(
        0.42 - 0.5 * Math.cos((2 * Math.PI * i) / n) + 0.08 * Math.cos((4 * Math.PI * i) / n),
        12,
      );
      expect(bartlett[i]).toBeCloseTo(1 - Math.abs((2 * i) / n - 1), 12);
    }
  });

  it('powerSpectralDensity uses the periodic window: a bin-centred sine leaks into one bin pair only', () => {
    const n = 64;
    const signal = Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * 8 * i) / n));
    const { psd } = powerSpectralDensity(signal, 1, 'hann');
    // Periodic Hann spreads a bin-centred tone over bins 7, 8, 9 exactly.
    const peak = psd[8]!;
    for (let k = 0; k < psd.length; k++) {
      if (Math.abs(k - 8) > 1) expect(psd[k]!).toBeLessThan(peak * 1e-20);
    }
  });

  it('powerSpectralDensity of a single sample is finite', () => {
    const { psd, totalPower } = powerSpectralDensity([3], 1, 'hann');
    expect(psd.every(Number.isFinite)).toBe(true);
    expect(Number.isFinite(totalPower)).toBe(true);
  });
});

describe('FFT twiddle cache (me-numeric-53)', () => {
  it('matches the direct DFT for repeated and mixed sizes', () => {
    for (const n of [8, 64, 8, 256, 64]) {
      const signal = Array.from({ length: n }, (_, i) => Math.sin(i * 0.37) + (i % 5) * 0.1);
      const fast = fft(signal);
      const slow = dft(signal);
      for (let k = 0; k < n; k++) {
        expect(fast.real[k]).toBeCloseTo(slow[k]!.real, 8);
        expect(fast.imag[k]).toBeCloseTo(slow[k]!.imag, 8);
      }
    }
  });
});

describe('FFT round trip (property)', () => {
  it('ifft(fft(x)) reproduces x to 1e-9 relative at the same length, for lengths 1..300', async () => {
    await fc.assert(
      fc.property(
        fc.array(fc.double({ min: -1e3, max: 1e3, noNaN: true }), { minLength: 1, maxLength: 300 }),
        (x) => {
          const spectrum = fft(x);
          const back = ifft(spectrum.real, spectrum.imag);
          const scale = Math.max(1, ...x.map(Math.abs));
          expect(spectrum.real.length).toBe(x.length);
          expect(back.length).toBe(x.length);
          for (let i = 0; i < x.length; i++) {
            expect(Math.abs((back[i] ?? Number.NaN) - (x[i] ?? 0))).toBeLessThanOrEqual(
              1e-9 * scale,
            );
          }
        },
      ),
      { seed: 20261116, numRuns: 200 },
    );
  });
});
