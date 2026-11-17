# MPFR/GMP WebAssembly Module

> [!WARNING]
> **Status: scaffolding only** — no compiled WASM artifacts are built yet. When the module is unavailable, `getHighPrecision()` **throws** rather than silently degrading precision; the pure-JS mock (`createMockWASM` in `src/wasm/mock.ts`) is only used by tests/dev, not substituted into production. The MPFR/Emscripten build described below is the target, not the current state.

This directory contains the WebAssembly module for arbitrary precision arithmetic using MPFR (Multiple Precision Floating-Point Reliable Library) and GMP (GNU Multiple Precision Arithmetic Library).

## Prerequisites

Emscripten ships no GMP or MPFR port, so both libraries have to be built for
wasm32 from source before the bindings link. `Dockerfile.wasm` does this, so
the only host requirement is Docker:

- **Docker** (Docker Desktop on Windows and macOS, Docker Engine on Linux)

The image pins `emscripten/emsdk:7.0.0` by digest and builds GMP 6.3.0 and
MPFR 4.2.2 (tarballs from ftp.gnu.org, checked against pinned SHA-256 sums)
with `emconfigure ./configure --host=none` into `/opt/wasm`.

## Building

From the repository root:

```bash
pnpm --filter @nextcalc/math-engine wasm:docker
```

This runs `docker build -f Dockerfile.wasm -o ./src/wasm/compiled .` in
`packages/math-engine`. The image's `builder` stage runs `wasm-build.sh release`
(the one script that holds the `emcc` invocation); the final `output` stage
exports only `mpfr.js` and `mpfr.wasm`.

To run `wasm-build.sh` outside Docker, activate an Emscripten SDK, build GMP
and MPFR for wasm32 the way the `deps` stage of `Dockerfile.wasm` does, and
point `WASM_PREFIX` at that install prefix (default `/opt/wasm`):

```bash
WASM_PREFIX=/path/to/wasm-prefix ./packages/math-engine/wasm-build.sh release   # or: debug
```

The script checks for `include/gmp.h`, `include/mpfr.h`, `lib/libgmp.a` and
`lib/libmpfr.a` under `WASM_PREFIX` and stops with an error when one is
missing. On Windows, run it from WSL.

## Output

The build writes to `packages/math-engine/src/wasm/compiled/` (git-ignored):

- `mpfr.wasm` - The WebAssembly binary (`wasm-build.sh` warns above 5 MB)
- `mpfr.js` - ES module factory `createMPFRModule` with the Emscripten glue
- `mpfr.wasm.map` - Source map (debug builds only)

## Usage

```typescript
import { getWASMManager } from '@nextcalc/math-engine/wasm';

// Initialize WASM module
const manager = getWASMManager();
await manager.initialize();

// Set precision (256 bits = ~77 decimal digits)
await manager.setPrecision(256);

// Create numbers
const a = await manager.createNumber('1.23456789012345678901234567890');
const b = await manager.createNumber('9.87654321098765432109876543210');

// Perform operations
const sum = a.add(b);
console.log(sum.toString()); // High precision result

// Transcendental functions
const pi = await manager.createPi();
const sin_pi_4 = pi.divide(await manager.createNumber('4')).sin();
console.log(sin_pi_4.toString()); // Should be sqrt(2)/2

// Clean up
a.free();
b.free();
sum.free();
pi.free();
sin_pi_4.free();
```

## Integration with Compute Worker

The WASM module is designed to run in a Web Worker:

```typescript
// Sketch of a worker consumer; no app code imports this module yet
import { getWASMManager } from '@nextcalc/math-engine/wasm';

const manager = getWASMManager();

self.onmessage = async (event) => {
  await manager.initialize();

  // Use WASM for high-precision calculations
  const result = await manager.createNumber(event.data.value);
  // ... perform operations

  self.postMessage({ result: result.toString() });
};
```

## Performance

- **Precision:** Configurable (default: 256 bits = ~77 decimal digits)
- **Binary size:** `wasm-build.sh` warns when `mpfr.wasm` exceeds 5 MB
- **Typical operations:** < 10ms for 256-bit precision
- **Transcendental functions:** < 50ms for 256-bit precision

## Architecture

```
┌─────────────────────────────────────────┐
│          TypeScript Layer               │
│  (loader.ts - High-level API)           │
└──────────────────┬──────────────────────┘
                   │
┌──────────────────▼──────────────────────┐
│          WASM Module (mpfr.js)          │
│  (JavaScript glue code)                 │
└──────────────────┬──────────────────────┘
                   │
┌──────────────────▼──────────────────────┐
│        C++ Wrapper (mpfr_wrapper.cpp)   │
│  - Memory management                    │
│  - Type conversions                     │
│  - Function exports                     │
└──────────────────┬──────────────────────┘
                   │
┌──────────────────▼──────────────────────┐
│            MPFR/GMP Libraries           │
│  - Arbitrary precision arithmetic       │
│  - Transcendental functions             │
└─────────────────────────────────────────┘
```

## Build Configuration

`packages/math-engine/wasm-build.sh` holds the `emcc` invocation. Every build passes:

- `-sMODULARIZE=1` - Export as a module factory
- `-sEXPORT_ES6=1` - Emit an ES module
- `-sEXPORT_NAME=createMPFRModule` - Name of the exported module factory
- `-sALLOW_MEMORY_GROWTH=1` - Dynamic memory allocation
- `-sINITIAL_MEMORY=16777216` - 16 MB initial heap
- `-sMAXIMUM_MEMORY=2147483648` - 2 GB maximum heap
- `-sSTACK_SIZE=5242880` - 5 MB stack
- `-sENVIRONMENT=web,worker` - Target browser and Web Worker environments only
- `-sFILESYSTEM=0` - Drop the Emscripten filesystem shim
- `-sTEXTDECODER=2` - Always use the native `TextDecoder`
- `-sABORTING_MALLOC=0` - `malloc` returns null on failure instead of aborting
- `-sEXPORTED_FUNCTIONS=[...]` / `-sEXPORTED_RUNTIME_METHODS=[...]` - The C exports and the runtime helpers (`ccall`, `cwrap`, `UTF8ToString`, `stringToUTF8`, `lengthBytesUTF8`, `getValue`, `setValue`)
- `-I$WASM_PREFIX/include -L$WASM_PREFIX/lib -lmpfr -lgmp` - Link the wasm32 MPFR and GMP static libraries
- `--no-entry` - Build as a library with no `main()`

Release builds add `-O3 -flto`. Debug builds add `-gsource-map`, `-sASSERTIONS=2`,
`-sSAFE_HEAP=1`, `-sSTACK_OVERFLOW_CHECK=2` and `--source-map-base http://localhost:3000/`.

## Testing

`src/wasm/mock.test.ts` covers the pure-JS mock:

```bash
pnpm --filter @nextcalc/math-engine exec vitest run src/wasm
```

## Troubleshooting

### `wasm-build.sh` fails with "Emscripten (emcc) not found" or "Missing .../libmpfr.a"

**Solution:** The script needs an activated Emscripten SDK and GMP/MPFR built
for wasm32 under `WASM_PREFIX`. Use the Docker build, which provides both:

```bash
pnpm --filter @nextcalc/math-engine wasm:docker
```

### WASM module fails to load

**Solution:** Check browser console for specific error. Common issues:

1. WASM file not found - verify build completed successfully
2. CORS errors - make sure WASM is served with correct MIME type
3. Memory errors - increase `INITIAL_MEMORY` in build script

### Incorrect results

**Solution:**

1. Verify precision is set correctly: `await manager.setPrecision(256)`
2. Check for rounding mode (default: MPFR_RNDN - round to nearest)
3. Ensure proper memory cleanup with `.free()` calls

## Further Reading

- [MPFR Documentation](https://www.mpfr.org/mpfr-current/mpfr.html)
- [GMP Documentation](https://gmplib.org/manual/)
- [Emscripten Documentation](https://emscripten.org/docs/)
- [WebAssembly Documentation](https://webassembly.org/)
