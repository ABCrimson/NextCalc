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
  it('keeps the top bin of an odd-length signal', () => {
    const fs = 1000;
    const s = Array.from({ length: 5 }, (_, i) => 0.7 * Math.cos((2 * Math.PI * 2 * i) / 5));
    for (const algo of ['fft', 'dft'] as const) {
      const r = computeSpectrum(s, algo, fs);
      expect(r.frequencies).toHaveLength(3);
      expect(r.frequencies[2]).toBeCloseTo(400, 9);
      expect(r.magnitudes[2]).toBeCloseTo(0.7, 9);
    }
  });

  it('gives the FFT and the DFT of 192 samples the same 96 bins at FS / 192', () => {
    const signal = sine(192, 440);
    const fftSpectrum = computeSpectrum(signal, 'fft', FS);
    const dftSpectrum = computeSpectrum(signal, 'dft', FS);

    expect(fftSpectrum.frequencies).toHaveLength(96);
    expect(dftSpectrum.frequencies).toHaveLength(96);
    expect(fftSpectrum.binWidth).toBeCloseTo(FS / 192, 9);
    expect(fftSpectrum.transformLength).toBe(192);
    expect(fftSpectrum.frequencies[1]).toBeCloseTo(FS / 192, 9);
    for (let k = 0; k < 96; k++) {
      expect(fftSpectrum.frequencies[k]).toBeCloseTo(dftSpectrum.frequencies[k] ?? Number.NaN, 9);
      expect(fftSpectrum.magnitudes[k]).toBeCloseTo(dftSpectrum.magnitudes[k] ?? Number.NaN, 9);
    }
  });

  it('recovers the amplitude of a sinusoid centred on a bin', () => {
    // f = 3·FS/192 sits exactly on bin 3, where the closed-form single-sided
    // amplitude equals the sine amplitude.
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
