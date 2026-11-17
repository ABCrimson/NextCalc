# MPFR/GMP WebAssembly Module

> [!WARNING]
> **Status: scaffolding only** — no compiled WASM artifacts are built yet. When the module is unavailable, `getHighPrecision()` **throws** rather than silently degrading precision; the pure-JS mock (`createMockWASM` in `src/wasm/mock.ts`) is only used by tests and is never substituted into production. The MPFR/Emscripten build described below is the target, not the current state.

This directory contains the WebAssembly module for arbitrary precision arithmetic using MPFR (Multiple Precision Floating-Point Reliable Library) and GMP (GNU Multiple Precision Arithmetic Library).

## Prerequisites

Emscripten ships no GMP or MPFR port, so both libraries have to be built for
wasm32 from source before the bindings link. `native/wasm.Dockerfile` does this, so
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

This runs `docker build -f native/wasm.Dockerfile -o ./src/wasm/compiled .` in
`packages/math-engine`. The image's `builder` stage runs `native/build.sh release`
(the one script that holds the `emcc` invocation); the final `output` stage
exports only `mpfr.js` and `mpfr.wasm`.

To run `native/build.sh` outside Docker, activate an Emscripten SDK, build GMP
and MPFR for wasm32 the way the `deps` stage of `native/wasm.Dockerfile` does, and
point `WASM_PREFIX` at that install prefix (default `/opt/wasm`):

```bash
WASM_PREFIX=/path/to/wasm-prefix ./packages/math-engine/native/build.sh release   # or: debug
```

The script checks for `include/gmp.h`, `include/mpfr.h`, `lib/libgmp.a` and
`lib/libmpfr.a` under `WASM_PREFIX` and stops with an error when one is
missing. On Windows, run it from WSL.

## Output

The build writes to `packages/math-engine/src/wasm/compiled/` (git-ignored):

- `mpfr.wasm` - The WebAssembly binary (`native/build.sh` warns above 5 MB)
- `mpfr.js` - ES module factory `createMPFRModule` with the Emscripten glue
- `mpfr.wasm.map` - Source map (debug builds only)

## Usage

Every number carries its own precision (bits of significand) and rounding
mode, and every operation rounds its result to the precision and rounding mode
of the number it is called on (`a.add(b)` uses `a`'s). Nothing is shared
between numbers, so managers and numbers with different settings can run side
by side on one module. Defaults: 256 bits (~77 decimal digits), round to
nearest. Rounding modes are `'nearest'` (ties to even), `'zero'`, `'up'`
(toward +∞) and `'down'` (toward −∞).

```typescript
import {
  createHighPrecision,
  getHighPrecision,
  HighPrecisionNumber,
} from '@nextcalc/math-engine/wasm';

// Throws when the WASM module is not built
const module = await getHighPrecision();

const manager = createHighPrecision({ precision: 256, rounding: 'nearest' });
manager.initialize(module);

// A scope frees every number it tracks when the block ends
{
  using scope = manager.scope();
  const a = scope.create('1.23456789012345678901234567890');
  const b = scope.create('9.87654321098765432109876543210');
  const sum = scope.track(a.add(b));
  console.log(sum.toString()); // as many digits as 256 bits need to read back exactly

  // sin(π/4) = √2/2
  const pi = scope.track(manager.pi());
  const sinPi4 = scope.track(pi.divide(scope.create(4)).sin());
  console.log(sinPi4.toString(10, 30)); // 30 significant digits
}

// Numbers with their own precision and rounding, each freed by `using`
{
  using one = new HighPrecisionNumber(module, 1, { precision: 10, rounding: 'down' });
  using three = new HighPrecisionNumber(module, 3, { precision: 10 });
  using third = one.divide(three); // 10 bits, rounded down: 682/2048
  console.log(third.toString()); // 0.33301
}
```

`toString(base = 10, digits = 0)`: `digits = 0` prints as many significant
digits as the number's precision needs for the text to read back to the same
value; a positive `digits` rounds to that many significant digits.

`free()` releases a number at once; a `using` declaration or a
`HighPrecisionScope` does it at the end of the block, and a
FinalizationRegistry frees numbers that are garbage-collected unreleased.

## Integration with Compute Worker

The WASM module is designed to run in a Web Worker:

```typescript
// Sketch of a worker consumer; no app code imports this module yet
import { getWASMManager } from '@nextcalc/math-engine/wasm';

const manager = getWASMManager();

self.onmessage = async (event) => {
  // Loads the module on the first message and reuses it afterwards
  using result = await manager.createNumber(event.data.value, { precision: 512 });
  // ... perform operations

  self.postMessage({ result: result.toString() });
};
```

## Performance

- **Precision:** Per number, 1 to 2147483391 bits (default: 256 bits = ~77 decimal digits)
- **Binary size:** `native/build.sh` warns when `mpfr.wasm` exceeds 5 MB
- **Operation timings:** not measured yet (the module has not been built)

## Architecture

```
┌─────────────────────────────────────────┐
│          TypeScript Layer               │
│  (wrapper.ts API; loader.ts loads WASM) │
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

`packages/math-engine/native/build.sh` holds the `emcc` invocation. Every build passes:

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
pnpm --filter @nextcalc/math-engine test src/wasm
```

## Troubleshooting

### `native/build.sh` fails with "Emscripten (emcc) not found" or "Missing .../libmpfr.a"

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

1. Check the precision of the number an operation is called on (`x.precision`):
   the result takes that number's precision, not the other operand's
2. Check its rounding mode (`x.rounding`; default `'nearest'`, MPFR_RNDN)
3. Make sure no number is used after `free()`, the end of its `using` block, or
   its scope's `cleanup()`

## Native syntax check

`mpfr_wrapper.cpp` compiles without Emscripten for a quick check against a
system MPFR (on Windows, from WSL with `libmpfr-dev` installed):

```bash
g++ -std=c++17 -Wall -Wextra -fsyntax-only packages/math-engine/native/mpfr_wrapper.cpp
```

## Further Reading

- [MPFR Documentation](https://www.mpfr.org/mpfr-current/mpfr.html)
- [GMP Documentation](https://gmplib.org/manual/)
- [Emscripten Documentation](https://emscripten.org/docs/)
- [WebAssembly Documentation](https://webassembly.org/)
