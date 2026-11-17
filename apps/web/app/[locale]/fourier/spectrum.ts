import { dft, fft } from '@nextcalc/math-engine/fourier';

export type FourierAlgorithm = 'fft' | 'dft';

export type GeneratedSignalKind = 'sine' | 'square' | 'sawtooth' | 'music' | 'noise';

/**
 * Where the analysed signal comes from: a generator re-run whenever its
 * parameters change, or values the user typed, which nothing overwrites.
 */
export type SignalSource =
  | { kind: GeneratedSignalKind; seed: number }
  | { kind: 'custom'; values: number[] };

export interface SignalParams {
  sampleSize: number;
  sampleRate: number;
  frequency1: number;
  frequency2: number;
  amplitude1: number;
  amplitude2: number;
}

export interface SpectrumResult {
  /** Bin centre frequencies in Hz, DC up to (excluding) Nyquist. */
  frequencies: number[];
  /** Single-sided amplitude per bin, in the units of the input signal. */
  magnitudes: number[];
  /** Phase per bin in radians, in (-π, π]. */
  phases: number[];
  /** Spacing between adjacent bins in Hz. */
  binWidth: number;
  /** Number of points the transform ran on (the FFT pads to a power of two). */
  transformLength: number;
}

/** Deterministic PRNG (mulberry32) so a noise signal stays fixed until the user asks for a new one. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Samples one of the preset signals and normalises its peak to 1. */
export function generateSignal(
  kind: GeneratedSignalKind,
  params: SignalParams,
  seed = 1,
): number[] {
  const { sampleSize, sampleRate, frequency1, frequency2, amplitude1, amplitude2 } = params;
  const random = mulberry32(seed);
  const samples: number[] = [];

  for (let i = 0; i < sampleSize; i++) {
    // Phase over one window for the shape presets, seconds for the tonal presets.
    const t = (2 * Math.PI * i) / sampleSize;
    const tSeconds = i / sampleRate;

    switch (kind) {
      case 'sine':
        samples.push(
          amplitude1 * Math.sin(2 * Math.PI * frequency1 * tSeconds) +
            amplitude2 * Math.sin(2 * Math.PI * frequency2 * tSeconds),
        );
        break;
      case 'square':
        // First four odd harmonics of a square wave.
        samples.push(Math.sin(t) + Math.sin(3 * t) / 3 + Math.sin(5 * t) / 5 + Math.sin(7 * t) / 7);
        break;
      case 'sawtooth':
        samples.push(2 * (t / (2 * Math.PI) - Math.floor(t / (2 * Math.PI) + 0.5)));
        break;
      case 'music':
        // C major triad: C4, E4, G4.
        samples.push(
          0.8 * Math.sin(2 * Math.PI * 261.63 * tSeconds) +
            0.6 * Math.sin(2 * Math.PI * 329.63 * tSeconds) +
            0.5 * Math.sin(2 * Math.PI * 392.0 * tSeconds),
        );
        break;
      case 'noise':
        samples.push(random() * 2 - 1);
        break;
    }
  }

  let maxAmp = 0;
  for (const v of samples) maxAmp = Math.max(maxAmp, Math.abs(v));
  return maxAmp > 0 ? samples.map((v) => v / maxAmp) : samples;
}

/**
 * Single-sided amplitude spectrum of a real signal.
 *
 * The FFT zero-pads to the next power of two `n`, so its bins sit at
 * `k · fs / n`; the DFT runs on the signal as given, with bins at `k · fs / L`.
 * Both are scaled by the original length `L` (the number of non-zero samples),
 * so a sinusoid of amplitude A centred on a bin reads A, and the DC bin is not doubled.
 */
export function computeSpectrum(
  inputSignal: number[],
  algo: FourierAlgorithm,
  sampleRate: number,
): SpectrumResult {
  const length = inputSignal.length;
  if (length === 0) {
    return { frequencies: [], magnitudes: [], phases: [], binWidth: 0, transformLength: 0 };
  }

  const scale = (k: number) => (k === 0 ? 1 : 2) / length;

  if (algo === 'fft') {
    const result = fft(inputSignal, sampleRate);
    const n = result.frequencies.length;
    const half = n / 2;
    return {
      frequencies: result.frequencies.slice(0, half),
      magnitudes: result.magnitude.slice(0, half).map((mag, k) => mag * scale(k)),
      phases: result.phase.slice(0, half),
      binWidth: sampleRate / n,
      transformLength: n,
    };
  }

  const bins = dft(inputSignal);
  const half = Math.floor(length / 2);
  const frequencies: number[] = [];
  const magnitudes: number[] = [];
  const phases: number[] = [];
  for (let k = 0; k < half; k++) {
    const bin = bins[k];
    if (!bin) continue;
    frequencies.push((k * sampleRate) / length);
    magnitudes.push(Math.hypot(bin.real, bin.imag) * scale(k));
    phases.push(Math.atan2(bin.imag, bin.real));
  }
  return {
    frequencies,
    magnitudes,
    phases,
    binWidth: sampleRate / length,
    transformLength: length,
  };
}
