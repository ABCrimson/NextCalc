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
 * Immutable complex number class.
 *
 * Represents a complex number in the form a + bi where:
 * - a is the real part
 * - b is the imaginary part
 * - i is the imaginary unit (i² = -1)
 *
 * @example
 * const z1 = new Complex(3, 4);
 * const z2 = Complex.fromPolar(5, Math.PI / 2);
 * const sum = z1.add(z2);
 * console.log(sum.toString()); // "3+9i"
 */
export class Complex {
  /** Real part of the complex number */
  public readonly real: number;

  /** Imaginary part of the complex number */
  public readonly imag: number;

  /**
   * Creates a new complex number.
   *
   * @param real - Real part
   * @param imag - Imaginary part
   * @throws {Error} If either part is NaN or Infinity
   */
  constructor(real: number, imag: number) {
    if (!Number.isFinite(real) || !Number.isFinite(imag)) {
      throw new Error('Complex: Real and imaginary parts must be finite numbers');
    }

    this.real = real;
    this.imag = imag;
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
    return new Complex(this.real + other.real, this.imag + other.imag);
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
    return new Complex(this.real - other.real, this.imag - other.imag);
  }

  /**
   * Multiplies this complex number by another.
   *
   * (a + bi)(c + di) = (ac - bd) + (ad + bc)i
   *
   * @param other - Complex number to multiply by
   * @returns Product as a new Complex instance
   */
  multiply(other: Complex): Complex {
    const real = this.real * other.real - this.imag * other.imag;
    const imag = this.real * other.imag + this.imag * other.real;
    return new Complex(real, imag);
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
      return new Complex((a + b * r) / den, (b - a * r) / den);
    }

    const r = c / d;
    const den = c * r + d;
    return new Complex((a * r + b) / den, (b * r - a) / den);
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

    return new Complex(this.real * scalar, this.imag * scalar);
  }

  /**
   * Raises this complex number to an arbitrary power.
   *
   * Integer exponents use binary exponentiation (square-and-multiply,
   * O(log n) multiplications), which stays exact for Gaussian integers while
   * the parts remain below 2^53; negative n inverts the positive power.
   * Non-integer and complex exponents use the principal branch:
   * z^w = exp(w · Log z), where Log z = ln|z| + i·Arg(z), Arg(z) ∈ (-π, π].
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
      return Complex.one.divide(this.pow(-n));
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
   * e^(a+bi) = e^a * (cos(b) + i*sin(b))
   *
   * @returns e raised to this complex number
   *
   * @example
   * new Complex(0, Math.PI).exp() // -1+0i (Euler's identity)
   * new Complex(1, 0).exp() // e+0i
   */
  exp(): Complex {
    const expReal = Math.exp(this.real);
    return new Complex(expReal * Math.cos(this.imag), expReal * Math.sin(this.imag));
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
   * sin(z) = (e^(iz) - e^(-iz)) / (2i)
   *
   * @returns Sine of this complex number
   */
  sin(): Complex {
    // sin(a + bi) = sin(a)cosh(b) + i*cos(a)sinh(b)
    const sinhImag = Math.sinh(this.imag);
    const coshImag = Math.cosh(this.imag);
    return new Complex(Math.sin(this.real) * coshImag, Math.cos(this.real) * sinhImag);
  }

  /**
   * Computes the cosine of this complex number.
   *
   * cos(z) = (e^(iz) + e^(-iz)) / 2
   *
   * @returns Cosine of this complex number
   */
  cos(): Complex {
    // cos(a + bi) = cos(a)cosh(b) - i*sin(a)sinh(b)
    const sinhImag = Math.sinh(this.imag);
    const coshImag = Math.cosh(this.imag);
    return new Complex(Math.cos(this.real) * coshImag, -Math.sin(this.real) * sinhImag);
  }

  /**
   * Computes the tangent of this complex number.
   *
   * tan(z) = sin(z) / cos(z)
   *
   * @returns Tangent of this complex number
   * @throws {Error} If cosine is zero
   */
  tan(): Complex {
    return this.sin().divide(this.cos());
  }

  /**
   * Computes the hyperbolic sine of this complex number.
   *
   * sinh(z) = (e^z - e^(-z)) / 2
   *
   * @returns Hyperbolic sine of this complex number
   */
  sinh(): Complex {
    // sinh(a + bi) = sinh(a)cos(b) + i*cosh(a)sin(b)
    return new Complex(
      Math.sinh(this.real) * Math.cos(this.imag),
      Math.cosh(this.real) * Math.sin(this.imag),
    );
  }

  /**
   * Computes the hyperbolic cosine of this complex number.
   *
   * cosh(z) = (e^z + e^(-z)) / 2
   *
   * @returns Hyperbolic cosine of this complex number
   */
  cosh(): Complex {
    // cosh(a + bi) = cosh(a)cos(b) + i*sinh(a)sin(b)
    return new Complex(
      Math.cosh(this.real) * Math.cos(this.imag),
      Math.sinh(this.real) * Math.sin(this.imag),
    );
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
