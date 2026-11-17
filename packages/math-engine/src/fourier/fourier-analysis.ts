/**
 * Fourier Analysis Module
 *
 * Comprehensive implementation of Fourier transform algorithms and analysis tools.
 * Includes both DFT and highly optimized FFT (Cooley-Tukey algorithm) for efficient
 * frequency domain analysis.
 *
 * Key Features:
 * - Fast Fourier Transform (FFT) with O(n log n) complexity
 * - Inverse FFT for signal reconstruction
 * - Fourier series expansion with arbitrary precision
 * - Frequency spectrum and phase analysis
 * - Power spectral density computation
 * - Windowing functions for spectral leakage reduction
 *
 * Mathematical Foundation:
 * DFT: X[k] = Σ(n=0 to N-1) x[n] * e^(-i*2π*k*n/N)
 * FFT: Divide-and-conquer recursion on even/odd samples
 *
 * @module fourier/fourier-analysis
 */

/**
 * Complex sample as a plain `{ real, imag }` pair (the element type of the
 * DFT/magnitude/phase helpers; distinct from the `Complex` class of the
 * complex-number module).
 */
export interface ComplexSample {
  /** Real part */
  readonly real: number;
  /** Imaginary part */
  readonly imag: number;
}

/**
 * FFT result containing frequency domain representation
 */
export interface FFTResult {
  /** Real components of frequency bins */
  readonly real: number[];
  /** Imaginary components of frequency bins */
  readonly imag: number[];
  /** Magnitude spectrum (amplitude at each frequency) */
  readonly magnitude: number[];
  /** Phase spectrum (phase angle at each frequency in radians) */
  readonly phase: number[];
  /** Frequency values corresponding to each bin */
  readonly frequencies: number[];
  /** Sample rate used for computation */
  readonly sampleRate: number;
}

/**
 * Configuration for Fourier series expansion
 */
export interface FourierSeriesConfig {
  /** Period of the function (T in f(x + T) = f(x)) */
  readonly period: number;
  /** Number of terms to compute (higher = better approximation) */
  readonly terms: number;
  /** Number of sample points for coefficient integration */
  readonly samples?: number;
}

/**
 * Result of Fourier series expansion
 */
export interface FourierSeriesResult {
  /** DC component (a0/2 coefficient) */
  readonly a0: number;
  /** Cosine coefficients [a1, a2, ..., an] */
  readonly an: number[];
  /** Sine coefficients [b1, b2, ..., bn] */
  readonly bn: number[];
  /** Reconstruction function to evaluate series at any point */
  readonly reconstruct: (x: number) => number;
  /** RMS error of approximation */
  readonly error: number;
}

/**
 * Window function types for spectral analysis
 */
export type WindowFunction = 'rectangular' | 'hamming' | 'hann' | 'blackman' | 'bartlett';

/**
 * Power spectral density result
 */
export interface PowerSpectralDensity {
  /** Frequency bins */
  readonly frequencies: number[];
  /** Power spectral density values */
  readonly psd: number[];
  /** Total power in signal */
  readonly totalPower: number;
}

// ============================================================================
// FAST FOURIER TRANSFORM (FFT)
// ============================================================================

/**
 * Fast Fourier Transform using Cooley-Tukey algorithm
 *
 * Returns the exact length-N Discrete Fourier Transform of the input, for any N:
 * power-of-two lengths run an iterative radix-2 Cooley-Tukey kernel, every other
 * length runs Bluestein's chirp-z algorithm on top of it. The result has N bins at
 * `k * sampleRate / N`; nothing is padded unless `options.padTo` asks for it.
 *
 * Time Complexity: O(n log n)
 * Space Complexity: O(n)
 *
 * @param signal - Input signal (real values), at least one sample
 * @param sampleRate - Sample rate in Hz (default: 1.0)
 * @param options - `padTo`: zero-pad the signal to exactly this length before the
 *   transform (bins then sit at `k * sampleRate / padTo`). Must be an integer
 *   no smaller than `signal.length`, otherwise a `RangeError` is thrown.
 * @returns FFT result with magnitude, phase, and frequency bins
 * @throws Error when the signal is empty
 * @throws RangeError when `padTo` is not an integer or is below `signal.length`
 *
 * @example
 * // Analyze a 440 Hz sine wave sampled at 8000 Hz
 * const signal = Array.from({ length: 1024 }, (_, i) =>
 *   Math.sin(2 * Math.PI * 440 * i / 8000)
 * );
 * const result = fft(signal, 8000);
 * // Find peak frequency
 * const peakIdx = result.magnitude.indexOf(Math.max(...result.magnitude));
 * console.log(`Peak at ${result.frequencies[peakIdx]} Hz`);
 */
export function fft(
  signal: number[],
  sampleRate = 1.0,
  options?: { readonly padTo?: number },
): FFTResult {
  // Validate input
  if (signal.length === 0) {
    throw new Error('Input signal cannot be empty');
  }

  const padTo = options?.padTo;
  if (padTo !== undefined && (!Number.isInteger(padTo) || padTo < signal.length)) {
    throw new RangeError(
      `padTo must be an integer >= the signal length (${signal.length}), got ${padTo}`,
    );
  }
  const n = padTo ?? signal.length;

  const reIn = new Float64Array(n);
  for (let i = 0; i < signal.length; i++) {
    reIn[i] = signal[i]!;
  }
  const { re, im } = fftTyped(reIn, new Float64Array(n));

  // Extract components
  const real = Array.from(re);
  const imag = Array.from(im);
  // re and im are the two halves of one length-N transform, so imag[k] exists for every index k of real.
  const magnitude = real.map((r, k) => Math.sqrt(r * r + imag[k]! * imag[k]!));
  const phase = real.map((r, k) => Math.atan2(imag[k]!, r));

  // Generate frequency bins
  const frequencies = Array.from({ length: n }, (_, k) => (k * sampleRate) / n);

  return {
    real,
    imag,
    magnitude,
    phase,
    frequencies,
    sampleRate,
  };
}

/**
 * FFT core operating directly on Float64Array real/imaginary parts.
 *
 * Returns the exact length-N DFT for any N: power-of-two lengths run the
 * iterative radix-2 Cooley-Tukey kernel, other lengths run Bluestein's
 * chirp-z algorithm on top of it (still O(N log N)).
 *
 * This is the typed-array-in/out fast path: it never boxes samples into
 * {real, imag} Complex objects, so callers that only need the raw
 * coefficients (e.g. powerSpectralDensity, autocorrelation) can skip that
 * allocation entirely. `fftComplex` below is a thin ComplexSample[] wrapper
 * around this core for the public ComplexSample[]-based API.
 *
 * @param reIn - Real parts of the input sequence
 * @param imIn - Imaginary parts of the input sequence (same length as reIn)
 * @returns Real and imaginary parts of the transformed sequence
 */
function fftTyped(reIn: Float64Array, imIn: Float64Array): { re: Float64Array; im: Float64Array } {
  const n = reIn.length;
  if (n <= 1) return { re: reIn, im: imIn };
  return (n & (n - 1)) === 0 ? fftRadix2(reIn, imIn) : fftBluestein(reIn, imIn);
}

/**
 * Bluestein (chirp-z) DFT for arbitrary length N.
 *
 * Uses nk = (n² + k² - (k - n)²) / 2 to rewrite the DFT as a convolution:
 * X_k = c̄_k · Σ_n (x_n c̄_n) c_{k-n} with the chirp c_n = e^{iπn²/N}. The
 * convolution runs as a cyclic convolution of length M = 2^⌈log₂(2N-1)⌉
 * through the radix-2 kernel.
 *
 * @param reIn - Real parts of the input sequence (any length N ≥ 2)
 * @param imIn - Imaginary parts of the input sequence (same length as reIn)
 * @returns Real and imaginary parts of the length-N DFT
 */
function fftBluestein(
  reIn: Float64Array,
  imIn: Float64Array,
): { re: Float64Array; im: Float64Array } {
  const n = reIn.length;
  const m = nextPowerOfTwo(2 * n - 1);

  // Chirp c_j = e^{iπ j²/N}; j² is reduced mod 2N so the angle stays small and exact.
  const chirpRe = new Float64Array(n);
  const chirpIm = new Float64Array(n);
  for (let j = 0; j < n; j++) {
    const angle = (Math.PI * ((j * j) % (2 * n))) / n;
    chirpRe[j] = Math.cos(angle);
    chirpIm[j] = Math.sin(angle);
  }

  // a_j = x_j · conj(c_j), zero-padded to M
  const aRe = new Float64Array(m);
  const aIm = new Float64Array(m);
  for (let j = 0; j < n; j++) {
    const xr = reIn[j]!;
    const xi = imIn[j]!;
    const cr = chirpRe[j]!;
    const ci = chirpIm[j]!;
    aRe[j] = xr * cr + xi * ci;
    aIm[j] = xi * cr - xr * ci;
  }

  // b_j = c_j for j in (-N, N), laid out cyclically in length M
  const bRe = new Float64Array(m);
  const bIm = new Float64Array(m);
  bRe[0] = chirpRe[0]!;
  bIm[0] = chirpIm[0]!;
  for (let j = 1; j < n; j++) {
    bRe[j] = bRe[m - j] = chirpRe[j]!;
    bIm[j] = bIm[m - j] = chirpIm[j]!;
  }

  // Cyclic convolution: IFFT(FFT(a) · FFT(b)), with IFFT(Y) = conj(FFT(conj(Y))) / M
  const fa = fftRadix2(aRe, aIm);
  const fb = fftRadix2(bRe, bIm);
  const prodRe = new Float64Array(m);
  const prodIm = new Float64Array(m);
  for (let j = 0; j < m; j++) {
    const ar = fa.re[j]!;
    const ai = fa.im[j]!;
    const br = fb.re[j]!;
    const bi = fb.im[j]!;
    prodRe[j] = ar * br - ai * bi;
    prodIm[j] = -(ar * bi + ai * br);
  }
  const conv = fftRadix2(prodRe, prodIm);

  // X_k = conj(c_k) · conv_k, where conv_k = conj(conv.re + i·conv.im) / M
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const vr = conv.re[k]! / m;
    const vi = -conv.im[k]! / m;
    const cr = chirpRe[k]!;
    const ci = chirpIm[k]!;
    re[k] = vr * cr + vi * ci;
    im[k] = vi * cr - vr * ci;
  }

  return { re, im };
}

/**
 * Precomputed radix-2 plan for one transform length: the bit-reversal
 * permutation and the twiddle factors W_n^k = e^(-2πik/n) for k < n/2.
 */
interface Radix2Plan {
  readonly rev: Uint32Array;
  readonly cos: Float64Array;
  readonly sin: Float64Array;
}

/** Plans cached by transform length; oldest entry is evicted past the cap. */
const RADIX2_PLAN_CACHE_LIMIT = 16;
const radix2Plans = new Map<number, Radix2Plan>();

function getRadix2Plan(n: number): Radix2Plan {
  const cached = radix2Plans.get(n);
  if (cached) return cached;

  // Incremental bit reversal: rev[i] = rev[i >> 1] >> 1 with the low bit of i moved to the top.
  const bits = Math.log2(n) | 0;
  const rev = new Uint32Array(n);
  for (let i = 1; i < n; i++) {
    rev[i] = (rev[i >> 1]! >> 1) | ((i & 1) << (bits - 1));
  }

  const half = n / 2;
  const cos = new Float64Array(half);
  const sin = new Float64Array(half);
  for (let k = 0; k < half; k++) {
    const angle = (-2 * Math.PI * k) / n;
    cos[k] = Math.cos(angle);
    sin[k] = Math.sin(angle);
  }

  const plan: Radix2Plan = { rev, cos, sin };
  if (radix2Plans.size >= RADIX2_PLAN_CACHE_LIMIT) {
    const oldest = radix2Plans.keys().next().value;
    if (oldest !== undefined) radix2Plans.delete(oldest);
  }
  radix2Plans.set(n, plan);
  return plan;
}

/**
 * Iterative radix-2 Cooley-Tukey kernel (cached bit-reversal permutation +
 * table-driven butterfly computation).
 *
 * @param reIn - Real parts of the input sequence (length must be a power of 2)
 * @param imIn - Imaginary parts of the input sequence (same length as reIn)
 * @returns Real and imaginary parts of the transformed sequence
 */
function fftRadix2(reIn: Float64Array, imIn: Float64Array): { re: Float64Array; im: Float64Array } {
  const n = reIn.length;
  if (n <= 1) return { re: reIn, im: imIn };
  if ((n & (n - 1)) !== 0) {
    throw new RangeError(`Radix-2 FFT requires a power-of-two length, got ${n}`);
  }

  const { rev, cos, sin } = getRadix2Plan(n);
  const re = new Float64Array(n);
  const im = new Float64Array(n);

  // Bit-reversal permutation from the cached table
  for (let i = 0; i < n; i++) {
    const r = rev[i]!;
    re[r] = reIn[i]!;
    im[r] = imIn[i]!;
  }

  // Butterfly computation with table-driven twiddles W_size^k = W_n^(k·n/size)
  for (let size = 2; size <= n; size *= 2) {
    const halfSize = size / 2;
    const stride = n / size;

    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < halfSize; k++) {
        const twRe = cos[k * stride]!;
        const twIm = sin[k * stride]!;

        const evenIdx = start + k;
        const oddIdx = start + k + halfSize;

        // twiddle * odd
        const tRe = twRe * re[oddIdx]! - twIm * im[oddIdx]!;
        const tIm = twRe * im[oddIdx]! + twIm * re[oddIdx]!;

        re[oddIdx] = re[evenIdx]! - tRe;
        im[oddIdx] = im[evenIdx]! - tIm;
        re[evenIdx] = re[evenIdx]! + tRe;
        im[evenIdx] = im[evenIdx]! + tIm;
      }
    }
  }

  return { re, im };
}

/**
 * Real-signal fast path: runs the typed-array FFT core on a real signal at its
 * exact length, skipping the ComplexSample[] boxing of `fftComplex()`.
 *
 * @param signal - Real-valued input signal
 * @returns Real and imaginary parts of the length-N transform
 */
function fftRealTyped(signal: number[]): { re: Float64Array; im: Float64Array } {
  const reIn = Float64Array.from(signal);
  return fftTyped(reIn, new Float64Array(signal.length));
}

/**
 * FFT implementation for complex input
 *
 * Exact length-N DFT of `x` (any N). Thin ComplexSample[]-boxing wrapper around
 * the typed-array core (`fftTyped`) to preserve the public ComplexSample[] API.
 *
 * @param x - Complex input sequence
 * @returns Complex output sequence
 */
function fftComplex(x: ComplexSample[]): ComplexSample[] {
  const n = x.length;
  if (n <= 1) return x;

  const reIn = new Float64Array(n);
  const imIn = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const xi = x[i]!;
    reIn[i] = xi.real;
    imIn[i] = xi.imag;
  }

  const { re, im } = fftTyped(reIn, imIn);

  // Convert back to Complex array
  const result: ComplexSample[] = Array(n);
  for (let i = 0; i < n; i++) {
    result[i] = { real: re[i]!, imag: im[i]! };
  }

  return result;
}

/**
 * Inverse Fast Fourier Transform
 *
 * Converts frequency domain representation back to time domain.
 * Uses the relationship: IFFT(X) = conj(FFT(conj(X))) / N. Any length N is
 * accepted: the result is the exact length-N inverse DFT (real part).
 *
 * Time Complexity: O(n log n)
 *
 * @param real - Real components from FFT
 * @param imag - Imaginary components from FFT
 * @returns Reconstructed signal
 *
 * @example
 * const signal = [1, 2, 3, 4];
 * const spectrum = fft(signal);
 * const reconstructed = ifft(spectrum.real, spectrum.imag);
 * // reconstructed ≈ [1, 2, 3, 4]
 */
export function ifft(real: number[], imag: number[]): number[] {
  if (real.length !== imag.length) {
    throw new Error('Real and imaginary arrays must have same length');
  }

  const n = real.length;

  // Create complex conjugate
  const conjugate: ComplexSample[] = real.map((r, i) => ({
    real: r,
    imag: -(imag[i] ?? 0),
  }));

  // Apply FFT to conjugate
  const result = fftComplex(conjugate);

  // Conjugate result and scale by 1/N
  return result.map((c) => c.real / n);
}

// ============================================================================
// DISCRETE FOURIER TRANSFORM (DFT)
// ============================================================================

/**
 * Direct Discrete Fourier Transform
 *
 * Naive O(n²) implementation useful for small signals or verification.
 * Computes DFT using direct summation formula.
 *
 * Time Complexity: O(n²)
 *
 * @param signal - Input signal
 * @returns Complex frequency domain representation
 *
 * @example
 * const signal = [1, 0, -1, 0];
 * const spectrum = dft(signal);
 */
export function dft(signal: number[]): ComplexSample[] {
  const n = signal.length;
  const result: ComplexSample[] = Array(n);

  for (let k = 0; k < n; k++) {
    let real = 0;
    let imag = 0;

    for (let t = 0; t < n; t++) {
      const angle = (-2 * Math.PI * k * t) / n;
      real += signal[t]! * Math.cos(angle);
      imag += signal[t]! * Math.sin(angle);
    }

    result[k] = { real, imag };
  }

  return result;
}

/**
 * Inverse Discrete Fourier Transform
 *
 * @param spectrum - Complex frequency domain data
 * @returns Time domain signal
 */
export function idft(spectrum: ComplexSample[]): number[] {
  const n = spectrum.length;
  const result: number[] = Array(n);

  for (let t = 0; t < n; t++) {
    let sum = 0;

    for (let k = 0; k < n; k++) {
      const angle = (2 * Math.PI * k * t) / n;
      const spec = spectrum[k]!;
      sum += spec.real * Math.cos(angle) - spec.imag * Math.sin(angle);
    }

    result[t] = sum / n;
  }

  return result;
}

// ============================================================================
// FOURIER SERIES EXPANSION
// ============================================================================

/**
 * Fourier Series Expansion
 *
 * Approximates a periodic function as a sum of sines and cosines:
 * f(x) ≈ a0/2 + Σ(n=1 to N) [an*cos(nωx) + bn*sin(nωx)]
 * where ω = 2π/T
 *
 * Coefficients computed using numerical integration (trapezoidal rule):
 * a0 = (2/T) ∫ f(x) dx
 * an = (2/T) ∫ f(x)*cos(nωx) dx
 * bn = (2/T) ∫ f(x)*sin(nωx) dx
 *
 * @param func - Periodic function to approximate
 * @param config - Configuration (period, terms, samples)
 * @returns Fourier series coefficients and reconstruction function
 *
 * @example
 * // Square wave with period 2π
 * const squareWave = (x: number) => (Math.sin(x) >= 0 ? 1 : -1);
 * const series = fourierSeries(squareWave, { period: 2 * Math.PI, terms: 10 });
 * const approx = series.reconstruct(Math.PI / 4);
 */
export function fourierSeries(
  func: (x: number) => number,
  config: FourierSeriesConfig,
): FourierSeriesResult {
  const { period, terms, samples = 1000 } = config;

  // Validate input
  if (period <= 0) {
    throw new Error('Period must be positive');
  }
  if (terms <= 0) {
    throw new Error('Number of terms must be positive');
  }

  const omega = (2 * Math.PI) / period;
  const dx = period / samples;

  // Pre-compute all f(x) values once (reused across all n)
  const xValues = new Float64Array(samples);
  const fxValues = new Float64Array(samples);
  for (let i = 0; i < samples; i++) {
    xValues[i] = i * dx;
    fxValues[i] = func(xValues[i]!);
  }

  // Compute a0 (DC component)
  let a0 = 0;
  for (let i = 0; i < samples; i++) {
    a0 += fxValues[i]!;
  }
  a0 = (2 * a0) / samples;

  // Compute an and bn coefficients
  const an: number[] = Array(terms);
  const bn: number[] = Array(terms);

  for (let n = 1; n <= terms; n++) {
    let anSum = 0;
    let bnSum = 0;

    for (let i = 0; i < samples; i++) {
      const nwx = n * omega * xValues[i]!;
      anSum += fxValues[i]! * Math.cos(nwx);
      bnSum += fxValues[i]! * Math.sin(nwx);
    }

    an[n - 1] = (2 * anSum) / samples;
    bn[n - 1] = (2 * bnSum) / samples;
  }

  // Create reconstruction function
  const reconstruct = (x: number): number => {
    let sum = a0 / 2;

    for (let n = 1; n <= terms; n++) {
      sum += (an[n - 1] ?? 0) * Math.cos(n * omega * x);
      sum += (bn[n - 1] ?? 0) * Math.sin(n * omega * x);
    }

    return sum;
  };

  // Compute RMS error
  let errorSum = 0;
  for (let i = 0; i < samples; i++) {
    const x = i * dx;
    const diff = func(x) - reconstruct(x);
    errorSum += diff * diff;
  }
  const error = Math.sqrt(errorSum / samples);

  return { a0, an, bn, reconstruct, error };
}

// ============================================================================
// SPECTRAL ANALYSIS
// ============================================================================

/**
 * Apply window function to signal
 *
 * Reduces spectral leakage by tapering signal edges to zero.
 *
 * @param signal - Input signal
 * @param windowType - Type of window function
 * @param symmetric - `true` (default) for the symmetric form (denominator N-1, for
 *   filter design); `false` for the periodic form (denominator N, for spectral analysis)
 * @returns Windowed signal
 *
 * @example
 * const windowed = applyWindow(signal, 'hamming');
 * const spectrum = fft(windowed);
 */
export function applyWindow(
  signal: number[],
  windowType: WindowFunction = 'hann',
  symmetric = true,
): number[] {
  const n = signal.length;
  const window = generateWindow(n, windowType, symmetric);

  return signal.map((value, i) => value * (window[i] ?? 1));
}

/**
 * Generate window function
 *
 * @param n - Window length
 * @param windowType - Type of window
 * @param symmetric - Symmetric (denominator N-1) or periodic (denominator N) form
 * @returns Window coefficients; a window of length 1 is `[1]`
 */
function generateWindow(n: number, windowType: WindowFunction, symmetric: boolean): number[] {
  if (n <= 1) return Array<number>(Math.max(n, 0)).fill(1);

  const window: number[] = Array(n);
  const denom = symmetric ? n - 1 : n;

  for (let i = 0; i < n; i++) {
    switch (windowType) {
      case 'rectangular':
        window[i] = 1;
        break;

      case 'hamming':
        window[i] = 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / denom);
        break;

      case 'hann':
        window[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / denom));
        break;

      case 'blackman':
        window[i] =
          0.42 -
          0.5 * Math.cos((2 * Math.PI * i) / denom) +
          0.08 * Math.cos((4 * Math.PI * i) / denom);
        break;

      case 'bartlett':
        window[i] = 1 - Math.abs((2 * i) / denom - 1);
        break;

      default:
        window[i] = 1;
    }
  }

  return window;
}

/**
 * Compute Power Spectral Density
 *
 * Estimates the power distribution across frequencies with one windowed
 * periodogram of the whole signal (no segmenting or averaging).
 *
 * PSD[k] = |X[k]|² / (Fs * N)
 *
 * @param signal - Input signal
 * @param sampleRate - Sample rate in Hz
 * @param windowType - Window function to apply (periodic form)
 * @returns Power spectral density
 * @throws Error when the signal is empty
 *
 * @example
 * const psd = powerSpectralDensity(signal, 1000, 'hamming');
 * console.log(`Total power: ${psd.totalPower}`);
 */
export function powerSpectralDensity(
  signal: number[],
  sampleRate = 1.0,
  windowType: WindowFunction = 'hann',
): PowerSpectralDensity {
  if (signal.length === 0) {
    throw new Error('Input signal cannot be empty');
  }

  // Apply the periodic window form (denominator N), the correct one for spectral estimation
  const windowed = applyWindow(signal, windowType, false);

  // Compute FFT via the typed-array fast path (skips ComplexSample[] boxing —
  // this function only needs |X[k]|² and the frequency bins, not the
  // full magnitude/phase ComplexSample[] result that fft() builds).
  const { re, im } = fftRealTyped(windowed);
  const n = re.length;

  // Compute PSD: |X[k]|² / (Fs * N)
  const psd = new Array<number>(n);
  for (let k = 0; k < n; k++) {
    const magSq = re[k]! * re[k]! + im[k]! * im[k]!;
    psd[k] = magSq / (sampleRate * n);
  }

  // Total power (Parseval's theorem)
  const totalPower = psd.reduce((sum, p) => sum + p, 0);

  // Only return positive frequencies (0 to Nyquist)
  const halfN = Math.floor(n / 2) + 1;
  const frequencies = Array.from({ length: halfN }, (_, k) => (k * sampleRate) / n);
  const psdHalf = psd.slice(0, halfN);

  return {
    frequencies,
    psd: psdHalf,
    totalPower,
  };
}

/**
 * Find dominant frequencies in signal
 *
 * @param signal - Input signal
 * @param sampleRate - Sample rate in Hz
 * @param numPeaks - Number of peaks to return
 * @returns Array of {frequency, magnitude} objects
 *
 * @example
 * const peaks = findDominantFrequencies(signal, 8000, 5);
 * console.log(`Top frequency: ${peaks[0].frequency} Hz`);
 */
export function findDominantFrequencies(
  signal: number[],
  sampleRate = 1.0,
  numPeaks = 5,
): Array<{ frequency: number; magnitude: number }> {
  const spectrum = fft(signal, sampleRate);

  // Only consider positive frequencies (up to Nyquist)
  const halfN = Math.floor(spectrum.magnitude.length / 2);
  const magnitudes = spectrum.magnitude.slice(0, halfN);
  const frequencies = spectrum.frequencies.slice(0, halfN);

  // Find peaks
  const peaks: Array<{ frequency: number; magnitude: number }> = [];

  for (let i = 1; i < magnitudes.length - 1; i++) {
    const prev = magnitudes[i - 1] ?? 0;
    const curr = magnitudes[i] ?? 0;
    const next = magnitudes[i + 1] ?? 0;

    // Local maximum
    if (curr > prev && curr > next) {
      peaks.push({
        frequency: frequencies[i] ?? 0,
        magnitude: curr,
      });
    }
  }

  // Sort by magnitude and return top peaks
  peaks.sort((a, b) => b.magnitude - a.magnitude);
  return peaks.slice(0, numPeaks);
}

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/**
 * Find next power of two greater than or equal to n
 */
function nextPowerOfTwo(n: number): number {
  if (n <= 0) return 1;
  return 2 ** Math.ceil(Math.log2(n));
}

/**
 * Compute magnitude spectrum from complex values
 */
export function magnitude(complex: ComplexSample[]): number[] {
  return complex.map((c) => Math.sqrt(c.real * c.real + c.imag * c.imag));
}

/**
 * Compute phase spectrum from complex values
 */
export function phase(complex: ComplexSample[]): number[] {
  return complex.map((c) => Math.atan2(c.imag, c.real));
}

/**
 * Convert spectrum to decibels
 *
 * dB = 20 * log10(magnitude)
 *
 * @param magnitudes - Magnitude spectrum
 * @param reference - Reference value (default: 1.0)
 * @returns Magnitude in dB
 */
export function toDecibels(magnitudes: number[], reference = 1.0): number[] {
  return magnitudes.map((mag) => {
    const ratio = mag / reference;
    return ratio > 0 ? 20 * Math.log10(ratio) : -Infinity;
  });
}

/**
 * Zero-pad signal to specified length
 */
export function zeroPad(signal: number[], length: number): number[] {
  if (length <= signal.length) return signal;
  return [...signal, ...Array(length - signal.length).fill(0)];
}

/**
 * Compute the linear autocorrelation using FFT
 *
 * R[k] = Σ x[n] * x[n+k] for lags k = 0 … N-1 (N = signal length). The signal is
 * zero-padded to a power of two ≥ 2N-1 so the circular correlation computed by the
 * FFT has no wrap-around terms.
 *
 * @param signal - Input signal
 * @returns Autocorrelation sequence of length N
 */
export function autocorrelation(signal: number[]): number[] {
  const len = signal.length;
  if (len === 0) return [];

  const n = nextPowerOfTwo(2 * len - 1);
  const reIn = new Float64Array(n);
  for (let i = 0; i < len; i++) {
    reIn[i] = signal[i]!;
  }
  const { re, im } = fftTyped(reIn, new Float64Array(n));

  // Compute power spectrum |X[k]|² (as a real-valued signal, imag = 0)
  const powerRe = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    powerRe[k] = re[k]! * re[k]! + im[k]! * im[k]!;
  }
  const powerIm = new Float64Array(n); // Zero-initialized

  // Inverse FFT of power spectrum gives autocorrelation.
  // Equivalent to ifft(power, zeros): IFFT(X) = conj(FFT(conj(X)))/N, and
  // since the imaginary part is zero, conj(X) === X here.
  const { re: outRe } = fftTyped(powerRe, powerIm);
  const result = new Array<number>(len);
  for (let k = 0; k < len; k++) {
    result[k] = outRe[k]! / n;
  }
  return result;
}
