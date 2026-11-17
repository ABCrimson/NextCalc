/**
 * WebGPU Compute Shader Accelerator for Zero-Knowledge Proof Operations.
 *
 * One compute kernel, **Batch Schnorr Verification** (`batch_verify`):
 * verifies N Schnorr round transcripts in parallel.  Each invocation checks
 * g^s ≡ t · y^c (mod p) with square-and-multiply modular exponentiation and
 * writes a u32 result (1 = verified, 0 = failed).
 *
 * Note on 32-bit arithmetic in WGSL:
 * WGSL has no u64 and its u32 multiplication wraps modulo 2^32, so a
 * plain `(a * b) % m` overflows once a·b ≥ 2^32.  `mulmod` therefore
 * uses shift-and-add (Russian-peasant) multiplication: every intermediate
 * is a sum of two residues, which stays below 2m < 2^32 for any m < 2^31
 * (the demo prime is p = 32_452_843 < 2^25).  `emulateWgslModPow` and
 * `emulateWgslBatchVerify` mirror the kernel with u32 wrap semantics so
 * the arithmetic is unit-tested against BigInt without a GPU.
 *
 * The adapter, device, shader module and pipeline are acquired once
 * (`getZkpGpu`) and reused by every call; per-call buffers are destroyed.
 * `cpuBatchVerify` runs the same 32-bit algorithm as the kernel, so the
 * GPU-versus-CPU timings compare like with like; `referenceBatchVerify`
 * (BigInt) is the correctness reference for both.
 *
 * WebGPU types come from @webgpu/types (referenced in types/webgpu.d.ts).
 * Falls back gracefully when WebGPU is unavailable.
 */

// ─── Public types ─────────────────────────────────────────────────────────────

export interface SchnorrRound {
  /** g^r mod p — the commitment */
  t: number;
  /** The verifier's challenge */
  c: number;
  /** The prover's response s = r + c*x */
  s: number;
  /** g^x mod p — the public key */
  y: number;
  /** Generator g */
  g: number;
  /** Prime modulus p */
  p: number;
}

export interface BatchVerifyResult {
  /** true = verified, false = failed for each round */
  verified: boolean[];
  /**
   * Wall-clock ms of the verification itself.  On the GPU this is submit to
   * readback map (buffer creation and pipeline compilation are excluded); on
   * the CPU it is the 32-bit kernel mirror over all rounds.
   */
  elapsedMs: number;
  /** GPU kernel ms from a timestamp query; set only when the device supports `timestamp-query`. */
  kernelMs?: number;
  usedGPU: boolean;
}

// ─── WGSL: shared modular arithmetic ─────────────────────────────────────────

/**
 * `mulmod` and `modpow` used by the kernel.  Correct for any modulus
 * 1 ≤ m < 2^31: `r + a` and `a + a` are sums of two residues below m, so no
 * u32 operation wraps.  Mirrored line for line by `emulateWgslMulMod` and
 * `emulateWgslModPow` below; change both together.
 */
const MODPOW_WGSL = /* wgsl */ `
/** Shift-and-add mulmod: (a * b) % m without ever forming the 64-bit product. */
fn mulmod(a_in: u32, b_in: u32, m: u32) -> u32 {
  var a : u32 = a_in % m;
  var b : u32 = b_in;
  var r : u32 = 0u;
  loop {
    if (b == 0u) { break; }
    if ((b & 1u) == 1u) { r = (r + a) % m; }
    a = (a + a) % m;
    b = b >> 1u;
  }
  return r;
}

/** Square-and-multiply modpow. */
fn modpow(base_in: u32, exp_in: u32, m: u32) -> u32 {
  if (m == 1u) { return 0u; }
  var result : u32 = 1u;
  var b      : u32 = base_in % m;
  var e      : u32 = exp_in;
  loop {
    if (e == 0u) { break; }
    if ((e & 1u) == 1u) {
      result = mulmod(result, b, m);
    }
    e = e >> 1u;
    b = mulmod(b, b, m);
  }
  return result;
}
`;

// ─── WGSL: Batch Schnorr Verification ────────────────────────────────────────

/**
 * Round struct: 8 × u32 = 32 bytes.
 *   t(u32), c(u32), s(u32), y(u32), g(u32), p(u32), _p0(u32), _p1(u32)
 */
const BATCH_VERIFY_WGSL = /* wgsl */ `
struct Round {
  t    : u32,
  c    : u32,
  s    : u32,
  y    : u32,
  g    : u32,
  p    : u32,
  _p0  : u32,
  _p1  : u32,
}

@group(0) @binding(0) var<storage, read>       rounds   : array<Round>;
@group(0) @binding(1) var<storage, read_write> verified : array<u32>;

${MODPOW_WGSL}
/**
 * Verify Schnorr round: g^s ≡ t·y^c (mod p)
 */
@compute @workgroup_size(256)
fn batch_verify(@builtin(global_invocation_id) id: vec3u) {
  let idx = id.x;
  if (idx >= arrayLength(&rounds)) { return; }
  let r    = rounds[idx];
  let left  : u32 = modpow(r.g, r.s, r.p);
  let yc    : u32 = modpow(r.y, r.c, r.p);
  let right : u32 = mulmod(r.t, yc, r.p);
  verified[idx] = select(0u, 1u, left == right);
}
`;

// ─── Navigator GPU shim ───────────────────────────────────────────────────────

interface NavigatorWithGPU extends Navigator {
  readonly gpu: GPU;
}

function navigatorHasGPU(nav: Navigator): nav is NavigatorWithGPU {
  return 'gpu' in nav;
}

// ─── Cached device, shader and pipeline ──────────────────────────────────────

interface ZkpGpu {
  device: GPUDevice;
  pipeline: GPUComputePipeline;
  layout: GPUBindGroupLayout;
}

/** Created once by `getZkpGpu`; cleared when the device is lost so the next call reacquires. */
let zkpGpu: Promise<ZkpGpu | null> | undefined;

async function createZkpGpu(): Promise<ZkpGpu | null> {
  if (typeof navigator === 'undefined' || !navigatorHasGPU(navigator)) return null;
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) return null;
  const device = await adapter.requestDevice({
    label: 'NextCalc ZKP device',
    requiredFeatures: adapter.features.has('timestamp-query') ? ['timestamp-query'] : [],
  });
  void device.lost.then(() => {
    zkpGpu = undefined;
  });
  const layout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
      { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
    ],
  });
  const pipeline = await device.createComputePipelineAsync({
    layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
    compute: {
      module: device.createShaderModule({ code: BATCH_VERIFY_WGSL }),
      entryPoint: 'batch_verify',
    },
  });
  return { device, pipeline, layout };
}

/** The shared GPU objects, or null when WebGPU is unavailable or device creation failed. */
function getZkpGpu(): Promise<ZkpGpu | null> {
  zkpGpu ??= createZkpGpu().catch(() => null);
  return zkpGpu;
}

/** True when a WebGPU device, shader and pipeline can be created. */
export async function isWebGPUAvailable(): Promise<boolean> {
  return (await getZkpGpu()) !== null;
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Batch-verify N Schnorr rounds on the GPU.
 * Returns null when WebGPU is unavailable — caller must use CPU path.
 */
export async function gpuBatchVerify(rounds: SchnorrRound[]): Promise<BatchVerifyResult | null> {
  const gpu = await getZkpGpu();
  if (!gpu) return null;
  const { device, pipeline, layout } = gpu;
  const n = rounds.length;
  const timed = device.features.has('timestamp-query');

  // Round buffer: 8 × u32 = 32 bytes per round
  const roundBuf = device.createBuffer({
    label: 'schnorr rounds',
    size: n * 32,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  const roundData = new Uint32Array(n * 8);
  rounds.forEach((rnd, i) => {
    roundData.set([rnd.t, rnd.c, rnd.s, rnd.y, rnd.g, rnd.p, 0, 0], i * 8);
  });
  device.queue.writeBuffer(roundBuf, 0, roundData.buffer);

  const verifiedBuf = device.createBuffer({
    label: 'schnorr verified',
    size: n * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
  });
  const readBuf = device.createBuffer({
    label: 'schnorr readback',
    size: n * 4,
    usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
  });
  const bg = device.createBindGroup({
    layout,
    entries: [
      { binding: 0, resource: { buffer: roundBuf } },
      { binding: 1, resource: { buffer: verifiedBuf } },
    ],
  });

  // Two timestamps (pass begin, pass end) resolved into a 16-byte buffer.
  const querySet = timed ? device.createQuerySet({ type: 'timestamp', count: 2 }) : undefined;
  const resolveBuf = querySet
    ? device.createBuffer({
        label: 'schnorr timestamps',
        size: 16,
        usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
      })
    : undefined;
  const timeReadBuf = querySet
    ? device.createBuffer({
        label: 'schnorr timestamp readback',
        size: 16,
        usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
      })
    : undefined;

  const enc = device.createCommandEncoder();
  const pass = enc.beginComputePass(
    querySet
      ? {
          timestampWrites: {
            querySet,
            beginningOfPassWriteIndex: 0,
            endOfPassWriteIndex: 1,
          },
        }
      : undefined,
  );
  pass.setPipeline(pipeline);
  pass.setBindGroup(0, bg);
  pass.dispatchWorkgroups(Math.ceil(n / 256));
  pass.end();
  enc.copyBufferToBuffer(verifiedBuf, 0, readBuf, 0, n * 4);
  if (querySet && resolveBuf && timeReadBuf) {
    enc.resolveQuerySet(querySet, 0, 2, resolveBuf, 0);
    enc.copyBufferToBuffer(resolveBuf, 0, timeReadBuf, 0, 16);
  }
  const commands = enc.finish();

  const t0 = performance.now();
  device.queue.submit([commands]);
  await readBuf.mapAsync(GPUMapMode.READ);
  const elapsedMs = performance.now() - t0;

  const raw = new Uint32Array(readBuf.getMappedRange().slice(0));
  readBuf.unmap();

  let kernelMs: number | undefined;
  if (timeReadBuf) {
    await timeReadBuf.mapAsync(GPUMapMode.READ);
    const [begin, end] = new BigUint64Array(timeReadBuf.getMappedRange().slice(0));
    timeReadBuf.unmap();
    if (begin !== undefined && end !== undefined && end >= begin) {
      kernelMs = Number(end - begin) / 1e6;
    }
  }

  roundBuf.destroy();
  verifiedBuf.destroy();
  readBuf.destroy();
  querySet?.destroy();
  resolveBuf?.destroy();
  timeReadBuf?.destroy();

  const result: BatchVerifyResult = {
    verified: Array.from(raw, (v) => v === 1),
    elapsedMs,
    usedGPU: true,
  };
  if (kernelMs !== undefined) result.kernelMs = kernelMs;
  return result;
}

// ─── u32 emulation of the WGSL kernels ───────────────────────────────────────

/** WGSL u32 addition: wraps modulo 2^32. */
const u32Add = (a: number, b: number): number => (a + b) >>> 0;

/** Line-for-line u32 mirror of the WGSL `mulmod` in `MODPOW_WGSL`. */
export function emulateWgslMulMod(aIn: number, bIn: number, m: number): number {
  let a = (aIn >>> 0) % m;
  let b = bIn >>> 0;
  let r = 0;
  while (b !== 0) {
    if ((b & 1) === 1) r = u32Add(r, a) % m;
    a = u32Add(a, a) % m;
    b >>>= 1;
  }
  return r;
}

/** Line-for-line u32 mirror of the WGSL `modpow` in `MODPOW_WGSL`. */
export function emulateWgslModPow(baseIn: number, expIn: number, m: number): number {
  if (m === 1) return 0;
  let result = 1;
  let b = (baseIn >>> 0) % m;
  let e = expIn >>> 0;
  while (e !== 0) {
    if ((e & 1) === 1) result = emulateWgslMulMod(result, b, m);
    e >>>= 1;
    b = emulateWgslMulMod(b, b, m);
  }
  return result;
}

/** u32 mirror of the `batch_verify` kernel: what the GPU returns for `rounds`. */
export function emulateWgslBatchVerify(rounds: SchnorrRound[]): boolean[] {
  return rounds.map((r) => {
    const left = emulateWgslModPow(r.g, r.s, r.p);
    const yc = emulateWgslModPow(r.y, r.c, r.p);
    return left === emulateWgslMulMod(r.t, yc, r.p);
  });
}

/**
 * CPU path for batch Schnorr verification.  It times `emulateWgslBatchVerify`,
 * the 32-bit algorithm the kernel runs, so GPU and CPU timings compare the
 * same work.
 */
export function cpuBatchVerify(rounds: SchnorrRound[]): BatchVerifyResult {
  const t0 = performance.now();
  const verified = emulateWgslBatchVerify(rounds);
  return { verified, elapsedMs: performance.now() - t0, usedGPU: false };
}

/**
 * Correctness reference for batch Schnorr verification: exact BigInt
 * arithmetic, independent of the 32-bit kernel and its emulation.
 */
export function referenceBatchVerify(rounds: SchnorrRound[]): boolean[] {
  const modPow = (base: number, exp: number, mod: number): bigint => {
    const m = BigInt(mod);
    if (m === 1n) return 0n;
    let result = 1n;
    let b = BigInt(base) % m;
    let e = BigInt(exp);
    while (e > 0n) {
      if (e % 2n === 1n) result = (result * b) % m;
      e >>= 1n;
      b = (b * b) % m;
    }
    return result;
  };
  return rounds.map((r) => {
    const left = modPow(r.g, r.s, r.p);
    const right = (BigInt(r.t) * modPow(r.y, r.c, r.p)) % BigInt(r.p);
    return left === right;
  });
}
