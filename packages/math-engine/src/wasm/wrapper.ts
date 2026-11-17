/**
 * Type-Safe WASM Wrapper for MPFR Arbitrary Precision Arithmetic
 *
 * Provides a TypeScript API over the raw WASM bindings: explicit resource
 * management (`using`, scopes, a FinalizationRegistry safety net) and typed errors.
 *
 * @module @nextcalc/math-engine/wasm/wrapper
 */

import type { MPFRModule } from './loader';

/**
 * Precision modes for MPFR calculations
 */
export type PrecisionMode =
  | 'standard' // 128 bits (~38 decimal digits)
  | 'high' // 256 bits (~77 decimal digits)
  | 'ultra' // 512 bits (~154 decimal digits)
  | 'extreme'; // 1024 bits (~308 decimal digits)

/**
 * Rounding modes (MPFR supports multiple, we expose most common)
 */
export type RoundingMode =
  | 'nearest' // Round to nearest, ties to even (MPFR_RNDN)
  | 'zero' // Round toward zero (MPFR_RNDZ)
  | 'up' // Round toward +∞ (MPFR_RNDU)
  | 'down'; // Round toward -∞ (MPFR_RNDD)

/** The `rnd` code each native operation takes for a rounding mode (mpfr_wrapper.cpp). */
export const NATIVE_ROUNDING = {
  nearest: 0,
  zero: 1,
  up: 2,
  down: 3,
} as const satisfies Record<RoundingMode, number>;

/** Precision of a number created without one: 256 bits (~77 decimal digits). */
export const DEFAULT_PRECISION_BITS = 256;

/** MPFR_PREC_MAX on wasm32, where `mpfr_prec_t` is a 32-bit `long`: 2^31 - 1 - 256. */
export const MAX_PRECISION_BITS = 2_147_483_391;

/**
 * Precision and rounding of a number. Every operation rounds its result to the
 * precision and rounding mode of the number it is called on.
 */
export interface NumberOptions {
  /** Bits of significand, or a named mode (default 256 bits). */
  precision?: PrecisionMode | number;
  /** Rounding of every result (default `'nearest'`). */
  rounding?: RoundingMode;
}

/**
 * Configuration for WASM wrapper
 */
export interface WASMConfig extends NumberOptions {
  enableLogging?: boolean; // Log operations for debugging
}

/**
 * Error thrown when WASM operations fail
 */
export class WASMArithmeticError extends Error {
  override readonly name = 'WASMArithmeticError';

  readonly operation: string;

  constructor(message: string, operation: string, cause?: unknown) {
    super(`WASM ${operation}: ${message}`, cause === undefined ? undefined : { cause });
    this.operation = operation;
  }
}

/**
 * Get precision in bits from mode
 *
 * @throws WASMArithmeticError for a bit count that is not an integer in 1..MAX_PRECISION_BITS
 */
function getPrecisionBits(mode: PrecisionMode | number): number {
  if (typeof mode === 'number') {
    if (!Number.isInteger(mode) || mode < 1 || mode > MAX_PRECISION_BITS) {
      throw new WASMArithmeticError(
        `Invalid precision ${mode}, must be an integer from 1 to ${MAX_PRECISION_BITS} bits`,
        'precision',
      );
    }
    return mode;
  }

  const precisionMap: Record<PrecisionMode, number> = {
    standard: 128,
    high: 256,
    ultra: 512,
    extreme: 1024,
  };

  return precisionMap[mode];
}

/** A number's precision in bits and rounding mode, resolved from its options. */
interface Rounding {
  readonly precision: number;
  readonly rounding: RoundingMode;
}

function resolveOptions(options: NumberOptions): Rounding {
  return {
    precision: getPrecisionBits(options.precision ?? DEFAULT_PRECISION_BITS),
    rounding: options.rounding ?? 'nearest',
  };
}

/** A native context awaiting release, held apart from the number that owns it. */
interface NativeContext {
  readonly module: MPFRModule;
  readonly ctx: number;
}

/**
 * Safety net: frees the native context of a number that was garbage-collected
 * without `free()` or disposal. Prompt release is still the caller's job.
 */
const leakedContexts = new FinalizationRegistry<NativeContext>(({ module, ctx }) => {
  module._nc_mpfr_free_context(ctx);
});

/**
 * Arbitrary-precision number over one native MPFR context.
 *
 * The number carries its own precision and rounding mode (see `NumberOptions`);
 * nothing is shared between numbers or modules. Release it with `free()`, a
 * `using` declaration, or a `HighPrecisionScope`; a FinalizationRegistry frees
 * contexts that are collected unreleased.
 */
export class HighPrecisionNumber implements Disposable {
  readonly #module: MPFRModule;
  readonly #precision: number;
  readonly #rounding: RoundingMode;
  #ctx: number;
  #freed = false;

  /** Context handed to the constructor by `#adopt`; set only for the duration of that call. */
  static #adopting: number | undefined;

  /**
   * @param value - Decimal value; omitted, the number is +0
   * @param options - Precision and rounding of this number and of every result computed from it
   * @throws WASMArithmeticError for an invalid precision or a value the module cannot parse
   */
  constructor(module: MPFRModule, value?: string | number | bigint, options: NumberOptions = {}) {
    const adopted = HighPrecisionNumber.#adopting;
    HighPrecisionNumber.#adopting = undefined;
    this.#module = module;
    const { precision, rounding } = resolveOptions(options);
    this.#precision = precision;
    this.#rounding = rounding;
    const rnd = NATIVE_ROUNDING[rounding];

    if (adopted !== undefined) {
      this.#ctx = adopted;
    } else if (value !== undefined) {
      const strPtr = this.#allocString(String(value));
      try {
        this.#ctx = module._nc_mpfr_from_string(strPtr, 10, precision, rnd);
      } finally {
        module._free(strPtr);
      }
    } else {
      this.#ctx = module._nc_mpfr_init(precision);
    }

    if (this.#ctx === 0) {
      throw new WASMArithmeticError(
        'Native call returned a null context',
        adopted !== undefined ? 'adopt' : value !== undefined ? 'fromString' : 'init',
      );
    }
    leakedContexts.register(this, { module, ctx: this.#ctx }, this);
  }

  /**
   * Wrap a context the native side already allocated (no extra allocation).
   */
  static #adopt(module: MPFRModule, ctx: number, options: Rounding): HighPrecisionNumber {
    HighPrecisionNumber.#adopting = ctx;
    try {
      return new HighPrecisionNumber(module, undefined, options);
    } finally {
      HighPrecisionNumber.#adopting = undefined;
    }
  }

  /** The constant π, correctly rounded to the given precision and rounding mode. */
  static pi(module: MPFRModule, options: NumberOptions = {}): HighPrecisionNumber {
    const resolved = resolveOptions(options);
    const ctx = module._nc_mpfr_const_pi(resolved.precision, NATIVE_ROUNDING[resolved.rounding]);
    return HighPrecisionNumber.#adopt(module, ctx, resolved);
  }

  /** The constant e, correctly rounded to the given precision and rounding mode. */
  static e(module: MPFRModule, options: NumberOptions = {}): HighPrecisionNumber {
    const resolved = resolveOptions(options);
    const ctx = module._nc_mpfr_const_e(resolved.precision, NATIVE_ROUNDING[resolved.rounding]);
    return HighPrecisionNumber.#adopt(module, ctx, resolved);
  }

  /** Bits of significand of this number and of every result computed from it. */
  get precision(): number {
    return this.#precision;
  }

  /** Rounding mode of every result computed from this number. */
  get rounding(): RoundingMode {
    return this.#rounding;
  }

  /**
   * Get internal context pointer (for advanced usage)
   */
  get _contextPtr(): number {
    this.#assertNotFreed();
    return this.#ctx;
  }

  /**
   * Allocate string in WASM memory
   */
  #allocString(str: string): number {
    const bytes = this.#module.lengthBytesUTF8(str) + 1;
    const ptr = this.#module._malloc(bytes);
    if (ptr === 0) {
      throw new WASMArithmeticError('Memory allocation failed', 'allocString');
    }
    this.#module.stringToUTF8(str, ptr, bytes);
    return ptr;
  }

  /**
   * Assert number hasn't been freed
   */
  #assertNotFreed(): void {
    if (this.#freed) {
      throw new WASMArithmeticError('Cannot operate on freed number', 'assertNotFreed');
    }
  }

  /** Wrap the result context of a native operation, with this number's precision and rounding. */
  #wrap(ctx: number): HighPrecisionNumber {
    return HighPrecisionNumber.#adopt(this.#module, ctx, this.#options);
  }

  /** This number's precision and rounding, given to every number derived from it. */
  get #options(): Rounding {
    return { precision: this.#precision, rounding: this.#rounding };
  }

  /** This number's precision and native rounding code, the trailing arguments of every native op. */
  get #target(): [prec: number, rnd: number] {
    return [this.#precision, NATIVE_ROUNDING[this.#rounding]];
  }

  /**
   * Convert to string representation
   * @param base - Number base (2-62, default 10)
   * @param digits - Significant digits (default 0: as many as the precision needs
   *   for the text to read back to the same value)
   */
  toString(base = 10, digits = 0): string {
    this.#assertNotFreed();

    if (base < 2 || base > 62) {
      throw new WASMArithmeticError(`Invalid base ${base}, must be 2-62`, 'toString');
    }

    const strPtr = this.#module._nc_mpfr_to_string(this.#ctx, base, digits);
    if (strPtr === 0) {
      throw new WASMArithmeticError('String conversion failed', 'toString');
    }

    try {
      return this.#module.UTF8ToString(strPtr);
    } finally {
      this.#module._free(strPtr);
    }
  }

  /**
   * Convert to JavaScript number (may lose precision)
   * @returns IEEE 754 double precision number
   */
  toNumber(): number {
    return parseFloat(this.toString(10, 17));
  }

  /**
   * Convert to BigInt, truncating toward zero.
   *
   * @throws WASMArithmeticError for NaN and the infinities
   */
  toBigInt(): bigint {
    this.#assertNotFreed();
    if (this.isNaN()) {
      throw new WASMArithmeticError('Cannot convert NaN to a BigInt', 'toBigInt');
    }
    const strPtr = this.#module._nc_mpfr_trunc_to_string(this.#ctx);
    if (strPtr === 0) {
      throw new WASMArithmeticError('Cannot convert an infinity to a BigInt', 'toBigInt');
    }
    try {
      return BigInt(this.#module.UTF8ToString(strPtr));
    } finally {
      this.#module._free(strPtr);
    }
  }

  /**
   * Check if number is integer (false for NaN and the infinities)
   */
  isInteger(): boolean {
    this.#assertNotFreed();
    return this.#module._nc_mpfr_is_integer(this.#ctx) !== 0;
  }

  /**
   * Check if number is NaN
   */
  isNaN(): boolean {
    this.#assertNotFreed();
    return this.#module._nc_mpfr_is_nan(this.#ctx) !== 0;
  }

  /**
   * Check if number is zero (+0 or -0; false for NaN)
   */
  isZero(): boolean {
    return !this.isNaN() && this.#module._nc_mpfr_sgn(this.#ctx) === 0;
  }

  /**
   * Get sign (-1, 0, or 1)
   *
   * @throws WASMArithmeticError for NaN, which has no sign
   */
  sign(): number {
    if (this.isNaN()) {
      throw new WASMArithmeticError('NaN has no sign', 'sign');
    }
    return this.#module._nc_mpfr_sgn(this.#ctx);
  }

  // ============ Arithmetic Operations ============

  /**
   * Addition: this + other
   */
  add(other: HighPrecisionNumber): HighPrecisionNumber {
    this.#assertNotFreed();
    other.#assertNotFreed();

    const result = this.#module._nc_mpfr_add(this.#ctx, other.#ctx, ...this.#target);
    return this.#wrap(result);
  }

  /**
   * Subtraction: this - other
   */
  subtract(other: HighPrecisionNumber): HighPrecisionNumber {
    this.#assertNotFreed();
    other.#assertNotFreed();

    const result = this.#module._nc_mpfr_sub(this.#ctx, other.#ctx, ...this.#target);
    return this.#wrap(result);
  }

  /**
   * Multiplication: this * other
   */
  multiply(other: HighPrecisionNumber): HighPrecisionNumber {
    this.#assertNotFreed();
    other.#assertNotFreed();

    const result = this.#module._nc_mpfr_mul(this.#ctx, other.#ctx, ...this.#target);
    return this.#wrap(result);
  }

  /**
   * Division: this / other
   */
  divide(other: HighPrecisionNumber): HighPrecisionNumber {
    this.#assertNotFreed();
    other.#assertNotFreed();

    if (other.isZero()) {
      throw new WASMArithmeticError('Division by zero', 'divide');
    }

    const result = this.#module._nc_mpfr_div(this.#ctx, other.#ctx, ...this.#target);
    return this.#wrap(result);
  }

  /**
   * Exponentiation: this ^ exponent
   */
  pow(exponent: HighPrecisionNumber): HighPrecisionNumber {
    this.#assertNotFreed();
    exponent.#assertNotFreed();

    const result = this.#module._nc_mpfr_pow(this.#ctx, exponent.#ctx, ...this.#target);
    return this.#wrap(result);
  }

  /**
   * Negation: -this
   */
  negate(): HighPrecisionNumber {
    this.#assertNotFreed();

    const zero = new HighPrecisionNumber(this.#module, 0, this.#options);
    try {
      return zero.subtract(this);
    } finally {
      zero.free();
    }
  }

  /**
   * Absolute value: |this|
   */
  abs(): HighPrecisionNumber {
    this.#assertNotFreed();

    const result = this.#module._nc_mpfr_abs(this.#ctx, ...this.#target);
    return this.#wrap(result);
  }

  // ============ Transcendental Functions ============

  /**
   * Sine: sin(this)
   */
  sin(): HighPrecisionNumber {
    this.#assertNotFreed();

    const result = this.#module._nc_mpfr_sin(this.#ctx, ...this.#target);
    return this.#wrap(result);
  }

  /**
   * Cosine: cos(this)
   */
  cos(): HighPrecisionNumber {
    this.#assertNotFreed();

    const result = this.#module._nc_mpfr_cos(this.#ctx, ...this.#target);
    return this.#wrap(result);
  }

  /**
   * Tangent: tan(this)
   */
  tan(): HighPrecisionNumber {
    this.#assertNotFreed();

    const result = this.#module._nc_mpfr_tan(this.#ctx, ...this.#target);
    return this.#wrap(result);
  }

  /**
   * Natural exponential: e^this
   */
  exp(): HighPrecisionNumber {
    this.#assertNotFreed();

    const result = this.#module._nc_mpfr_exp(this.#ctx, ...this.#target);
    return this.#wrap(result);
  }

  /**
   * Natural logarithm: ln(this)
   */
  log(): HighPrecisionNumber {
    this.#assertNotFreed();

    if (this.sign() <= 0) {
      throw new WASMArithmeticError('Logarithm of non-positive number', 'log');
    }

    const result = this.#module._nc_mpfr_log(this.#ctx, ...this.#target);
    return this.#wrap(result);
  }

  /**
   * Square root: √this
   */
  sqrt(): HighPrecisionNumber {
    this.#assertNotFreed();

    if (this.sign() < 0) {
      throw new WASMArithmeticError('Square root of negative number', 'sqrt');
    }

    const result = this.#module._nc_mpfr_sqrt(this.#ctx, ...this.#target);
    return this.#wrap(result);
  }

  // ============ Comparison Operations ============

  /**
   * Equality check (exact comparison)
   */
  equals(other: HighPrecisionNumber): boolean {
    return this.toString() === other.toString();
  }

  /**
   * Less than comparison
   */
  lessThan(other: HighPrecisionNumber): boolean {
    const diff = this.subtract(other);
    try {
      return diff.sign() < 0;
    } finally {
      diff.free();
    }
  }

  /**
   * Greater than comparison
   */
  greaterThan(other: HighPrecisionNumber): boolean {
    const diff = this.subtract(other);
    try {
      return diff.sign() > 0;
    } finally {
      diff.free();
    }
  }

  /**
   * Less than or equal comparison
   */
  lessThanOrEqual(other: HighPrecisionNumber): boolean {
    return !this.greaterThan(other);
  }

  /**
   * Greater than or equal comparison
   */
  greaterThanOrEqual(other: HighPrecisionNumber): boolean {
    return !this.lessThan(other);
  }

  // ============ Memory Management ============

  /**
   * Free the native context. Idempotent; the number is unusable afterwards.
   */
  free(): void {
    if (!this.#freed && this.#ctx !== 0) {
      leakedContexts.unregister(this);
      this.#module._nc_mpfr_free_context(this.#ctx);
      this.#ctx = 0;
      this.#freed = true;
    }
  }

  /** Frees the native context at the end of a `using` block. */
  [Symbol.dispose](): void {
    this.free();
  }

  /**
   * Clone this number (creates new WASM allocation)
   */
  clone(): HighPrecisionNumber {
    this.#assertNotFreed();
    return new HighPrecisionNumber(this.#module, this.toString(), this.#options);
  }
}

/**
 * Owns numbers and frees them together, in reverse creation order, on
 * `cleanup()` or at the end of a `using` block.
 */
export class HighPrecisionScope implements Disposable {
  readonly #module: MPFRModule;
  readonly #options: NumberOptions;
  #stack = new DisposableStack();

  /** @param options - Precision and rounding of the numbers `create` makes */
  constructor(module: MPFRModule, options: NumberOptions = {}) {
    this.#module = module;
    this.#options = options;
  }

  /**
   * Track a number for automatic cleanup
   */
  track<T extends HighPrecisionNumber>(num: T): T {
    return this.#stack.use(num);
  }

  /**
   * Create and track a new number
   */
  create(value?: string | number | bigint): HighPrecisionNumber {
    return this.track(new HighPrecisionNumber(this.#module, value, this.#options));
  }

  /**
   * Free every tracked number; the scope stays usable for new numbers.
   */
  cleanup(): void {
    const stack = this.#stack;
    this.#stack = new DisposableStack();
    stack.dispose();
  }

  /** Frees every tracked number at the end of a `using` block. */
  [Symbol.dispose](): void {
    this.cleanup();
  }

  /**
   * Execute function with automatic cleanup
   */
  static async run<T>(
    module: MPFRModule,
    fn: (scope: HighPrecisionScope) => T | Promise<T>,
    options: NumberOptions = {},
  ): Promise<T> {
    using scope = new HighPrecisionScope(module, options);
    return await fn(scope);
  }
}

/**
 * High-level WASM manager with convenience methods.
 *
 * The manager's precision and rounding apply to the numbers it creates (and,
 * through them, to every result computed from those numbers). Managers sharing
 * one module do not affect each other.
 */
export class HighPrecisionManager {
  private module: MPFRModule | null = null;
  private currentPrecision: number;
  private currentRounding: RoundingMode;

  private readonly config: WASMConfig;

  /** @throws WASMArithmeticError for an invalid `config.precision` */
  constructor(config: WASMConfig = {}) {
    this.config = config;
    this.currentPrecision = getPrecisionBits(config.precision ?? 'high');
    this.currentRounding = config.rounding ?? 'nearest';
  }

  /**
   * Attach the WASM module (must be called before use)
   */
  initialize(module: MPFRModule): void {
    this.module = module;
  }

  /**
   * Set the precision of numbers this manager creates from now on
   *
   * @throws WASMArithmeticError for a bit count that is not an integer in 1..MAX_PRECISION_BITS
   */
  setPrecision(mode: PrecisionMode | number): void {
    const bits = getPrecisionBits(mode);
    this.currentPrecision = bits;

    if (this.config.enableLogging) {
      console.log(`[WASM] Precision set to ${bits} bits`);
    }
  }

  /**
   * Get current precision in bits
   */
  getPrecision(): number {
    return this.currentPrecision;
  }

  /**
   * Set the rounding mode of numbers this manager creates from now on
   */
  setRounding(mode: RoundingMode): void {
    this.currentRounding = mode;
  }

  /**
   * Get current rounding mode
   */
  getRounding(): RoundingMode {
    return this.currentRounding;
  }

  /** Precision and rounding of the numbers this manager creates. */
  get #options(): NumberOptions {
    return { precision: this.currentPrecision, rounding: this.currentRounding };
  }

  #requireModule(operation: string): MPFRModule {
    if (!this.module) {
      throw new WASMArithmeticError('Module not initialized', operation);
    }
    return this.module;
  }

  /**
   * Create new high-precision number
   */
  create(value?: string | number | bigint): HighPrecisionNumber {
    return new HighPrecisionNumber(this.#requireModule('create'), value, this.#options);
  }

  /**
   * Create mathematical constant π
   */
  pi(): HighPrecisionNumber {
    return HighPrecisionNumber.pi(this.#requireModule('pi'), this.#options);
  }

  /**
   * Create mathematical constant e
   */
  e(): HighPrecisionNumber {
    return HighPrecisionNumber.e(this.#requireModule('e'), this.#options);
  }

  /**
   * Create scope for automatic memory management
   */
  scope(): HighPrecisionScope {
    return new HighPrecisionScope(this.#requireModule('scope'), this.#options);
  }

  /**
   * Execute computation with automatic cleanup
   */
  async compute<T>(fn: (scope: HighPrecisionScope) => T | Promise<T>): Promise<T> {
    return HighPrecisionScope.run(this.#requireModule('compute'), fn, this.#options);
  }
}

/**
 * Create high-precision manager with configuration
 */
export function createHighPrecision(config?: WASMConfig): HighPrecisionManager {
  return new HighPrecisionManager(config);
}
