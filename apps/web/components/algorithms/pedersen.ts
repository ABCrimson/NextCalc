/**
 * Pedersen commitment arithmetic for the ZKP demo: C = g^m · h^r mod p.
 */

/** Public parameters: prime modulus p and two bases g, h in Z_p^*; hiding needs log_g h unknown. */
export interface PedersenParams {
  readonly p: bigint;
  readonly g: bigint;
  readonly h: bigint;
}

/** base^exp mod m by square-and-multiply; the exponent must be non-negative. */
export function modPow(base: bigint, exp: bigint, mod: bigint): bigint {
  if (exp < 0n) throw new RangeError('modPow: negative exponent');
  let result = 1n;
  let b = ((base % mod) + mod) % mod;
  for (let e = exp; e > 0n; e >>= 1n) {
    if (e & 1n) result = (result * b) % mod;
    b = (b * b) % mod;
  }
  return result;
}

/** The message typed into the demo as a bigint, or `undefined` unless it is a non-negative integer. */
export function parseMessage(text: string): bigint | undefined {
  return /^\d+$/.test(text) ? BigInt(text) : undefined;
}

/**
 * g^m · h^r mod p with m and r reduced modulo p - 1: by Fermat's little theorem
 * g^(p-1) = h^(p-1) = 1 mod p, so the reduction leaves the commitment unchanged.
 */
export function pedersenCommitment(m: bigint, r: bigint, { p, g, h }: PedersenParams): bigint {
  const order = p - 1n;
  const reduce = (x: bigint) => ((x % order) + order) % order;
  return (modPow(g, reduce(m), p) * modPow(h, reduce(r), p)) % p;
}
