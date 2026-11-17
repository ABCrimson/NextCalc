/**
 * WASM module loader for MPFR arbitrary precision arithmetic
 * Provides TypeScript bindings for the C++ WASM module
 */

import { HighPrecisionNumber, type NumberOptions } from './wrapper';

/**
 * The compiled module's interface (src/wasm/native/mpfr_wrapper.cpp).
 *
 * Contexts and strings are pointers into the WASM heap; 0 is null. Every
 * operation that yields a number takes the result precision in bits (`prec`)
 * and a rounding code (`rnd`, see `NATIVE_ROUNDING`) and returns a new context,
 * or 0 when `prec` or `rnd` is out of range.
 */
export interface MPFRModule {
  // Memory management
  _malloc(size: number): number;
  _free(ptr: number): void;

  // Context management
  _nc_mpfr_init(prec: number): number;
  _nc_mpfr_free_context(ctx: number): void;

  // String conversion
  _nc_mpfr_from_string(str: number, base: number, prec: number, rnd: number): number;
  _nc_mpfr_to_string(ctx: number, base: number, n_digits: number): number;
  /** The value truncated toward zero as a base-10 integer string; 0 for NaN and the infinities. */
  _nc_mpfr_trunc_to_string(ctx: number): number;

  // Predicates (1 for true, 0 for false; sgn is -1, 0 or 1, and 0 for NaN)
  _nc_mpfr_sgn(ctx: number): number;
  _nc_mpfr_is_integer(ctx: number): number;
  _nc_mpfr_is_nan(ctx: number): number;

  // Arithmetic operations
  _nc_mpfr_add(a: number, b: number, prec: number, rnd: number): number;
  _nc_mpfr_sub(a: number, b: number, prec: number, rnd: number): number;
  _nc_mpfr_mul(a: number, b: number, prec: number, rnd: number): number;
  _nc_mpfr_div(a: number, b: number, prec: number, rnd: number): number;
  _nc_mpfr_pow(base: number, exp: number, prec: number, rnd: number): number;

  // Transcendental functions
  _nc_mpfr_sin(ctx: number, prec: number, rnd: number): number;
  _nc_mpfr_cos(ctx: number, prec: number, rnd: number): number;
  _nc_mpfr_tan(ctx: number, prec: number, rnd: number): number;
  _nc_mpfr_exp(ctx: number, prec: number, rnd: number): number;
  _nc_mpfr_log(ctx: number, prec: number, rnd: number): number;
  _nc_mpfr_sqrt(ctx: number, prec: number, rnd: number): number;
  _nc_mpfr_abs(ctx: number, prec: number, rnd: number): number;

  // Constants
  _nc_mpfr_const_pi(prec: number, rnd: number): number;
  _nc_mpfr_const_e(prec: number, rnd: number): number;

  // Utility methods
  getValue(ptr: number, type: string): number;
  setValue(ptr: number, value: number, type: string): void;
  UTF8ToString(ptr: number): string;
  stringToUTF8(str: string, outPtr: number, maxBytesToWrite: number): void;
  lengthBytesUTF8(str: string): number;
}

/** The command that builds the WASM module (Docker, from the repository root). */
const BUILD_COMMAND = 'pnpm --filter @nextcalc/math-engine wasm:docker';

/**
 * WASM Module Manager
 */
export class MPFRWASMManager {
  private module: MPFRModule | null = null;
  private initPromise: Promise<MPFRModule> | null = null;

  /**
   * Initialize WASM module
   */
  async initialize(): Promise<MPFRModule> {
    if (this.module) {
      return this.module;
    }

    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = this.loadModule();
    this.module = await this.initPromise;
    return this.module;
  }

  /**
   * Load the compiled module (src/wasm/compiled/mpfr.js, written by the WASM build)
   */
  private async loadModule(): Promise<MPFRModule> {
    try {
      const createMPFRModule = (await import('./compiled/mpfr.js')).default;
      return await createMPFRModule();
    } catch (error) {
      throw new Error(
        `Failed to load MPFR WASM module: ${error instanceof Error ? error.message : String(error)}\n` +
          `Make sure the WASM module is compiled by running: ${BUILD_COMMAND}`,
        { cause: error },
      );
    }
  }

  /**
   * Create MPFR number from value
   * @param options - Precision and rounding (default: 256 bits, round to nearest)
   */
  async createNumber(
    value: string | number | bigint,
    options?: NumberOptions,
  ): Promise<HighPrecisionNumber> {
    return new HighPrecisionNumber(await this.initialize(), value, options);
  }

  /**
   * Create constant π
   */
  async createPi(options?: NumberOptions): Promise<HighPrecisionNumber> {
    return HighPrecisionNumber.pi(await this.initialize(), options);
  }

  /**
   * Create constant e
   */
  async createE(options?: NumberOptions): Promise<HighPrecisionNumber> {
    return HighPrecisionNumber.e(await this.initialize(), options);
  }
}

// Singleton instance
let wasmManager: MPFRWASMManager | null = null;

/**
 * Get global WASM manager instance
 */
export function getWASMManager(): MPFRWASMManager {
  if (!wasmManager) {
    wasmManager = new MPFRWASMManager();
  }
  return wasmManager;
}

/**
 * Get the high-precision (MPFR) arithmetic module backed by the compiled WASM.
 *
 * High precision requires the MPFR WASM module to be built and present. If
 * WebAssembly is unavailable or the module is not built, this THROWS rather
 * than silently returning reduced-precision results — callers must surface the
 * unavailability instead of receiving f64 arithmetic disguised as MPFR.
 *
 * To enable high precision, build the module (requires Docker):
 *   pnpm --filter @nextcalc/math-engine wasm:docker
 *
 * The JS mock (`createMockWASM`) is for tests only; nothing substitutes it for
 * the real module.
 *
 * @throws Error if high-precision (MPFR) arithmetic is unavailable
 * @returns The real MPFR WASM module
 */
export async function getHighPrecision(): Promise<MPFRModule> {
  if (typeof WebAssembly === 'undefined') {
    throw new Error(
      'High-precision (MPFR) arithmetic is unavailable: WebAssembly is not supported in this environment.',
    );
  }

  try {
    return await getWASMManager().initialize();
  } catch (err) {
    throw new Error(
      'High-precision (MPFR) arithmetic is unavailable: the MPFR WASM module is not built. ' +
        `Run \`${BUILD_COMMAND}\` (requires Docker) to enable it. ` +
        `Underlying error: ${err instanceof Error ? err.message : String(err)}`,
      { cause: err },
    );
  }
}
