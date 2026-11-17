#!/bin/bash
# MPFR/GMP WASM Build Script for NextCalc Pro
#
# Compiles native/mpfr_wrapper.cpp with Emscripten and links it
# against GMP and MPFR static libraries built for wasm32 (Emscripten ships
# no GMP or MPFR port). Output: src/wasm/compiled/mpfr.js + mpfr.wasm.
#
# Prerequisites:
#   - Emscripten (emcc) on PATH
#   - GMP and MPFR installed for wasm32 under $WASM_PREFIX
#     (include/gmp.h, include/mpfr.h, lib/libgmp.a, lib/libmpfr.a)
#
# native/wasm.Dockerfile provides both and is the supported way to run this script:
#   pnpm --filter @nextcalc/math-engine wasm:docker
#
# Usage:
#   WASM_PREFIX=/path/to/wasm-prefix ./native/build.sh [debug|release]

set -e  # Exit on error
set -u  # Exit on undefined variable

# Paths below are relative to the package root, wherever the script is run from
cd "$(dirname "$0")/.."

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
BUILD_MODE="${1:-release}"
SOURCE_DIR="native"
OUTPUT_DIR="./src/wasm/compiled"
SOURCE_FILE="$SOURCE_DIR/mpfr_wrapper.cpp"
OUTPUT_BASE="$OUTPUT_DIR/mpfr"
WASM_PREFIX="${WASM_PREFIX:-/opt/wasm}"

# Build flags
COMMON_FLAGS=(
  -sMODULARIZE=1
  -sEXPORT_ES6=1
  -sEXPORT_NAME=createMPFRModule
  -sALLOW_MEMORY_GROWTH=1
  -sINITIAL_MEMORY=16777216         # 16MB
  -sMAXIMUM_MEMORY=2147483648       # 2GB
  -sSTACK_SIZE=5242880              # 5MB
  -sENVIRONMENT=web,worker
  -sFILESYSTEM=0
  -sTEXTDECODER=2
  -sABORTING_MALLOC=0
  --no-entry
)

# Exported WASM functions: the nc_mpfr_* bindings of mpfr_wrapper.cpp (the
# MPFRModule interface in src/wasm/loader.ts) plus the heap allocator
EXPORTED_FUNCTIONS='[
  "_nc_mpfr_init",
  "_nc_mpfr_free_context",
  "_nc_mpfr_from_string",
  "_nc_mpfr_to_string",
  "_nc_mpfr_trunc_to_string",
  "_nc_mpfr_sgn",
  "_nc_mpfr_is_integer",
  "_nc_mpfr_is_nan",
  "_nc_mpfr_add",
  "_nc_mpfr_sub",
  "_nc_mpfr_mul",
  "_nc_mpfr_div",
  "_nc_mpfr_pow",
  "_nc_mpfr_sin",
  "_nc_mpfr_cos",
  "_nc_mpfr_tan",
  "_nc_mpfr_exp",
  "_nc_mpfr_log",
  "_nc_mpfr_sqrt",
  "_nc_mpfr_abs",
  "_nc_mpfr_const_pi",
  "_nc_mpfr_const_e",
  "_malloc",
  "_free"
]'

# Exported JavaScript runtime methods
EXPORTED_RUNTIME='[
  "ccall",
  "cwrap",
  "UTF8ToString",
  "stringToUTF8",
  "lengthBytesUTF8",
  "getValue",
  "setValue"
]'

# Helper functions
print_header() {
  echo -e "${BLUE}═══════════════════════════════════════════════════════${NC}"
  echo -e "${BLUE}  MPFR/GMP WASM Builder for NextCalc Pro${NC}"
  echo -e "${BLUE}═══════════════════════════════════════════════════════${NC}"
}

print_error() {
  echo -e "${RED}❌ Error: $1${NC}" >&2
}

print_success() {
  echo -e "${GREEN}✅ $1${NC}"
}

print_warning() {
  echo -e "${YELLOW}⚠️  Warning: $1${NC}"
}

print_info() {
  echo -e "${BLUE}ℹ️  $1${NC}"
}

check_prerequisites() {
  print_info "Checking prerequisites..."

  # Check for emcc
  if ! command -v emcc &> /dev/null; then
    print_error "Emscripten (emcc) not found"
    echo ""
    echo "Please install and activate Emscripten SDK:"
    echo ""
    echo "  git clone https://github.com/emscripten-core/emsdk.git"
    echo "  cd emsdk"
    echo "  ./emsdk install latest"
    echo "  ./emsdk activate latest"
    echo "  source ./emsdk_env.sh  # or emsdk_env.bat on Windows"
    echo ""
    echo "Or run the hermetic build: pnpm --filter @nextcalc/math-engine wasm:docker"
    exit 1
  fi

  # Print Emscripten version
  EMCC_VERSION=$(emcc --version | head -n1)
  print_success "Found: $EMCC_VERSION"

  # Check for source file
  if [ ! -f "$SOURCE_FILE" ]; then
    print_error "Source file not found: $SOURCE_FILE"
    exit 1
  fi

  # Check for GMP/MPFR built for wasm32 (Emscripten has no port for either)
  local missing=0
  for f in include/gmp.h include/mpfr.h lib/libgmp.a lib/libmpfr.a; do
    if [ ! -f "$WASM_PREFIX/$f" ]; then
      print_error "Missing $WASM_PREFIX/$f"
      missing=1
    fi
  done
  if [ "$missing" -ne 0 ]; then
    echo ""
    echo "Build GMP and MPFR for wasm32 into \$WASM_PREFIX (see the deps stage"
    echo "of native/wasm.Dockerfile), or run: pnpm --filter @nextcalc/math-engine wasm:docker"
    exit 1
  fi
  print_success "Found GMP/MPFR for wasm32 in $WASM_PREFIX"

  print_success "Prerequisites check passed"
}

create_output_dir() {
  mkdir -p "$OUTPUT_DIR"
  print_success "Created output directory: $OUTPUT_DIR"
}

build_wasm() {
  print_info "Building WASM module in $BUILD_MODE mode..."

  local flags=("${COMMON_FLAGS[@]}")

  # Add mode-specific flags
  if [ "$BUILD_MODE" = "debug" ]; then
    print_info "Debug mode: Including source maps and assertions"
    flags+=(
      -gsource-map
      -sASSERTIONS=2
      -sSAFE_HEAP=1
      -sSTACK_OVERFLOW_CHECK=2
      --source-map-base http://localhost:3000/
    )
  else
    print_info "Release mode: Optimizing for speed"
    flags+=(
      -O3
      -flto
    )
  fi

  # Build command (set -e aborts the script if emcc fails)
  emcc "$SOURCE_FILE" \
    -o "$OUTPUT_BASE.js" \
    -I"$WASM_PREFIX/include" \
    "${flags[@]}" \
    -sEXPORTED_FUNCTIONS="$EXPORTED_FUNCTIONS" \
    -sEXPORTED_RUNTIME_METHODS="$EXPORTED_RUNTIME" \
    -L"$WASM_PREFIX/lib" \
    -lmpfr \
    -lgmp

  print_success "Compilation successful"
}

verify_output() {
  print_info "Verifying build output..."

  # Check WASM file
  if [ ! -f "$OUTPUT_BASE.wasm" ]; then
    print_error "WASM file not generated: $OUTPUT_BASE.wasm"
    exit 1
  fi

  # Check JS file
  if [ ! -f "$OUTPUT_BASE.js" ]; then
    print_error "JavaScript file not generated: $OUTPUT_BASE.js"
    exit 1
  fi

  # Get file sizes
  WASM_SIZE=$(du -h "$OUTPUT_BASE.wasm" | cut -f1)
  JS_SIZE=$(du -h "$OUTPUT_BASE.js" | cut -f1)

  # Get exact byte sizes for validation
  if [[ "$OSTYPE" == "darwin"* ]]; then
    WASM_BYTES=$(stat -f%z "$OUTPUT_BASE.wasm")
  else
    WASM_BYTES=$(stat -c%s "$OUTPUT_BASE.wasm")
  fi

  print_success "Generated files:"
  echo "   - WASM: $OUTPUT_BASE.wasm ($WASM_SIZE)"
  echo "   - JS:   $OUTPUT_BASE.js ($JS_SIZE)"

  # Validate size constraints
  MAX_SIZE=$((5 * 1024 * 1024))  # 5MB warning threshold

  if [ "$WASM_BYTES" -gt "$MAX_SIZE" ]; then
    print_warning "WASM binary exceeds 5MB ($WASM_SIZE)"
    print_info "Consider optimizing or reducing functionality"
  else
    print_success "WASM size within acceptable limits"
  fi

  # Check for source map (debug mode)
  if [ "$BUILD_MODE" = "debug" ] && [ -f "$OUTPUT_BASE.wasm.map" ]; then
    MAP_SIZE=$(du -h "$OUTPUT_BASE.wasm.map" | cut -f1)
    print_info "Source map: $OUTPUT_BASE.wasm.map ($MAP_SIZE)"
  fi
}

print_summary() {
  echo ""
  echo -e "${GREEN}════════════════════════════════════════════════════════${NC}"
  echo -e "${GREEN}  Build Complete!${NC}"
  echo -e "${GREEN}════════════════════════════════════════════════════════${NC}"
  echo ""
  echo "Build mode:    $BUILD_MODE"
  echo "Output:        $OUTPUT_DIR/"
  echo ""
  echo -e "${BLUE}Next steps:${NC}"
  echo ""
  echo "  1. Run tests:"
  echo "     pnpm test --filter=@nextcalc/math-engine"
  echo ""
  echo "  2. Import in your code:"
  echo "     import { getWASMManager } from '@nextcalc/math-engine/wasm';"
  echo ""
  echo "  3. For debugging, rebuild with:"
  echo "     ./native/build.sh debug"
  echo ""
  if [ "$BUILD_MODE" = "debug" ]; then
    echo -e "${YELLOW}Debug mode notes:${NC}"
    echo "  - Source maps enabled for browser debugging"
    echo "  - Assertions and safety checks active"
    echo "  - ~3-5x larger binary size"
    echo "  - DO NOT use in production"
    echo ""
  fi
}

# Main execution
main() {
  print_header
  echo ""

  check_prerequisites
  echo ""

  create_output_dir
  echo ""

  build_wasm
  echo ""

  verify_output
  echo ""

  print_summary
}

# Run main function
main "$@"
