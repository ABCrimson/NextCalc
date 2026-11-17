/**
 * Complex Number Class
 *
 * Immutable implementation of complex numbers with comprehensive mathematical operations.
 * Supports arithmetic, trigonometric, exponential, and logarithmic functions.
 *
 * All operations return new Complex instances, preserving immutability.
 *
 * @module complex
 */

/**
 * Largest x for which the cosh and sinh products are formed directly; above it
 * e^|x| is split as e^(|x|/2)·e^(|x|/2) so that a finite result is not lost to
 * an overflowing intermediate (cosh 710.5 already exceeds Number.MAX_VALUE).
 */
const DIRECT_EXP_LIMIT = 709;

/**
 * Exact power-of-two scale (2^-520) for products of finite parts whose partial
 * products overflow: scaled twice, every product of two finite doubles fits.
 */
const PRODUCT_SCALE = 2 ** -520;

/**
 * cosh(x)·c and sinh(x)·s for a real x and finite factors c, s, without an
 * intermediate overflow when the products themselves are representable.
 * For |x| > 709, e^-|x| is below one ulp of e^|x|, so cosh x = |sinh x| = e^|x|/2.
 */
function coshSinhTimes(x: number, c: number, s: number): [number, number] {
  if (Math.abs(x) <= DIRECT_EXP_LIMIT) {
    return [Math.cosh(x) * c, Math.sinh(x) * s];
  }
  const half = Math.exp(Math.abs(x) / 2);
  const coshHalf = half / 2;
  return [coshHalf * c * half, Math.sign(x) * coshHalf * s * half];
}

/**
 * Real and imaginary parts of sinh(x + iy) (C11 G.6.2.5). On the real axis
 * the imaginary part is cosh(x)·y = y, a zero of the sign of y, even when
 * cosh x overflows.
 */
function sinhParts(x: number, y: number): [number, number] {
  if (y === 0) {
    return [Math.sinh(x), y];
  }
  const [im, re] = coshSinhTimes(x, Math.sin(y), Math.cos(y));
  return [re, im];
}

/**
 * Real and imaginary parts of cosh(x + iy) (C11 G.6.2.4). On the real axis
 * the imaginary part is sinh(x)·y, a zero of the sign of x·y, even when
 * sinh x overflows.
 */
function coshParts(x: number, y: number): [number, number] {
  if (y === 0) {
    const sh = Math.sinh(x);
    return [Math.cosh(x), Number.isFinite(sh) ? sh * y : Math.sign(x) * y];
  }
  return coshSinhTimes(x, Math.cos(y), Math.sin(y));
}

/**
 * Infinity in the direction t of a recovered product: a zero component stays
 * zero (keeping its sign), any other component becomes ±Infinity.
 */
function inflate(t: number): number {
  return t === 0 ? t : t * Infinity;
}

/** Copies the sign of `sign` (including the sign of zero) onto |magnitude|. */
function copySign(magnitude: number, sign: number): number {
  const negative = sign < 0 || Object.is(sign, -0);
  return negative ? -Math.abs(magnitude) : Math.abs(magnitude);
}

/** Unit-direction stand-in for one part of an infinite operand (C11 G.5.1). */
function unitPart(x: number): number {
  return copySign(Math.abs(x) === Infinity ? 1 : 0, x);
}

/**
 * Immutable complex number class.
 *
 * Represents a complex number in the form a + bi where:
 * - a is the real part
 * - b is the imaginary part
 * - i is the imaginary unit (i² = -1)
 *
 * Overflow follows C11 Annex G (ISO/IEC 9899:2011 G.5, G.6): a part may be
 * ±Infinity, and a result whose magnitude exceeds Number.MAX_VALUE is a
 * complex infinity (`isInfinite()` is true) rather than an exception. NaN
 * never enters a Complex: a NaN part, and an operation whose result would
 * have one (such as ∞ - ∞ or ∞·0), throws a RangeError naming the operation.
 *
 * @example
 * const z1 = new Complex(3, 4);
 * const z2 = Complex.fromPolar(5, Math.PI / 2);
 * const sum = z1.add(z2);
 * console.log(sum.toString()); // "3.0000000000000004+9i"
 * new Complex(1000, 0).exp().isInfinite() // true
 */
export class Complex {
  /** Real part of the complex number */
  public readonly real: number;

  /** Imaginary part of the complex number */
  public readonly imag: number;

  /**
   * Creates a new complex number.
   *
   * @param real - Real part (may be ±Infinity)
   * @param imag - Imaginary part (may be ±Infinity)
   * @throws {RangeError} If either part is NaN
   */
  constructor(real: number, imag: number) {
    if (Number.isNaN(real) || Number.isNaN(imag)) {
      throw new RangeError('Complex: real and imaginary parts must not be NaN');
    }

    this.real = real;
    this.imag = imag;
  }

  /**
   * Builds the result of `operation`, throwing a RangeError that names the
   * operation when a part is NaN (an undefined result such as ∞ - ∞ or ∞·0).
   */
  static #result(real: number, imag: number, operation: string): Complex {
    if (Number.isNaN(real) || Number.isNaN(imag)) {
      throw new RangeError(`Complex.${operation}: the result is undefined (NaN)`);
    }
    return new Complex(real, imag);
  }

  /**
   * Creates a complex number from polar coordinates.
   *
   * @param r - Magnitude (radius)
   * @param theta - Angle in radians (argument/phase)
   * @returns Complex number with given polar coordinates
   *
   * @example
   * Complex.fromPolar(1, Math.PI / 2) // 0+1i
   * Complex.fromPolar(5, 0) // 5+0i
   */
  static fromPolar(r: number, theta: number): Complex {
    if (!Number.isFinite(r) || !Number.isFinite(theta)) {
      throw new Error('Complex.fromPolar: r and theta must be finite numbers');
    }

    if (r < 0) {
      throw new Error('Complex.fromPolar: Magnitude must be non-negative');
    }

    return new Complex(r * Math.cos(theta), r * Math.sin(theta));
  }

  /** The imaginary unit i (0 + 1i) */
  static readonly i = new Complex(0, 1);

  /** Zero (0 + 0i) */
  static readonly zero = new Complex(0, 0);

  /** One (1 + 0i) */
  static readonly one = new Complex(1, 0);

  /**
   * The projected complex infinity, +∞ + 0i (the value C11 `cproj` maps every
   * infinity to). Returned where an overflow leaves no reliable direction.
   */
  static readonly infinity = new Complex(Infinity, 0);

  /**
   * Gets the magnitude (absolute value, modulus) of the complex number.
   *
   * Magnitude is sqrt(real² + imag²)
   */
  get magnitude(): number {
    return Math.hypot(this.real, this.imag);
  }

  /**
   * Gets the argument (phase, angle) of the complex number in radians.
   *
   * Returns the angle in the range [-π, π].
   */
  get argument(): number {
    return Math.atan2(this.imag, this.real);
  }

  /**
   * Gets the complex conjugate.
   *
   * The conjugate of a + bi is a - bi.
   */
  get conjugate(): Complex {
    return new Complex(this.real, -this.imag);
  }

  /**
   * Adds another complex number to this one.
   *
   * (a + bi) + (c + di) = (a + c) + (b + d)i
   *
   * @param other - Complex number to add
   * @returns Sum as a new Complex instance
   */
  add(other: Complex): Complex {
    return Complex.#result(this.real + other.real, this.imag + other.imag, 'add');
  }

  /**
   * Subtracts another complex number from this one.
   *
   * (a + bi) - (c + di) = (a - c) + (b - d)i
   *
   * @param other - Complex number to subtract
   * @returns Difference as a new Complex instance
   */
  subtract(other: Complex): Complex {
    return Complex.#result(this.real - other.real, this.imag - other.imag, 'subtract');
  }

  /**
   * Multiplies this complex number by another.
   *
   * (a + bi)(c + di) = (ac - bd) + (ad + bc)i
   *
   * When that formula yields a NaN part, the product is recovered as in the
   * C11 Annex G multiplication example (G.5.1): an infinite operand is
   * replaced by its unit direction and the result is inflated to infinity
   * along the recovered direction, so (∞ + 0i)(1 + i) = ∞ + ∞i and
   * (∞ + ∞i)(1 + i) = 0 + ∞i. For finite operands, every part that comes out
   * non-finite because a partial product overflowed (ac or bd, ad or bc) is
   * recomputed at an exact power-of-two scale, so a representable part stays
   * finite: (2^512 + 2^510 i)² = 15·2^1020 + 2^1023 i.
   *
   * @param other - Complex number to multiply by
   * @returns Product as a new Complex instance
   * @throws {RangeError} If the product is undefined (an infinity times zero)
   */
  multiply(other: Complex): Complex {
    const { real: a, imag: b } = this;
    const { real: c, imag: d } = other;
    const real = a * c - b * d;
    const imag = a * d + b * c;
    if (Number.isFinite(real) && Number.isFinite(imag)) {
      return new Complex(real, imag);
    }

    if (!this.isFinite() || !other.isFinite()) {
      if (!Number.isNaN(real) && !Number.isNaN(imag)) {
        return new Complex(real, imag);
      }
      const [ua, ub] = this.isFinite() ? [a, b] : [unitPart(a), unitPart(b)];
      const [uc, ud] = other.isFinite() ? [c, d] : [unitPart(c), unitPart(d)];
      const tReal = ua * uc - ub * ud;
      const tImag = ua * ud + ub * uc;
      if (tReal === 0 && tImag === 0) {
        throw new RangeError('Complex.multiply: the result is undefined (infinity times zero)');
      }
      return Complex.#result(inflate(tReal), inflate(tImag), 'multiply');
    }

    // Finite operands: ac or bd (ad or bc) overflowed
    const sa = a * PRODUCT_SCALE;
    const sb = b * PRODUCT_SCALE;
    const sc = c * PRODUCT_SCALE;
    const sd = d * PRODUCT_SCALE;
    const unscale = 1 / PRODUCT_SCALE;
    const scaledReal = Number.isFinite(real) ? real : (sa * sc - sb * sd) * unscale * unscale;
    const scaledImag = Number.isFinite(imag) ? imag : (sa * sd + sb * sc) * unscale * unscale;
    return Complex.#result(scaledReal, scaledImag, 'multiply');
  }

  /**
   * Divides this complex number by another.
   *
   * (a + bi) / (c + di) = [(a + bi)(c - di)] / (c² + d²), evaluated with
   * Smith's algorithm: the divisor is scaled by its larger component, so
   * c² + d² is never formed and cannot underflow or overflow.
   *
   * @param other - Complex number to divide by
   * @returns Quotient as a new Complex instance
   * @throws {Error} If dividing by zero
   * @throws {RangeError} If the quotient is undefined (such as ∞/∞)
   */
  divide(other: Complex): Complex {
    if (other.isZero()) {
      throw new Error('Complex.divide: Division by zero');
    }

    const { real: a, imag: b } = this;
    const { real: c, imag: d } = other;

    if (Math.abs(c) >= Math.abs(d)) {
      const r = d / c;
      const den = c + d * r;
      return Complex.#result((a + b * r) / den, (b - a * r) / den, 'divide');
    }

    const r = c / d;
    const den = c * r + d;
    return Complex.#result((a * r + b) / den, (b * r - a) / den, 'divide');
  }

  /**
   * Negates this complex number.
   *
   * -(a + bi) = -a - bi
   *
   * @returns Negated complex number
   */
  negate(): Complex {
    return new Complex(-this.real, -this.imag);
  }

  /**
   * Scales this complex number by a real scalar.
   *
   * k(a + bi) = ka + kbi
   *
   * @param scalar - Real number to scale by
   * @returns Scaled complex number
   */
  scale(scalar: number): Complex {
    if (!Number.isFinite(scalar)) {
      throw new Error('Complex.scale: Scalar must be a finite number');
    }

    return Complex.#result(this.real * scalar, this.imag * scalar, 'scale');
  }

  /**
   * Raises this complex number to an arbitrary power.
   *
   * Integer exponents use binary exponentiation (square-and-multiply,
   * O(log n) multiplications), which stays exact for Gaussian integers while
   * the parts remain below 2^53; negative n inverts the positive power.
   * When the base is infinite or an intermediate power overflows, the
   * direction of the result is lost, and the integer power is
   * `Complex.infinity`; a
   * negative power whose positive counterpart overflows is zero, and one whose
   * positive counterpart underflows to zero is `Complex.infinity`.
   * Non-integer and complex exponents use the principal branch:
   * z^w = exp(w · Log z), where Log z = ln|z| + i·Arg(z), Arg(z) ∈ [-π, π]
   * (-π only on a -0 imaginary part).
   *
   * @param exponent - Real or complex exponent
   * @returns This complex number raised to the given power (principal value)
   * @throws {Error} If the base is zero and the exponent is not a positive real
   *
   * @example
   * new Complex(0, 1).pow(2)         // -1+0i (i² = -1)
   * new Complex(1, 1).pow(3)         // -2+2i
   * Complex.i.pow(Complex.i)         // e^(-π/2) ≈ 0.2079 (i^i, principal value)
   * new Complex(-1, 0).pow(0.5)      // ~0+1i (principal square root)
   */
  pow(exponent: number | Complex): Complex {
    // Complex or non-integer real exponent: principal branch z^w = exp(w·Log z)
    if (exponent instanceof Complex || !Number.isInteger(exponent)) {
      const w = exponent instanceof Complex ? exponent : new Complex(exponent, 0);
      if (this.real === 0 && this.imag === 0) {
        if (w.imag === 0 && w.real > 0) {
          return Complex.zero; // 0^positive-real = 0
        }
        throw new Error('Complex.pow: 0 cannot be raised to a non-positive or complex power');
      }
      return w.multiply(this.ln()).exp();
    }

    const n = exponent;
    if (n === 0) {
      return Complex.one;
    }

    if (n < 0) {
      const positive = this.pow(-n);
      // A non-zero base whose positive power underflowed to zero
      if (positive.isZero() && !this.isZero()) {
        return Complex.infinity;
      }
      return Complex.one.divide(positive);
    }

    let result: Complex = Complex.one;
    let base: Complex = this;
    let remaining = n;
    while (remaining > 0) {
      if (remaining % 2 === 1) {
        result = result.multiply(base);
      }
      remaining = Math.floor(remaining / 2);
      if (remaining > 0) {
        base = base.multiply(base);
      }
      if (!result.isFinite() || !base.isFinite()) {
        return Complex.infinity;
      }
    }
    return result;
  }

  /**
   * Computes the principal square root of this complex number.
   *
   * Uses Kahan's cartesian formula for z = a + bi: with t = √((|a| + |z|)/2),
   * √z = t + i·b/(2t) when a ≥ 0, and |b|/(2t) + i·sign(b)·t when a < 0.
   * No trigonometry is involved, so √(-4) is exactly 2i and accuracy holds
   * next to the negative real axis. The branch cut lies on that axis, and a
   * -0 imaginary part selects the lower side (√(-4 - 0i) = -2i).
   * An infinite operand follows C11 G.6.4.2: √(a ± ∞i) = +∞ ± ∞i,
   * √(+∞ + bi) = +∞ + 0i and √(-∞ + bi) = 0 + ∞i, with zeros and infinities
   * signed like b.
   *
   * @returns Principal square root
   *
   * @example
   * new Complex(-1, 0).sqrt() // 0+1i (√(-1) = i)
   * new Complex(3, 4).sqrt() // 2+1i
   */
  sqrt(): Complex {
    if (this.isZero()) {
      return Complex.zero;
    }

    const { real: a, imag: b } = this;
    if (Math.abs(b) === Infinity) {
      return new Complex(Infinity, b);
    }
    if (a === Infinity) {
      return new Complex(Infinity, copySign(0, b));
    }
    if (a === -Infinity) {
      return new Complex(0, copySign(Infinity, b));
    }
    const modulus = this.magnitude;

    // |z| is subnormal, so (|a| + |z|)/2 would lose bits or underflow: √z = 2^-53·√(2^106·z)
    if (modulus < 2 ** -1021) {
      return this.scale(2 ** 106)
        .sqrt()
        .scale(2 ** -53);
    }

    // |z| or |a| + |z| overflows: √z = 2·√(z/4)
    if (!Number.isFinite(Math.abs(a) + modulus)) {
      return this.scale(0.25).sqrt().scale(2);
    }

    const t = Math.sqrt((Math.abs(a) + modulus) / 2);
    if (a >= 0) {
      return new Complex(t, b / (2 * t));
    }
    const negativeSide = b < 0 || Object.is(b, -0);
    return new Complex(Math.abs(b) / (2 * t), negativeSide ? -t : t);
  }

  /**
   * Computes e^z (exponential function).
   *
   * e^(a+bi) = e^a * (cos(b) + i*sin(b)), with the C11 special values of
   * G.6.3.1: e^(x + 0i) keeps the zero imaginary part (e^(1000 + 0i) = ∞ + 0i),
   * e^(+∞ + bi) = +∞·cis(b) and e^(-∞ + bi) = +0·cis(b) for finite b ≠ 0.
   * For a > 709, e^a is applied as e^(a/2)·e^(a/2), so a representable
   * part is not lost to an overflowing e^a; a part beyond Number.MAX_VALUE
   * is ±Infinity.
   *
   * @returns e raised to this complex number
   * @throws {RangeError} If the result is undefined (an infinite imaginary part)
   *
   * @example
   * new Complex(0, Math.PI).exp() // -1+0i (Euler's identity)
   * new Complex(1, 0).exp() // e+0i
   */
  exp(): Complex {
    const { real: x, imag: y } = this;
    if (y === 0) {
      return new Complex(Math.exp(x), y);
    }
    if (x === -Infinity) {
      // +0·cis(y); for an infinite y, G.6.3.1 leaves the signs of ±0 ± 0i unspecified
      return Number.isFinite(y) ? new Complex(0 * Math.cos(y), 0 * Math.sin(y)) : Complex.zero;
    }

    const c = Math.cos(y);
    const s = Math.sin(y);
    if (x <= DIRECT_EXP_LIMIT) {
      const e = Math.exp(x);
      return Complex.#result(e * c, e * s, 'exp');
    }
    const half = Math.exp(x / 2);
    return Complex.#result(half * c * half, half * s * half, 'exp');
  }

  /**
   * Computes the natural logarithm (principal branch).
   *
   * ln(z) = ln|z| + i*arg(z)
   * where arg(z) is in the range [-π, π]
   *
   * @returns Natural logarithm of this complex number
   * @throws {Error} If attempting to take logarithm of zero
   *
   * @example
   * new Complex(Math.E, 0).ln() // 1+0i
   * Complex.i.ln() // ~0+1.57i
   */
  ln(): Complex {
    if (this.real === 0 && this.imag === 0) {
      throw new Error('Complex.ln: Cannot take logarithm of zero');
    }

    return new Complex(Math.log(this.magnitude), this.argument);
  }

  /**
   * Computes the sine of this complex number.
   *
   * sin(a + bi) = sin(a)cosh(b) + i·cos(a)sinh(b), evaluated as
   * sin(z) = -i·sinh(iz) so that it inherits the C11 G.6.2.5 behaviour of
   * sinh: a part beyond Number.MAX_VALUE is ±Infinity with the sign of the
   * formula, and a representable part is never lost to an overflowing cosh(b).
   *
   * @returns Sine of this complex number
   * @throws {RangeError} If the result is undefined (an infinite real part)
   */
  sin(): Complex {
    const [shReal, shImag] = sinhParts(-this.imag, this.real);
    return Complex.#result(shImag, -shReal, 'sin');
  }

  /**
   * Computes the cosine of this complex number.
   *
   * cos(a + bi) = cos(a)cosh(b) - i·sin(a)sinh(b), evaluated as
   * cos(z) = cosh(iz) with the C11 G.6.2.4 behaviour of cosh.
   *
   * @returns Cosine of this complex number
   * @throws {RangeError} If the result is undefined (an infinite real part)
   */
  cos(): Complex {
    const [chReal, chImag] = coshParts(-this.imag, this.real);
    return Complex.#result(chReal, chImag, 'cos');
  }

  /**
   * Computes the tangent of this complex number.
   *
   * tan(a + bi) = (sin 2a + i·sinh 2b) / (cos 2a + cosh 2b), evaluated in the
   * cancellation-free form (sin a·cos a + i·sinh b·cosh b) / (cos²a + sinh²b),
   * so neither sin(z) nor cos(z) is formed and nothing overflows. For |b| > 20
   * the C11 G.6.2.6 (ctanh) asymptote applies: the imaginary part is sign(b)
   * to double precision and the real part is 2·sin(2a)·e^(-2|b|), so
   * tan(1000i) = i.
   *
   * @returns Tangent of this complex number
   * @throws {RangeError} If the result is undefined (an infinite real part)
   */
  tan(): Complex {
    const { real: a, imag: b } = this;
    const sa = Math.sin(a);
    const ca = Math.cos(a);
    if (Math.abs(b) > 20) {
      return Complex.#result(4 * sa * ca * Math.exp(-2 * Math.abs(b)), Math.sign(b), 'tan');
    }
    const sb = Math.sinh(b);
    const den = ca * ca + sb * sb;
    return Complex.#result((sa * ca) / den, (sb * Math.cosh(b)) / den, 'tan');
  }

  /**
   * Computes the hyperbolic sine of this complex number.
   *
   * sinh(a + bi) = sinh(a)cos(b) + i·cosh(a)sin(b), with the C11 G.6.2.5
   * special values: sinh(a + 0i) = sinh(a) + 0i (so sinh(1000) = ∞ + 0i), and
   * a part beyond Number.MAX_VALUE is ±Infinity.
   *
   * @returns Hyperbolic sine of this complex number
   * @throws {RangeError} If the result is undefined (an infinite imaginary part)
   */
  sinh(): Complex {
    const [re, im] = sinhParts(this.real, this.imag);
    return Complex.#result(re, im, 'sinh');
  }

  /**
   * Computes the hyperbolic cosine of this complex number.
   *
   * cosh(a + bi) = cosh(a)cos(b) + i·sinh(a)sin(b), with the C11 G.6.2.4
   * special values: cosh(a + 0i) = cosh(a) + i·sinh(a)·0, whose zero carries
   * the sign of a·0 even when sinh(a) overflows, and a part beyond
   * Number.MAX_VALUE is ±Infinity.
   *
   * @returns Hyperbolic cosine of this complex number
   * @throws {RangeError} If the result is undefined (an infinite imaginary part)
   */
  cosh(): Complex {
    const [re, im] = coshParts(this.real, this.imag);
    return Complex.#result(re, im, 'cosh');
  }

  /**
   * Converts the complex number to a string representation.
   *
   * @param format - Output format: 'cartesian' (a+bi) or 'polar' (r∠θ)
   * @returns String representation
   *
   * @example
   * new Complex(3, 4).toString() // "3+4i"
   * new Complex(3, -4).toString() // "3-4i"
   * new Complex(0, 1).toString() // "i"
   * new Complex(5, 0).toString('polar') // "5∠0"
   */
  toString(format: 'cartesian' | 'polar' = 'cartesian'): string {
    if (format === 'polar') {
      const r = this.magnitude;
      const theta = this.argument;
      return `${r.toPrecision(6)}∠${theta.toPrecision(6)}`;
    }

    return this.#formatCartesian(String);
  }

  /**
   * Converts the complex number to LaTeX notation.
   *
   * Each part is rounded to `precision` significant digits with trailing
   * zeros removed, and scientific notation is rendered as `m \times 10^{k}`.
   *
   * @param precision - Significant digits per part, 1 to 100 (default: 15)
   * @returns LaTeX string representation
   *
   * @example
   * new Complex(3, 4).toLatex() // "3+4i"
   * new Complex(1, -1).toLatex() // "1-i"
   * new Complex(0.1 + 0.2, 1e-7).toLatex() // "0.3+1 \times 10^{-7}i"
   */
  toLatex(precision = 15): string {
    return this.#formatCartesian((x) => {
      const [mantissa = '', exponent] = x.toPrecision(precision).split('e');
      const trimmed = mantissa.includes('.') ? mantissa.replace(/\.?0+$/, '') : mantissa;
      if (exponent === undefined) {
        return trimmed === '-0' ? '0' : trimmed;
      }
      return `${trimmed} \\times 10^{${Number(exponent)}}`;
    });
  }

  /**
   * Lays out a + bi in cartesian form ("3+4i", "1-i", "-2i", "5"), rendering
   * each real number with `num`. Zero and unit parts are detected on the
   * rendered text, so a part that rounds to 0 or 1 is laid out as such.
   */
  #formatCartesian(num: (x: number) => string): string {
    const realText = num(this.real);
    const imagText = num(Math.abs(this.imag));

    if (imagText === '0') {
      return realText;
    }

    const imagPart = imagText === '1' ? 'i' : `${imagText}i`;
    const negativeImag = this.imag < 0;

    if (realText === '0') {
      return negativeImag ? `-${imagPart}` : imagPart;
    }

    return `${realText}${negativeImag ? '-' : '+'}${imagPart}`;
  }

  /**
   * Checks if this complex number equals another within a tolerance.
   *
   * @param other - Complex number to compare with
   * @param tolerance - Maximum allowed difference (default: 1e-10)
   * @returns True if numbers are equal within tolerance
   *
   * @example
   * new Complex(1, 2).equals(new Complex(1, 2)) // true
   * new Complex(1, 2).equals(new Complex(1.0000001, 2), 1e-5) // true
   */
  equals(other: Complex, tolerance = 1e-10): boolean {
    return (
      Math.abs(this.real - other.real) < tolerance && Math.abs(this.imag - other.imag) < tolerance
    );
  }

  /**
   * Returns true if this is a real number (imaginary part is zero).
   */
  isReal(): boolean {
    return this.imag === 0;
  }

  /**
   * Returns true if this is a purely imaginary number (real part is zero).
   */
  isImaginary(): boolean {
    return this.real === 0;
  }

  /**
   * Returns true if this is zero (both parts are zero).
   */
  isZero(): boolean {
    return this.real === 0 && this.imag === 0;
  }

  /**
   * Returns true if both parts are finite numbers.
   */
  isFinite(): boolean {
    return Number.isFinite(this.real) && Number.isFinite(this.imag);
  }

  /**
   * Returns true if this is a complex infinity: either part is ±Infinity
   * (C11 Annex G, G.3), as produced by an overflowing operation.
   */
  isInfinite(): boolean {
    return Math.abs(this.real) === Infinity || Math.abs(this.imag) === Infinity;
  }
}

/**
 * Extracts the real part of a complex number.
 *
 * @param z - Complex number
 * @returns Real part
 */
export function Re(z: Complex): number {
  return z.real;
}

/**
 * Extracts the imaginary part of a complex number.
 *
 * @param z - Complex number
 * @returns Imaginary part
 */
export function Im(z: Complex): number {
  return z.imag;
}

/**
 * Computes the magnitude (absolute value) of a complex number.
 *
 * @param z - Complex number
 * @returns Magnitude
 */
export function abs(z: Complex): number {
  return z.magnitude;
}

/**
 * Computes the argument (phase angle) of a complex number.
 *
 * @param z - Complex number
 * @returns Argument in radians [-π, π]
 */
export function arg(z: Complex): number {
  return z.argument;
}

/**
 * Computes the complex conjugate.
 *
 * @param z - Complex number
 * @returns Complex conjugate
 */
export function conj(z: Complex): Complex {
  return z.conjugate;
}
