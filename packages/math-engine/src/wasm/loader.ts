/**
 * WASM module loader for MPFR arbitrary precision arithmetic
 * Provides TypeScript bindings for the C++ WASM module
 */

import { HighPrecisionNumber } from './wrapper';

/**
 * WASM Module Interface
 */
export interface MPFRModule {
  // Memory management
  _malloc(size: number): number;
  _free(ptr: number): void;

  // Context management
  _mpfr_init_default(): number;
  _mpfr_free_context(ctx: number): void;
  _mpfr_set_default_precision(prec: number): void;

  // String conversion
  _mpfr_from_string(str: number, base: number): number;
  _mpfr_to_string(ctx: number, base: number, n_digits: number): number;

  // Arithmetic operations
  _mpfr_add(a: number, b: number): number;
  _mpfr_sub(a: number, b: number): number;
  _mpfr_mul(a: number, b: number): number;
  _mpfr_div(a: number, b: number): number;
  _mpfr_pow(base: number, exp: number): number;

  // Transcendental functions
  _mpfr_sin(ctx: number): number;
  _mpfr_cos(ctx: number): number;
  _mpfr_tan(ctx: number): number;
  _mpfr_exp(ctx: number): number;
  _mpfr_log(ctx: number): number;
  _mpfr_sqrt(ctx: number): number;
  _mpfr_abs(ctx: number): number;

  // Constants
  _mpfr_const_pi(): number;
  _mpfr_const_e(): number;

  // Utility methods
  getValue(ptr: number, type: string): number;
  setValue(ptr: number, value: number, type: string): void;
  UTF8ToString(ptr: number): string;
  stringToUTF8(str: string, outPtr: number, maxBytesToWrite: number): void;
  lengthBytesUTF8(str: string): number;
}

/**
 * Number over the MPFR module; the same class as `HighPrecisionNumber`.
 */
export { HighPrecisionNumber as MPFRNumber };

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
   * Load WASM module
   */
  private async loadModule(): Promise<MPFRModule> {
    try {
      // Dynamic import of WASM module
      // In production, this would load the compiled mpfr.js
      const createMPFRModule = (await import('./mpfr.js')).default;
      const module = await createMPFRModule();
      return module as MPFRModule;
    } catch (error) {
      throw new Error(
        `Failed to load MPFR WASM module: ${error instanceof Error ? error.message : String(error)}\n` +
          'Make sure the WASM module is compiled by running: cd src/wasm/native && ./build.sh',
        { cause: error },
      );
    }
  }

  /**
   * Set precision for all subsequent operations
   * @param bits - Precision in bits (default: 256)
   */
  async setPrecision(bits: number): Promise<void> {
    const module = await this.initialize();
    module._mpfr_set_default_precision(bits);
  }

  /**
   * Create MPFR number from value
   */
  async createNumber(value: string | number | bigint): Promise<HighPrecisionNumber> {
    return new HighPrecisionNumber(await this.initialize(), value);
  }

  /**
   * Create constant π
   */
  async createPi(): Promise<HighPrecisionNumber> {
    return HighPrecisionNumber.pi(await this.initialize());
  }

  /**
   * Create constant e
   */
  async createE(): Promise<HighPrecisionNumber> {
    return HighPrecisionNumber.e(await this.initialize());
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
 * unavailability instead of receiving f64 arithmetic disguised as 50-digit MPFR.
 *
 * To enable high precision, build the module (requires Emscripten):
 *   pnpm --filter @nextcalc/math-engine build:wasm
 *
 * The JS mock (`createMockWASM`) remains available for tests, but is no longer
 * substituted silently in production.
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
        'Run `pnpm --filter @nextcalc/math-engine build:wasm` (requires Emscripten) to enable it. ' +
        `Underlying error: ${err instanceof Error ? err.message : String(err)}`,
      { cause: err },
    );
  }
}
