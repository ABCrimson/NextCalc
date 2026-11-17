/**
 * Mock MPFR module for tests and development without an Emscripten build.
 *
 * Decimal fixed-point with 50 fractional digits (BigInt) for parsing, printing,
 * + - * / and integer powers; f64 (`Math.*`) for non-integer powers, the
 * transcendental functions and the constants π and e. It is never substituted
 * for the real module at runtime (`getHighPrecision` throws instead).
 *
 * @module @nextcalc/math-engine/wasm/mock
 */

import type { MPFRModule } from './loader';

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

  #unary(op: (num: MockHighPrecisionNumber) => MockHighPrecisionNumber) {
    return (ctx: number) => this.#store(op(this.#context(ctx)));
  }

  #binary(op: (a: MockHighPrecisionNumber, b: MockHighPrecisionNumber) => MockHighPrecisionNumber) {
    return (a: number, b: number) => this.#store(op(this.#context(a), this.#context(b)));
  }

  /**
   * Create a mock module. `_mpfr_to_string` prints plain decimal with
   * `n_digits` fractional digits (0 = all significant ones), unlike the native
   * mantissa-and-exponent form.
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
      _mpfr_init_default: () => this.#store(new MockHighPrecisionNumber(0)),
      _mpfr_free_context: (ctx: number) => {
        this.#contexts.delete(ctx);
      },
      // Precision is fixed at 50 fractional digits.
      _mpfr_set_default_precision: (_prec: number) => {},

      // String conversion (decimal only)
      _mpfr_from_string: (str: number, _base: number) =>
        this.#store(new MockHighPrecisionNumber(this.#string(str))),
      _mpfr_to_string: (ctx: number, base: number, n_digits: number) => {
        const ptr = this.#nextHandle++;
        this.#heap.set(ptr, this.#context(ctx).toString(base, n_digits));
        return ptr;
      },

      // Arithmetic operations
      _mpfr_add: this.#binary((a, b) => a.add(b)),
      _mpfr_sub: this.#binary((a, b) => a.subtract(b)),
      _mpfr_mul: this.#binary((a, b) => a.multiply(b)),
      _mpfr_div: this.#binary((a, b) => a.divide(b)),
      _mpfr_pow: this.#binary((a, b) => a.pow(b)),

      // Transcendental functions
      _mpfr_sin: this.#unary((x) => x.sin()),
      _mpfr_cos: this.#unary((x) => x.cos()),
      _mpfr_tan: this.#unary((x) => x.tan()),
      _mpfr_exp: this.#unary((x) => x.exp()),
      _mpfr_log: this.#unary((x) => x.log()),
      _mpfr_sqrt: this.#unary((x) => x.sqrt()),
      _mpfr_abs: this.#unary((x) => x.abs()),

      // Constants (f64)
      _mpfr_const_pi: () => this.#store(new MockHighPrecisionNumber(Math.PI)),
      _mpfr_const_e: () => this.#store(new MockHighPrecisionNumber(Math.E)),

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
 * Create a mock WASM module for tests and development
 */
export function createMockWASM(): MockMPFRModule {
  console.debug('[Mock WASM] Using JavaScript fallback (limited precision)');
  return new MockWASMManager().createModule();
}
