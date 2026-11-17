/**
 * Mock MPFR module for tests, without an Emscripten build.
 *
 * Decimal fixed-point with 50 fractional digits (BigInt) for parsing, printing,
 * + - * / and integer powers; f64 (`Math.*`) for non-integer powers, the
 * transcendental functions and the constants π and e. The module's operations
 * then round each result to the requested precision in bits and rounding mode,
 * as MPFR does, and hold it again to 50 fractional digits in the same rounding
 * direction. It is never substituted for the real module at runtime
 * (`getHighPrecision` throws instead).
 *
 * @module @nextcalc/math-engine/wasm/mock
 */

import type { MPFRModule } from './loader';
import { MAX_PRECISION_BITS, NATIVE_ROUNDING, type RoundingMode } from './wrapper';

/** Fractional decimal digits kept by the fixed-point representation. */
const DECIMAL_PLACES = 50;
const SCALE = 10n ** BigInt(DECIMAL_PLACES);

/** Integer-power results with more integer digits than this throw instead of exhausting memory. */
const MAX_INTEGER_DIGITS = 100_000;

/** Optional sign, digits with an optional point, optional exponent. */
const DECIMAL_PATTERN = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/;

/**
 * Parse a finite decimal (plain or exponent notation) into value * 10^DECIMAL_PLACES,
 * truncating toward zero past the 50th fractional digit.
 */
function toScaledBigInt(value: string | number | bigint): bigint {
  if (typeof value === 'bigint') {
    return value * SCALE;
  }
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new RangeError(`Mock WASM cannot represent ${value}`);
  }

  const str = String(value).trim();
  const match = DECIMAL_PATTERN.exec(str);
  const [, sign = '', intDigits = '', fracDigits = '', exponent = '0'] = match ?? [];
  if (!match || intDigits.length + fracDigits.length === 0) {
    throw new RangeError(`Mock WASM cannot parse "${str}" as a decimal number`);
  }

  // value = 0.significant * 10^point; shift the point by the exponent, not via toFixed.
  const digits = intDigits + fracDigits;
  const lead = digits.search(/[1-9]/);
  if (lead === -1) return 0n;
  const significant = digits.slice(lead);
  const point = intDigits.length - lead + Number(exponent);
  if (point > MAX_INTEGER_DIGITS) {
    throw new RangeError(
      `Mock WASM cannot hold "${str}": more than ${MAX_INTEGER_DIGITS} integer digits`,
    );
  }
  // The scaled integer is the first `point + DECIMAL_PLACES` digits, zero-padded on the right.
  const scaledEnd = point + DECIMAL_PLACES;
  let magnitude: bigint;
  if (scaledEnd <= 0) {
    magnitude = 0n;
  } else if (scaledEnd >= significant.length) {
    magnitude = BigInt(significant) * 10n ** BigInt(scaledEnd - significant.length);
  } else {
    magnitude = BigInt(significant.slice(0, scaledEnd));
  }

  return sign === '-' ? -magnitude : magnitude;
}

/**
 * The integer nearest `num / den` (both non-negative, `den` > 0) in the
 * direction `rounding` asks for, for a value of sign `negative`.
 */
function roundQuotient(
  num: bigint,
  den: bigint,
  rounding: RoundingMode,
  negative: boolean,
): bigint {
  const quotient = num / den;
  const remainder = num % den;
  if (remainder === 0n) return quotient;
  switch (rounding) {
    case 'zero':
      return quotient;
    case 'up':
      return negative ? quotient : quotient + 1n;
    case 'down':
      return negative ? quotient + 1n : quotient;
    case 'nearest': {
      const twice = 2n * remainder;
      if (twice !== den) return twice > den ? quotient + 1n : quotient;
      return quotient % 2n === 0n ? quotient : quotient + 1n;
    }
  }
}

/** Number of bits in a positive bigint. */
function bitLength(value: bigint): number {
  return value.toString(2).length;
}

/** Rounding modes by native `rnd` code. */
const ROUNDING_BY_CODE = new Map<number, RoundingMode>(
  (['nearest', 'zero', 'up', 'down'] as const satisfies readonly RoundingMode[]).map(
    (mode) => [NATIVE_ROUNDING[mode], mode] as const,
  ),
);

/**
 * Helper: Convert scaled BigInt to string
 */
function fromScaledBigInt(value: bigint, digits = 0): string {
  const isNegative = value < 0n;
  const absValue = isNegative ? -value : value;

  const intPart = absValue / SCALE;
  const decPart = absValue % SCALE;

  let result = intPart.toString();

  if (decPart > 0n || digits > 0) {
    const decStr = decPart.toString().padStart(DECIMAL_PLACES, '0');
    const trimmed = digits > 0 ? decStr.slice(0, digits) : decStr.replace(/0+$/, '');

    if (trimmed.length > 0) {
      result += `.${trimmed}`;
    }
  }

  return isNegative ? `-${result}` : result;
}

/**
 * Mock high-precision number using BigInt
 */
export class MockHighPrecisionNumber {
  private value: bigint;

  constructor(value?: string | number | bigint) {
    this.value = value !== undefined ? toScaledBigInt(value) : 0n;
  }

  /**
   * Convert to string
   */
  toString(base = 10, digits = 0): string {
    if (base !== 10) {
      console.debug('[Mock WASM] Non-decimal bases not fully supported, using decimal');
    }
    return fromScaledBigInt(this.value, digits);
  }

  /**
   * Convert to the nearest JavaScript number (rounds to f64)
   */
  toNumber(): number {
    return Number(fromScaledBigInt(this.value));
  }

  /**
   * Convert to BigInt (truncates decimal)
   */
  toBigInt(): bigint {
    return this.value / SCALE;
  }

  /**
   * Check if integer
   */
  isInteger(): boolean {
    return this.value % SCALE === 0n;
  }

  /**
   * Check if zero
   */
  isZero(): boolean {
    return this.value === 0n;
  }

  /**
   * Get sign
   */
  sign(): number {
    if (this.value === 0n) return 0;
    return this.value > 0n ? 1 : -1;
  }

  // ============ Arithmetic Operations ============

  /**
   * Addition
   */
  add(other: MockHighPrecisionNumber): MockHighPrecisionNumber {
    const result = new MockHighPrecisionNumber();
    result.value = this.value + other.value;
    return result;
  }

  /**
   * Subtraction
   */
  subtract(other: MockHighPrecisionNumber): MockHighPrecisionNumber {
    const result = new MockHighPrecisionNumber();
    result.value = this.value - other.value;
    return result;
  }

  /**
   * Multiplication
   */
  multiply(other: MockHighPrecisionNumber): MockHighPrecisionNumber {
    const result = new MockHighPrecisionNumber();
    // Scale down to prevent overflow: (a * b) / SCALE
    result.value = (this.value * other.value) / SCALE;
    return result;
  }

  /**
   * Division
   */
  divide(other: MockHighPrecisionNumber): MockHighPrecisionNumber {
    if (other.value === 0n) {
      throw new Error('Division by zero');
    }

    const result = new MockHighPrecisionNumber();
    // Scale up before division: (a * SCALE) / b
    result.value = (this.value * SCALE) / other.value;
    return result;
  }

  /**
   * Exponentiation. Integer exponents use fixed-point square-and-multiply
   * (O(log n) multiplications); non-integer exponents use f64 `**`.
   *
   * @throws RangeError when an integer power would exceed MAX_INTEGER_DIGITS
   *   integer digits, or when the f64 result is not finite (e.g. a negative
   *   base with a non-integer exponent)
   */
  pow(exponent: MockHighPrecisionNumber): MockHighPrecisionNumber {
    if (!exponent.isInteger()) {
      return this.#powF64(exponent.toNumber());
    }

    const exp = exponent.toBigInt();
    if (exp < 0n) {
      // For |x| < 1, x^n would truncate to 0 before the division; invert first.
      const one = new MockHighPrecisionNumber(1);
      const positive = exponent.negate();
      return this.abs().value >= SCALE
        ? one.divide(this.pow(positive))
        : one.divide(this).pow(positive);
    }

    const absValue = this.value < 0n ? -this.value : this.value;
    // The magnitude stays at or below 1 when |base| <= 1, so only |base| > 1 can blow up.
    if (absValue > SCALE) {
      // log10(|base|) = log1p(|base| - 1) / ln 10 keeps its precision for bases near 1.
      const ratio = Number(absValue - SCALE) / 1e50;
      const log10 = Number.isFinite(ratio)
        ? Math.log1p(ratio) / Math.LN10
        : (absValue / SCALE).toString().length;
      const integerDigits = log10 * Number(exp);
      if (integerDigits > MAX_INTEGER_DIGITS) {
        throw new RangeError(
          `Mock WASM pow result exceeds ${MAX_INTEGER_DIGITS} integer digits (about ${integerDigits.toExponential(3)})`,
        );
      }
    }

    let result = SCALE;
    let base = this.value;
    for (let e = exp; e > 0n; e >>= 1n) {
      if (e & 1n) result = (result * base) / SCALE;
      if (e > 1n) base = (base * base) / SCALE;
    }

    const out = new MockHighPrecisionNumber();
    out.value = result;
    return out;
  }

  /** Non-integer power, computed in f64. */
  #powF64(exp: number): MockHighPrecisionNumber {
    return new MockHighPrecisionNumber(this.toNumber() ** exp);
  }

  /**
   * Negation
   */
  negate(): MockHighPrecisionNumber {
    const result = new MockHighPrecisionNumber();
    result.value = -this.value;
    return result;
  }

  /**
   * Absolute value
   */
  abs(): MockHighPrecisionNumber {
    const result = new MockHighPrecisionNumber();
    result.value = this.value < 0n ? -this.value : this.value;
    return result;
  }

  // ============ Transcendental Functions (f64) ============
  // Each converts to f64, applies Math.*, and parses the f64 result back;
  // a non-finite result throws RangeError from the parser.

  /**
   * Sine
   */
  sin(): MockHighPrecisionNumber {
    const num = this.toNumber();
    return new MockHighPrecisionNumber(Math.sin(num));
  }

  /**
   * Cosine
   */
  cos(): MockHighPrecisionNumber {
    const num = this.toNumber();
    return new MockHighPrecisionNumber(Math.cos(num));
  }

  /**
   * Tangent
   */
  tan(): MockHighPrecisionNumber {
    const num = this.toNumber();
    return new MockHighPrecisionNumber(Math.tan(num));
  }

  /**
   * Natural exponential
   */
  exp(): MockHighPrecisionNumber {
    const num = this.toNumber();
    return new MockHighPrecisionNumber(Math.exp(num));
  }

  /**
   * Natural logarithm
   */
  log(): MockHighPrecisionNumber {
    if (this.value <= 0n) {
      throw new Error('Logarithm of non-positive number');
    }

    const num = this.toNumber();
    return new MockHighPrecisionNumber(Math.log(num));
  }

  /**
   * Square root
   */
  sqrt(): MockHighPrecisionNumber {
    if (this.value < 0n) {
      throw new Error('Square root of negative number');
    }

    const num = this.toNumber();
    return new MockHighPrecisionNumber(Math.sqrt(num));
  }

  // ============ Comparison Operations ============

  equals(other: MockHighPrecisionNumber): boolean {
    return this.value === other.value;
  }

  lessThan(other: MockHighPrecisionNumber): boolean {
    return this.value < other.value;
  }

  greaterThan(other: MockHighPrecisionNumber): boolean {
    return this.value > other.value;
  }

  lessThanOrEqual(other: MockHighPrecisionNumber): boolean {
    return this.value <= other.value;
  }

  greaterThanOrEqual(other: MockHighPrecisionNumber): boolean {
    return this.value >= other.value;
  }

  /**
   * This value rounded to `bits` significant bits in the direction `rounding`
   * (as MPFR rounds a result), then held to 50 fractional digits in the same
   * direction. Directed rounding sees the 50-digit value, not the exact one.
   */
  roundToPrecision(bits: number, rounding: RoundingMode): MockHighPrecisionNumber {
    const result = new MockHighPrecisionNumber();
    if (this.value === 0n) return result;

    const negative = this.value < 0n;
    const magnitude = negative ? -this.value : this.value;
    // Find e with 2^(bits-1) <= |value| / 2^e < 2^bits, where |value| = magnitude / SCALE.
    const quotientAt = (e: number): [bigint, bigint] =>
      e >= 0 ? [magnitude, SCALE << BigInt(e)] : [magnitude << BigInt(-e), SCALE];
    const floorAt = (e: number) => {
      const [num, den] = quotientAt(e);
      return num / den;
    };
    const low = 1n << BigInt(bits - 1);
    const high = 1n << BigInt(bits);
    let e = bitLength(magnitude) - bitLength(SCALE) - bits;
    while (floorAt(e) >= high) e++;
    while (floorAt(e) < low) e--;

    const [num, den] = quotientAt(e);
    const significand = roundQuotient(num, den, rounding, negative);
    const scaled =
      e >= 0
        ? (significand * SCALE) << BigInt(e)
        : roundQuotient(significand * SCALE, 1n << BigInt(-e), rounding, negative);
    result.value = negative ? -scaled : scaled;
    return result;
  }

  // ============ Memory Management (no-op for mock) ============

  free(): void {
    // No-op: JavaScript GC handles this
  }

  clone(): MockHighPrecisionNumber {
    const result = new MockHighPrecisionNumber();
    result.value = this.value;
    return result;
  }
}

/**
 * The mock implements the real module's interface exactly.
 */
export type MockMPFRModule = MPFRModule;

const utf8 = new TextEncoder();

/**
 * Builds mock modules. Contexts and heap strings live in two maps keyed by
 * non-zero integer handles, so a handle of 0 keeps its C meaning of "null".
 */
export class MockWASMManager {
  #contexts = new Map<number, MockHighPrecisionNumber>();
  #heap = new Map<number, string>();
  #nextHandle = 1;

  #store(num: MockHighPrecisionNumber): number {
    const id = this.#nextHandle++;
    this.#contexts.set(id, num);
    return id;
  }

  #context(ctx: number): MockHighPrecisionNumber {
    const num = this.#contexts.get(ctx);
    if (!num) throw new Error(`Invalid context: ${ctx}`);
    return num;
  }

  #string(ptr: number): string {
    const str = this.#heap.get(ptr);
    if (str === undefined) throw new Error(`Invalid heap pointer: ${ptr}`);
    return str;
  }

  /**
   * Store `make()` rounded to `prec` bits under rounding code `rnd`, or return
   * 0 (null) for an out-of-range precision or code, as the native module does.
   */
  #compute(prec: number, rnd: number, make: () => MockHighPrecisionNumber): number {
    const rounding = ROUNDING_BY_CODE.get(rnd);
    if (
      rounding === undefined ||
      !Number.isInteger(prec) ||
      prec < 1 ||
      prec > MAX_PRECISION_BITS
    ) {
      return 0;
    }
    return this.#store(make().roundToPrecision(prec, rounding));
  }

  #unary(op: (num: MockHighPrecisionNumber) => MockHighPrecisionNumber) {
    return (ctx: number, prec: number, rnd: number) =>
      this.#compute(prec, rnd, () => op(this.#context(ctx)));
  }

  #binary(op: (a: MockHighPrecisionNumber, b: MockHighPrecisionNumber) => MockHighPrecisionNumber) {
    return (a: number, b: number, prec: number, rnd: number) =>
      this.#compute(prec, rnd, () => op(this.#context(a), this.#context(b)));
  }

  /**
   * Create a mock module. `_nc_mpfr_to_string` prints plain decimal with
   * `n_digits` fractional digits (0 = all significant ones), unlike the native
   * significant-digit form.
   */
  createModule(): MockMPFRModule {
    return {
      // Memory: a handle per allocation; stringToUTF8 stores the string at it.
      _malloc: (_size: number) => {
        const ptr = this.#nextHandle++;
        this.#heap.set(ptr, '');
        return ptr;
      },
      _free: (ptr: number) => {
        this.#heap.delete(ptr);
      },

      // Context management
      _nc_mpfr_init: (prec: number) =>
        this.#compute(prec, NATIVE_ROUNDING.nearest, () => new MockHighPrecisionNumber(0)),
      _nc_mpfr_free_context: (ctx: number) => {
        this.#contexts.delete(ctx);
      },

      // String conversion (decimal only)
      _nc_mpfr_from_string: (str: number, _base: number, prec: number, rnd: number) =>
        this.#compute(prec, rnd, () => new MockHighPrecisionNumber(this.#string(str))),
      _nc_mpfr_to_string: (ctx: number, base: number, n_digits: number) => {
        const ptr = this.#nextHandle++;
        this.#heap.set(ptr, this.#context(ctx).toString(base, n_digits));
        return ptr;
      },
      _nc_mpfr_trunc_to_string: (ctx: number) => {
        const ptr = this.#nextHandle++;
        this.#heap.set(ptr, String(this.#context(ctx).toBigInt()));
        return ptr;
      },

      // Predicates (the mock holds no NaN)
      _nc_mpfr_sgn: (ctx: number) => this.#context(ctx).sign(),
      _nc_mpfr_is_integer: (ctx: number) => (this.#context(ctx).isInteger() ? 1 : 0),
      _nc_mpfr_is_nan: (ctx: number) => {
        this.#context(ctx);
        return 0;
      },

      // Arithmetic operations
      _nc_mpfr_add: this.#binary((a, b) => a.add(b)),
      _nc_mpfr_sub: this.#binary((a, b) => a.subtract(b)),
      _nc_mpfr_mul: this.#binary((a, b) => a.multiply(b)),
      _nc_mpfr_div: this.#binary((a, b) => a.divide(b)),
      _nc_mpfr_pow: this.#binary((a, b) => a.pow(b)),

      // Transcendental functions
      _nc_mpfr_sin: this.#unary((x) => x.sin()),
      _nc_mpfr_cos: this.#unary((x) => x.cos()),
      _nc_mpfr_tan: this.#unary((x) => x.tan()),
      _nc_mpfr_exp: this.#unary((x) => x.exp()),
      _nc_mpfr_log: this.#unary((x) => x.log()),
      _nc_mpfr_sqrt: this.#unary((x) => x.sqrt()),
      _nc_mpfr_abs: this.#unary((x) => x.abs()),

      // Constants (f64 values, then rounded like every result)
      _nc_mpfr_const_pi: (prec: number, rnd: number) =>
        this.#compute(prec, rnd, () => new MockHighPrecisionNumber(Math.PI)),
      _nc_mpfr_const_e: (prec: number, rnd: number) =>
        this.#compute(prec, rnd, () => new MockHighPrecisionNumber(Math.E)),

      // Utility methods: the heap holds strings only, so raw memory reads see 0.
      getValue: (_ptr: number, _type: string) => 0,
      setValue: (_ptr: number, _value: number, _type: string) => {},
      UTF8ToString: (ptr: number) => this.#string(ptr),
      stringToUTF8: (str: string, outPtr: number, _maxBytesToWrite: number) => {
        this.#string(outPtr);
        this.#heap.set(outPtr, str);
      },
      lengthBytesUTF8: (str: string) => utf8.encode(str).length,
    };
  }
}

/**
 * Create a mock WASM module for tests
 */
export function createMockWASM(): MockMPFRModule {
  console.debug('[Mock WASM] Using JavaScript fallback (limited precision)');
  return new MockWASMManager().createModule();
}
