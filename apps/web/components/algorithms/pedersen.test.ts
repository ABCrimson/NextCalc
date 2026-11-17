import { describe, expect, it } from 'vitest';
import { modPow, parseMessage, pedersenCommitment } from './pedersen';

const params = { p: 32452843n, g: 5n, h: 7n };

describe('parseMessage', () => {
  it('accepts non-negative decimal integers of any size', () => {
    expect(parseMessage('0')).toBe(0n);
    expect(parseMessage('42')).toBe(42n);
    expect(parseMessage('123456789012345678901234567890')).toBe(123456789012345678901234567890n);
  });

  it('rejects decimals, signs, exponents and empty text', () => {
    for (const text of ['', '1.5', '-5', '+5', '1e3', ' 4', 'abc']) {
      expect(parseMessage(text)).toBeUndefined();
    }
  });
});

describe('modPow', () => {
  it('matches repeated multiplication', () => {
    let expected = 1n;
    for (let e = 0n; e < 40n; e++) {
      expect(modPow(5n, e, 97n)).toBe(expected);
      expected = (expected * 5n) % 97n;
    }
  });

  it('rejects a negative exponent instead of returning 1', () => {
    expect(() => modPow(5n, -1n, 97n)).toThrow(RangeError);
  });
});

describe('pedersenCommitment', () => {
  it('is g^m · h^r mod p', () => {
    const c = pedersenCommitment(42n, 1234n, params);
    expect(c).toBe((modPow(5n, 42n, params.p) * modPow(7n, 1234n, params.p)) % params.p);
  });

  it('commits to m = 0 as h^r', () => {
    expect(pedersenCommitment(0n, 99n, params)).toBe(modPow(7n, 99n, params.p));
  });

  it('reduces m modulo p - 1 (Fermat: g^(p-1) = 1 mod p)', () => {
    const m = 17n;
    expect(pedersenCommitment(m + (params.p - 1n) * 3n, 5n, params)).toBe(
      pedersenCommitment(m, 5n, params),
    );
  });

  it('is additively homomorphic: C(m1, r1) · C(m2, r2) = C(m1 + m2, r1 + r2)', () => {
    const product =
      (pedersenCommitment(10n, 111n, params) * pedersenCommitment(15n, 222n, params)) % params.p;
    expect(product).toBe(pedersenCommitment(25n, 333n, params));
  });
});
