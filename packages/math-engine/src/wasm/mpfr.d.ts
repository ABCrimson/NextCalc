/**
 * Type of the Emscripten module factory the WASM build writes to
 * src/wasm/compiled/mpfr.js (git-ignored, absent until built), which
 * loader.ts imports dynamically.
 */

declare module '*/compiled/mpfr.js' {
  /** Instantiates the module (`-sMODULARIZE -sEXPORT_NAME=createMPFRModule`). */
  export default function createMPFRModule(): Promise<import('./loader').MPFRModule>;
}
