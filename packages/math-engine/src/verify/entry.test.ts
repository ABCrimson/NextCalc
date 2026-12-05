import * as fc from 'fast-check';
import { all, create, isBigNumber, isConstantNode, type MathNode, parse } from 'mathjs';
import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_TOLERANCE,
  inexactLiteralsReceipt,
  isPlainVariable,
  isValidTolerance,
  isValidWindow,
  literalsAreExact,
  MAX_TOLERANCE,
  startVerifierBudget,
  toleranceOf,
  toleranceParam,
} from './entry';
import { DEFAULT_BUDGET_MS } from './types';

/** A clock that returns the given readings in order, then repeats the last one. */
function readings(...values: number[]): () => number {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)] ?? Number.NaN;
}

describe('isPlainVariable (ruling 37)', () => {
  it('accepts a name that parses back to that symbol', () => {
    expect(isPlainVariable('x')).toBe(true);
    expect(isPlainVariable('t')).toBe(true);
  });

  it('rejects an expression, padding, a number and the empty string', () => {
    expect(isPlainVariable('x+1')).toBe(false);
    expect(isPlainVariable('2x')).toBe(false);
    expect(isPlainVariable(' x')).toBe(false);
    expect(isPlainVariable('2')).toBe(false);
    expect(isPlainVariable('')).toBe(false);
  });
});

describe('tolerance gate (controller ruling 37)', () => {
  it('MAX_TOLERANCE is 1e-6 and DEFAULT_TOLERANCE is 1e-9', () => {
    expect(MAX_TOLERANCE).toBe(1e-6);
    expect(DEFAULT_TOLERANCE).toBe(1e-9);
  });

  it('accepts a finite positive tolerance up to 1e-6', () => {
    expect(isValidTolerance(1e-6)).toBe(true);
    expect(isValidTolerance(1e-9)).toBe(true);
    expect(isValidTolerance(Number.MIN_VALUE)).toBe(true);
  });

  it('rejects 0, a negative, a looser, NaN and an infinite tolerance', () => {
    expect(isValidTolerance(0)).toBe(false);
    expect(isValidTolerance(-1e-9)).toBe(false);
    expect(isValidTolerance(1.0000000000000002e-6)).toBe(false);
    expect(isValidTolerance(Number.NaN)).toBe(false);
    expect(isValidTolerance(Number.POSITIVE_INFINITY)).toBe(false);
  });

  it('toleranceOf reads options.tolerance, else the default', () => {
    expect(toleranceOf({})).toBe(1e-9);
    expect(toleranceOf({ tolerance: 1e-7 })).toBe(1e-7);
  });

  it('toleranceParam shows a given tolerance only (P5)', () => {
    expect(toleranceParam({})).toEqual({});
    expect(toleranceParam({ tolerance: 1e-7 })).toEqual({ tolerance: '1e-7' });
  });
});

describe('isValidWindow (controller ruling 37)', () => {
  it('accepts finite ends with lo < hi', () => {
    expect(isValidWindow([-10, 10])).toBe(true);
    expect(isValidWindow([0, Number.MIN_VALUE])).toBe(true);
  });

  it('rejects an empty, reversed, non-finite or overflowing window', () => {
    expect(isValidWindow([1, 1])).toBe(false);
    expect(isValidWindow([2, 1])).toBe(false);
    expect(isValidWindow([Number.NaN, 1])).toBe(false);
    expect(isValidWindow([Number.NEGATIVE_INFINITY, 0])).toBe(false);
    expect(isValidWindow([-1.7e308, 1.7e308])).toBe(false);
  });
});

describe('startVerifierBudget (3.7)', () => {
  it('reads a NaN budgetMs as DEFAULT_BUDGET_MS', () => {
    expect(DEFAULT_BUDGET_MS).toBe(40);
    const under = startVerifierBudget({ budgetMs: Number.NaN, now: readings(0, 39) });
    expect(under.exhausted()).toBe(false);
    const at = startVerifierBudget({ budgetMs: Number.NaN, now: readings(0, 40) });
    expect(at.exhausted()).toBe(true);
  });

  it('uses a given budgetMs and the injected clock', () => {
    const clock = startVerifierBudget({ budgetMs: 5, now: readings(100, 104, 105) });
    expect(clock.exhausted()).toBe(false);
    expect(clock.exhausted()).toBe(true);
    expect(clock.elapsed()).toBe(5);
  });

  it('defaults the clock to performance.now', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValueOnce(1000).mockReturnValueOnce(1030);
    const clock = startVerifierBudget({});
    expect(clock.exhausted()).toBe(false);
    expect(now).toHaveBeenCalledTimes(2);
  });
});

describe('literalsAreExact (rulings 110 a, 112, 113 and 115)', () => {
  it('reads a literal as exact when it spells its float shortest decimal, an input when every literal does', () => {
    for (const [text, exact] of [
      // Ruling 112's ten literals: five the float cannot hold, five it can.
      ['10000000000000001', false],
      ['9007199254740993', false],
      ['2.0000000000000001', false],
      ['0.30000000000000001', false],
      ['1e999', false],
      ['0.1', true],
      ['3.141592653589793', true],
      ['0.9000000000000001', true],
      ['9007199254740992', true],
      ['1e23', true],
      // Whole inputs: the pinned inputs of the verifiers, the S1 ruling 42 equation, fixture row 16's claim.
      ['10000000000000001 - 10000000000000000', false],
      ['sin(30.000000000000001)', false],
      ['pi = 3.141592653589793', true],
      ['0.9000000000000001*x^2', true],
      ['(10^16 + 1) - 10^16', true],
      ['log10(100) + 0.000', true],
      ['sin(x)', true],
      // Ruling 131: the 100-digit literal the WL-4 web case used to solve (stored as 1.2345678901234567e99).
      [
        'x - 1234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890 = 0',
        false,
      ],
      // Ruling 113: a radix literal is never exact, in each form the parser reads; 0x20000000000001 is
      // stored as 2^53. A name or a product that only contains the prefix letters stays exact.
      ['0x20000000000001 - 0x20000000000000', false],
      ['0b101', false],
      ['2*0o17', false],
      ['0x1.8', false],
      ['0xFFi8', false],
      ['0X1F', false],
      ['x0b1', true],
      ['10x', true],
      // A name is skipped whole: its digits never take the next literal as an exponent.
      ['x0e+10000000000000001 = 10000000000000000', false],
      ['t0E+10000000000000001 - t0E = 10000000000000000', false],
      ['x0e + 1 = 0.5', true],
      // A string reaches the kernels through Number, escapes decoded: never exact.
      ['"\\u0030x20000000000001" - "\\u0030x20000000000000"', false],
      ["x*('9') = 0", false],
      ['"2"', false],
    ] as const) {
      expect([text, literalsAreExact(text)]).toEqual([text, exact]);
    }
  });

  it('agrees with exact rational arithmetic on the digits (property, six seeds)', async () => {
    // The oracle: a decimal read as digits * 10^power in BigInt; the token is exact when its float is
    // finite and the token and the float's shortest decimal are the same rational number.
    const read = (decimal: string): readonly [bigint, number] => {
      const [mantissa = '', power = '0'] = decimal.split(/[eE]/);
      const [whole = '', fraction = ''] = mantissa.split('.');
      return [BigInt(`${whole}${fraction}`), Number(power) - fraction.length];
    };
    const oracle = (token: string): boolean => {
      const value = Number(token);
      if (!Number.isFinite(value)) return false;
      const [m, p] = read(token);
      const [n, q] = read(String(value));
      const low = Math.min(p, q);
      return m * 10n ** BigInt(p - low) === n * 10n ** BigInt(q - low);
    };
    const digits = fc.string({
      unit: fc.constantFrom(...'0123456789'),
      minLength: 1,
      maxLength: 20,
    });
    const token = fc.oneof(
      // Any decimal: up to 20 integer digits, an optional fraction, an optional power of ten.
      fc
        .tuple(digits, fc.option(digits), fc.option(fc.integer({ min: -400, max: 400 })))
        .map(([w, f, e]) => `${w}${f === null ? '' : `.${f}`}${e === null ? '' : `e${e}`}`),
      // A float's shortest decimal as String prints it, with zeros or one more digit after its digits.
      fc
        .tuple(
          fc.double({ min: 0, noNaN: true, noDefaultInfinity: true }),
          fc.constantFrom('', '0', '00', '1', '5', '9'),
        )
        .map(([d, tail]) => {
          const [m = '', e] = String(d).split('e');
          const point = tail === '' || m.includes('.') ? '' : '.';
          return `${m}${point}${tail}${e === undefined ? '' : `e${e}`}`;
        }),
    );
    const seen = { exact: 0, inexact: 0 };
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      await fc.assert(
        fc.property(token, (t) => {
          const expected = oracle(t);
          seen[expected ? 'exact' : 'inexact'] += 1;
          expect([t, literalsAreExact(t)]).toEqual([t, expected]);
        }),
        { seed, numRuns: 1000 },
      );
    }
    expect(seen.exact).toBeGreaterThan(500);
    expect(seen.inexact).toBeGreaterThan(500);
  });

  it('never calls a text exact whose constants the parser stores as other numbers (ruling 115 P1, six seeds)', async () => {
    // The oracle is the installed parser itself: the same text read with floats (the engine's parse)
    // and with 80-digit BigNumbers (every typed digit kept), compared constant by constant. A float
    // holds the typed number when its shortest decimal is that number (ruling 112). A string constant
    // reaches the kernels through Number (interp.ts, constantValue), so it holds its number when Number reads the
    // string's own digits (a property name such as the `x` of `a.x` reads NaN and is no number). A
    // text the BigNumber reading rejects has no typed number.
    // mathjs types `all` as possibly undefined (interp.test.ts, its `all` guard): the guard narrows it, no `!`.
    if (all === undefined) throw new Error('mathjs exports no `all` factory map');
    const typedDigits = create(all, { number: 'BigNumber', precision: 80 });
    const constants = (node: MathNode): unknown[] => {
      const values: unknown[] = [];
      node.traverse((n) => {
        if (isConstantNode(n)) values.push(n.value);
      });
      return values;
    };
    const holds = (float: unknown, typed: unknown): boolean => {
      if (typeof float === 'string') {
        const read = float.trim() === '' ? Number.NaN : Number(float);
        if (Number.isNaN(read)) return true;
        try {
          return typedDigits.bignumber(String(read)).eq(typedDigits.bignumber(float.trim()));
        } catch {
          return false;
        }
      }
      if (typeof float === 'number' && isBigNumber(typed)) {
        const read = typedDigits.bignumber(String(float));
        return read.eq(typed) || (read.isNaN() && typed.isNaN());
      }
      return Object.is(float, typed);
    };
    const run = (unit: string, min: number, max: number) =>
      fc.string({ unit: fc.constantFrom(...unit), minLength: min, maxLength: max });
    // A decimal of 1 to 25 digits, a point anywhere in it or none, an optional exponent.
    const decimal = fc
      .tuple(
        run('0123456789', 1, 25),
        fc.option(fc.nat()),
        fc.option(fc.tuple(fc.constantFrom('e', 'E', 'e+', 'e-', 'E-'), run('0123456789', 1, 3))),
      )
      .map(([d, point, power]) => {
        const at = point === null ? d.length : point % (d.length + 1);
        const mantissa = point === null ? d : `${d.slice(0, at)}.${d.slice(at)}`;
        return `${mantissa}${power === null ? '' : power.join('')}`;
      });
    // A name: a letter, `_`, `$`, Latin-1, Greek, a letter-like symbol or a surrogate-pair letter (the
    // ends of each isAlpha range included), then letters and digits, ending in a digit, `0e`, `0E`, a
    // radix prefix, a letter, or an `e` the next piece may follow with a sign.
    const nameHead = fc.constantFrom(...'x t e E _ $ é À ʯ π α Ͽ ℏ ℮ 𝑥 𝔸'.split(' '));
    const nameTail = fc.constantFrom(...'0 1 9 0e 0E 1e 0x 0b 0o x _ $ é π 𝑥 e+ e-'.split(' '));
    const name = fc
      .tuple(nameHead, fc.array(nameTail, { maxLength: 3 }))
      .map(([head, tail]) => `${head}${tail.join('')}`);
    const word = fc.constantFrom(...'pi Infinity NaN log10 sin mod to in end true null'.split(' '));
    const radix = fc
      .tuple(
        fc.constantFrom('0x', '0b', '0o', '0X', '0B', '0O'),
        run('0123456789abcdefABCDEF', 1, 16),
        fc.constantFrom('', '.1', 'i8', 'i32'),
      )
      .map((parts) => parts.join(''));
    // A string of digits, `x`, `.`, escapes and the 17-digit 9007199254740993 (stored as 2^53).
    const part = fc.constantFrom(
      ...'1 0 x . 9007199254740993'.split(' '),
      '\\u0031',
      '\\u0030',
      '\\\\',
    );
    const quoted = fc
      .tuple(fc.constantFrom('"', "'"), fc.array(part, { maxLength: 6 }))
      .map(([quote, inside]) => `${quote}${inside.join('')}${quote}`);
    const operator = fc.constantFrom(
      ...[' + ', '-', '*', '/', '^', '(', ')', '!', '%', '.', './', '.*', '.^', ','],
      ...[':', '?', '==', '<', '[', ']', '{', '}', ';', "'", ' mod '],
      ...[' ', '', '\t', '\u00A0', '\r', '\n', ' # '],
    );
    // A name glued to a sign and a decimal: a scan that ends the name early reads the sign and the
    // decimal as the exponent of a 0 (`é0e+10000000000000001`), so the decimal goes unread.
    const glued = fc
      .tuple(name, fc.constantFrom('+', '-'), decimal)
      .map(([head, sign, tail]) => `${head}${sign}${tail}`);
    // Any code point of an isAlpha range, then `0e` or `0E`, a sign and a decimal the float cannot
    // hold: a scan that forgets any part of a range reads the decimal as the exponent of a 0.
    const hidden = fc
      .tuple(
        fc
          .oneof(
            fc.integer({ min: 0xc0, max: 0x2af }),
            fc.integer({ min: 0x370, max: 0x3ff }),
            fc.integer({ min: 0x2100, max: 0x214f }),
            fc.integer({ min: 0x1d400, max: 0x1d7ff }),
          )
          .map((c) => String.fromCodePoint(c)),
        fc.constantFrom('0e', '0E'),
        fc.constantFrom('+', '-'),
        fc.constantFrom('10000000000000001', '9007199254740993', '2e400'),
      )
      .map((parts) => parts.join(''));
    const text = fc
      .array(
        fc.oneof(
          { weight: 5, arbitrary: decimal },
          { weight: 3, arbitrary: name },
          { weight: 1, arbitrary: word },
          { weight: 1, arbitrary: radix },
          { weight: 1, arbitrary: quoted },
          { weight: 5, arbitrary: operator },
          { weight: 2, arbitrary: glued },
          { weight: 2, arbitrary: hidden },
        ),
        { minLength: 1, maxLength: 8 },
      )
      .map((pieces) => pieces.join(''));
    let compared = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      await fc.assert(
        fc.property(text, (t) => {
          if (!literalsAreExact(t)) return;
          let floats: unknown[];
          try {
            floats = constants(parse(t));
          } catch {
            return; // nothing parsed, nothing stored
          }
          let typed: unknown[] = [];
          try {
            typed = constants(typedDigits.parse(t));
          } catch {
            // the BigNumber reading rejects the text: no typed number to hold
          }
          compared += floats.length;
          const same = floats.length === typed.length && floats.every((f, i) => holds(f, typed[i]));
          expect([t, same]).toEqual([t, true]);
        }),
        { seed, numRuns: 10000 },
      );
    }
    expect(compared).toBeGreaterThan(5000);
  });
});

describe('inexactLiteralsReceipt (ruling 111)', () => {
  it('skips every spec unsupported, in order, so the receipt is unverified and read as the raw text', () => {
    const exact = {
      id: 'value.exactRational',
      obligations: ['value.equals'],
      strength: 'exact',
    } as const;
    const dual = {
      id: 'value.dualEvaluation',
      obligations: ['value.equals'],
      strength: 'numeric',
    } as const;
    const skip = { params: {}, status: 'skipped', reason: 'unsupported' } as const;
    const expression = '10000000000000001 - 10000000000000000';
    const envelope = { v: 1, operation: 'evaluate', input: { expression }, claim: '0' } as const;
    expect(
      inexactLiteralsReceipt(envelope, expression, [exact, dual], ['value.equals'], 'seed', 3),
    ).toStrictEqual({
      ...envelope,
      readAs: expression,
      verdict: 'unverified',
      obligations: [{ id: 'value.equals', verdict: 'unverified' }],
      checks: [
        {
          checkId: 'value.exactRational',
          obligations: ['value.equals'],
          strength: 'exact',
          ...skip,
        },
        {
          checkId: 'value.dualEvaluation',
          obligations: ['value.equals'],
          strength: 'numeric',
          ...skip,
        },
      ],
      assumptions: [{ id: 'domain.real', params: {} }],
      seed: 'seed',
      elapsedMs: 3,
    });
  });
});
