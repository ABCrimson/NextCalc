import { describe, expect, it } from 'vitest';
import { computeSpectrum, generateSignal } from './spectrum';

const FS = 44100;

function sine(length: number, frequency: number, amplitude = 1): number[] {
  return Array.from({ length }, (_, i) => amplitude * Math.sin((2 * Math.PI * frequency * i) / FS));
}

function peak(spectrum: { frequencies: number[]; magnitudes: number[] }) {
  let best = 0;
  for (let k = 1; k < spectrum.magnitudes.length; k++) {
    if ((spectrum.magnitudes[k] ?? 0) > (spectrum.magnitudes[best] ?? 0)) best = k;
  }
  return {
    frequency: spectrum.frequencies[best] ?? Number.NaN,
    magnitude: spectrum.magnitudes[best] ?? 0,
  };
}

describe('generateSignal', () => {
  const params = {
    sampleSize: 128,
    sampleRate: FS,
    frequency1: 440,
    frequency2: 880,
    amplitude1: 1,
    amplitude2: 0.5,
  };

  it('draws the same noise for the same seed and different noise for another', () => {
    expect(generateSignal('noise', params, 7)).toEqual(generateSignal('noise', params, 7));
    expect(generateSignal('noise', params, 7)).not.toEqual(generateSignal('noise', params, 8));
  });

  it('normalises every preset to a unit peak', () => {
    for (const kind of ['sine', 'square', 'sawtooth', 'music', 'noise'] as const) {
      const samples = generateSignal(kind, params, 3);
      expect(samples).toHaveLength(128);
      expect(Math.max(...samples.map(Math.abs))).toBeCloseTo(1, 12);
    }
  });
});

describe('computeSpectrum', () => {
  it('labels zero-padded FFT bins with the padded length (192 samples pad to 256)', () => {
    const signal = sine(192, 440);
    const fftSpectrum = computeSpectrum(signal, 'fft', FS);
    const dftSpectrum = computeSpectrum(signal, 'dft', FS);

    // One FFT bin per padded sample up to Nyquist: 256 / 2 bins spaced FS / 256 apart.
    expect(fftSpectrum.frequencies).toHaveLength(128);
    expect(fftSpectrum.frequencies[1]).toBeCloseTo(FS / 256, 9);
    expect(dftSpectrum.frequencies).toHaveLength(96);
    expect(dftSpectrum.frequencies[1]).toBeCloseTo(FS / 192, 9);

    // FFT and DFT agree on the peak frequency within one (coarser) bin.
    expect(Math.abs(peak(fftSpectrum).frequency - peak(dftSpectrum).frequency)).toBeLessThanOrEqual(
      FS / 192,
    );
    expect(Math.abs(peak(fftSpectrum).frequency - 440)).toBeLessThanOrEqual(FS / 256);
  });

  it('recovers the amplitude of a sinusoid centred on a bin of both grids', () => {
    // f = 3·FS/192 = 4·FS/256 sits exactly on DFT bin 3 and padded-FFT bin 4,
    // where the closed-form single-sided amplitude equals the sine amplitude.
    const f = (3 * FS) / 192;
    const signal = sine(192, f, 0.7);
    const fftPeak = peak(computeSpectrum(signal, 'fft', FS));
    const dftPeak = peak(computeSpectrum(signal, 'dft', FS));
    expect(fftPeak.frequency).toBeCloseTo(f, 9);
    expect(dftPeak.frequency).toBeCloseTo(f, 9);
    expect(fftPeak.magnitude).toBeCloseTo(0.7, 9);
    expect(dftPeak.magnitude).toBeCloseTo(0.7, 9);
  });

  it('matches the DFT exactly for power-of-two lengths', () => {
    const signal = sine(256, 1000).map((v, i) => v + 0.25 * Math.cos(i / 7));
    const a = computeSpectrum(signal, 'fft', FS);
    const b = computeSpectrum(signal, 'dft', FS);
    expect(a.frequencies).toEqual(b.frequencies);
    for (const [k, mag] of a.magnitudes.entries()) {
      expect(mag).toBeCloseTo(b.magnitudes[k] ?? Number.NaN, 9);
    }
  });

  it('reports the DC component without the single-sided doubling', () => {
    const constant = Array.from({ length: 64 }, () => 0.5);
    for (const algo of ['fft', 'dft'] as const) {
      const spectrum = computeSpectrum(constant, algo, FS);
      expect(spectrum.magnitudes[0]).toBeCloseTo(0.5, 12);
      expect(spectrum.frequencies[0]).toBe(0);
    }
  });

  it('returns an empty spectrum for an empty signal', () => {
    expect(computeSpectrum([], 'fft', FS)).toMatchObject({ frequencies: [], magnitudes: [] });
  });
});
