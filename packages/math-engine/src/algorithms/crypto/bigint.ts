/**
 * Shared bigint randomness for the crypto algorithms, drawn from the platform
 * CSPRNG (`crypto.getRandomValues`, available in browsers, workers and Node).
 *
 * @module algorithms/crypto/bigint
 */

/**
 * Uniform random bigint with at most `bits` bits, i.e. in [0, 2^bits).
 * Returns 0n when `bits` ≤ 0.
 */
export function randomBits(bits: number): bigint {
  if (bits <= 0) return 0n;
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(Math.ceil(bits / 8)));
  let result = 0n;
  for (const byte of bytes) {
    result = (result << 8n) | BigInt(byte);
  }
  return result & ((1n << BigInt(bits)) - 1n);
}

/**
 * Uniform random bigint in [0, max) by rejection sampling over
 * {@link randomBits} (no modulo bias). Each draw succeeds with probability
 * above 1/2.
 *
 * @throws RangeError when max ≤ 0n
 */
export function randomBigIntBelow(max: bigint): bigint {
  if (max <= 0n) {
    throw new RangeError(`randomBigIntBelow: max must be positive, got ${max}`);
  }
  const bits = max.toString(2).length;
  let result: bigint;
  do {
    result = randomBits(bits);
  } while (result >= max);
  return result;
}
