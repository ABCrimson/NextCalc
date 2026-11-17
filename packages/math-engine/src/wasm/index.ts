/**
 * WASM module for arbitrary precision arithmetic
 *
 * This module provides access to MPFR/GMP compiled to WebAssembly
 * for high-precision mathematical operations.
 *
 * Note: Requires the WASM module to be built first.
 * Run: pnpm --filter @nextcalc/math-engine wasm:docker
 *
 * See ./README.md for detailed setup instructions.
 */

// Module loading
export { getHighPrecision, getWASMManager, type MPFRModule, MPFRWASMManager } from './loader';
// Pure-JS mock of the module, for tests
export {
  createMockWASM,
  MockHighPrecisionNumber,
  type MockMPFRModule,
  MockWASMManager,
} from './mock';
// Numbers, scopes and the manager over a loaded module
export {
  createHighPrecision,
  DEFAULT_PRECISION_BITS,
  HighPrecisionManager,
  HighPrecisionNumber,
  HighPrecisionScope,
  MAX_PRECISION_BITS,
  NATIVE_ROUNDING,
  type NumberOptions,
  type PrecisionMode,
  type RoundingMode,
  WASMArithmeticError,
  type WASMConfig,
} from './wrapper';
