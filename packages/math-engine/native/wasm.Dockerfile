# syntax=docker/dockerfile:1
# WASM Build Environment for NextCalc Math Engine
# Builds GMP and MPFR for wasm32 from source (Emscripten ships no port for
# either), then compiles the MPFR bindings with native/build.sh.
#
# Usage (from packages/math-engine, which is also the build context):
#   pnpm --filter @nextcalc/math-engine wasm:docker
#   (runs: docker build -f native/wasm.Dockerfile -o ./src/wasm/compiled .)
#
# Output:
#   mpfr.js + mpfr.wasm in the output directory

# Stage 1: GMP + MPFR static libraries for wasm32, installed into /opt/wasm
FROM emscripten/emsdk:7.0.0@sha256:6bd7aef93408b10bf7b36642cb7c91119b302f720b9ec2d20439f73cf07fe894 AS deps

ARG GMP_VERSION=6.3.0
ARG GMP_SHA256=a3c2b80201b89e68616f4ad30bc66aee4927c3ce50e33929ca819d5c43538898
ARG MPFR_VERSION=4.2.2
ARG MPFR_SHA256=b67ba0383ef7e8a8563734e2e889ef5ec3c3b898a01d00fa0a6869ad81c6ce01
ENV WASM_PREFIX=/opt/wasm

# GMP's configure needs m4; xz-utils unpacks the .tar.xz sources
RUN apt-get update \
 && apt-get install -y --no-install-recommends m4 xz-utils \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /deps

# --host=none + --disable-assembly selects GMP's generic C code; emconfigure
# and emmake point configure and make at emcc. -std=gnu17 pins the C dialect
# that GMP 6.3.0's configure probes are written in (pre-C23 declarations).
RUN curl -fsSLO "https://ftp.gnu.org/gnu/gmp/gmp-${GMP_VERSION}.tar.xz" \
 && echo "${GMP_SHA256}  gmp-${GMP_VERSION}.tar.xz" | sha256sum -c - \
 && tar -xJf "gmp-${GMP_VERSION}.tar.xz" \
 && cd "gmp-${GMP_VERSION}" \
 && emconfigure ./configure --host=none --disable-assembly --disable-shared --enable-static \
      --prefix="${WASM_PREFIX}" CFLAGS="-O3 -std=gnu17" CC_FOR_BUILD=gcc \
 && emmake make -j"$(nproc)" \
 && emmake make install

RUN curl -fsSLO "https://ftp.gnu.org/gnu/mpfr/mpfr-${MPFR_VERSION}.tar.xz" \
 && echo "${MPFR_SHA256}  mpfr-${MPFR_VERSION}.tar.xz" | sha256sum -c - \
 && tar -xJf "mpfr-${MPFR_VERSION}.tar.xz" \
 && cd "mpfr-${MPFR_VERSION}" \
 && emconfigure ./configure --host=none --disable-shared --enable-static \
      --with-gmp="${WASM_PREFIX}" --prefix="${WASM_PREFIX}" CFLAGS="-O3 -std=gnu17" \
 && emmake make -j"$(nproc)" \
 && emmake make install

# Stage 2: compile the bindings against /opt/wasm
FROM deps AS builder

WORKDIR /build

COPY native/ ./native/
# Copied again with --chmod=755 so the script is executable whatever mode the build context gives it
COPY --chmod=755 native/build.sh ./native/build.sh

RUN ./native/build.sh release

# Stage 3: only the compiled artifacts
FROM scratch AS output
COPY --from=builder /build/src/wasm/compiled/mpfr.js /build/src/wasm/compiled/mpfr.wasm /
