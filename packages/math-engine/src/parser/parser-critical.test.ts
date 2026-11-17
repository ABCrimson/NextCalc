/**
 * Critical parser tests for missing functionality
 */

import { describe, expect, it, vi } from 'vitest';
import { differentiate } from '../symbolic/differentiate';
import { type FunctionNode, NodeType, type OperatorNode } from './ast';
import { evaluate } from './evaluator';
import { extractVariables, isValidExpression, ParseError, parse } from './parser';

// Wraps the real parser so a test can count how often the evaluator parses.
vi.mock('./parser', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./parser')>();
  return { ...actual, parse: vi.fn(actual.parse) };
});

describe('Parser - Critical Missing Features', () => {
  describe('exp() function', () => {
    it('should parse exp(x)', () => {
      const ast = parse('exp(x)');
      expect(ast.type).toBe(NodeType.FunctionNode);
      expect((ast as FunctionNode).fn).toBe('exp');
    });

    it('should parse exp(-x^2)', () => {
      const ast = parse('exp(-x^2)');
      expect(ast.type).toBe(NodeType.FunctionNode);
      expect((ast as FunctionNode).fn).toBe('exp');
    });

    it('should parse sin(x)*cos(x)*exp(-x/10)', () => {
      const ast = parse('sin(x)*cos(x)*exp(-x/10)');
      expect(ast.type).toBe(NodeType.OperatorNode);
      // The root should be a multiplication operator
      expect((ast as OperatorNode).op).toBe('*');
    });
  });

  describe('unary minus operator', () => {
    it('should parse -x', () => {
      const ast = parse('-x');
      // Math.js represents -x as unary minus
      expect(ast).toBeDefined();
    });

    it('should parse -5', () => {
      const ast = parse('-5');
      expect(ast).toBeDefined();
    });

    it('should parse 1 + -x', () => {
      const ast = parse('1 + -x');
      expect(ast).toBeDefined();
    });
  });

  describe('other mathematical functions', () => {
    it('should parse log(x)', () => {
      const ast = parse('log(x)');
      expect(ast.type).toBe(NodeType.FunctionNode);
      expect((ast as FunctionNode).fn).toBe('log');
    });

    it('should parse ln(x)', () => {
      const ast = parse('ln(x)');
      expect(ast.type).toBe(NodeType.FunctionNode);
      expect((ast as FunctionNode).fn).toBe('ln');
    });

    it('should parse abs(x)', () => {
      const ast = parse('abs(x)');
      expect(ast.type).toBe(NodeType.FunctionNode);
      expect((ast as FunctionNode).fn).toBe('abs');
    });

    it('should parse sqrt(x)', () => {
      const ast = parse('sqrt(x)');
      expect(ast.type).toBe(NodeType.FunctionNode);
      expect((ast as FunctionNode).fn).toBe('sqrt');
    });
  });

  describe('complex expressions', () => {
    it('should parse 1/x^2', () => {
      const ast = parse('1/x^2');
      expect(ast.type).toBe(NodeType.OperatorNode);
      expect((ast as OperatorNode).op).toBe('/');
    });

    it('should parse -x^2', () => {
      const ast = parse('-x^2');
      expect(ast).toBeDefined();
    });

    it('should parse exp(-x^2 + 1)', () => {
      const ast = parse('exp(-x^2 + 1)');
      expect(ast.type).toBe(NodeType.FunctionNode);
      expect((ast as FunctionNode).fn).toBe('exp');
    });
  });
});

describe('Parser - operator table', () => {
  it('maps postfix factorial 5! to factorial(5)', () => {
    const ast = parse('5!');
    expect(ast.type).toBe(NodeType.FunctionNode);
    expect((ast as FunctionNode).fn).toBe('factorial');
    expect(evaluate('5!')).toEqual({ success: true, value: 120 });
    expect(evaluate('(2+1)!')).toEqual({ success: true, value: 6 });
  });

  it('maps x mod 3 to the % operator', () => {
    const ast = parse('x mod 3');
    expect(ast.type).toBe(NodeType.OperatorNode);
    expect((ast as OperatorNode).op).toBe('%');
    expect(evaluate('x mod 3', { variables: { x: 10 } })).toEqual({ success: true, value: 1 });
  });

  it('evaluates % as floored modulo like mathjs, with a zero guard', () => {
    expect(evaluate('-7 % 3')).toEqual({ success: true, value: 2 });
    expect(evaluate('7 % -3')).toEqual({ success: true, value: -2 });
    expect(evaluate('7 % 3')).toEqual({ success: true, value: 1 });
    expect(evaluate('-7 mod 3')).toEqual({ success: true, value: 2 });
    expect(evaluate('5.5 % 2')).toEqual({ success: true, value: 1.5 });
    expect(evaluate('-6 % 3')).toEqual({ success: true, value: 0 });
    expect(evaluate('7 % 0').success).toBe(false);
  });

  it('maps element-wise .* ./ .^ to scalar * / ^', () => {
    expect((parse('a .* b') as OperatorNode).op).toBe('*');
    expect((parse('a ./ b') as OperatorNode).op).toBe('/');
    expect((parse('a .^ b') as OperatorNode).op).toBe('^');
    expect(evaluate('2 .^ 3')).toEqual({ success: true, value: 8 });
  });

  it.each(['a and b', 'a or b', 'a xor b', 'not a', 'a & b', 'a | b', 'a << 2', '~a'])(
    'rejects unsupported operator in %s at parse time',
    (expr) => {
      expect(() => parse(expr)).toThrow(ParseError);
      expect(isValidExpression(expr)).toBe(false);
    },
  );
});

describe('Parser - function arity', () => {
  it.each(['sin()', 'sin(1, 2)', 'sqrt(4, 9)', 'log(1, 2, 3)', 'nCr(5)'])(
    'rejects %s with a ParseError',
    (expr) => {
      expect(() => parse(expr)).toThrow(ParseError);
    },
  );

  it('evaluates log(x, b) as the base-b logarithm', () => {
    const result = evaluate('log(8, 2)');
    expect(result.success).toBe(true);
    // log_2 8 = 3 exactly; log_10 1000 = 3
    expect(Number(result.success && result.value)).toBeCloseTo(3, 12);
    expect(Number((evaluate('log(1000, 10)') as { value: number }).value)).toBeCloseTo(3, 12);
  });

  it('differentiates log(x, b) consistently with its value', () => {
    // d/dx log_2 x = 1 / (x ln 2); at x = 4 that is 1 / (4 ln 2)
    const result = evaluate(differentiate(parse('log(x, 2)'), 'x'), { variables: { x: 4 } });
    if (!result.success) throw result.error;
    expect(Number(result.value)).toBeCloseTo(1 / (4 * Math.LN2), 12);
  });

  it('keeps one-argument log as the natural logarithm', () => {
    expect(Number((evaluate('log(e)') as { value: number }).value)).toBeCloseTo(1, 12);
  });
});

describe('Evaluator - combinatorics', () => {
  // Reference values: C(5,2)=10, C(52,5)=2 598 960 (poker hands), C(10,0)=1,
  // C(50,25)=126 410 606 437 752 (OEIS A000984 central binomial, n=25),
  // P(5,2)=20, P(10,3)=720.
  it.each([
    ['nCr(5, 2)', 10],
    ['nCr(52, 5)', 2_598_960],
    ['nCr(10, 0)', 1],
    ['nCr(50, 25)', 126_410_606_437_752],
    ['nPr(5, 2)', 20],
    ['nPr(10, 3)', 720],
  ])('%s = %d', (expr, expected) => {
    expect(evaluate(expr)).toEqual({ success: true, value: expected });
  });

  // Independent reference: exact BigInt factorials, n! / (r! (n - r)!) and n! / (n - r)!,
  // converted with Number(), which rounds the exact integer to the nearest double.
  const FACT: readonly bigint[] = Array.from({ length: 171 }).reduce<bigint[]>((acc, _, i) => {
    acc.push(i === 0 ? 1n : (acc[i - 1] ?? 1n) * BigInt(i));
    return acc;
  }, []);
  const fact = (k: number): bigint => FACT[k] ?? 0n;

  it('matches the correctly rounded exact nCr for every n <= 170 and 0 <= r <= n', () => {
    for (let n = 0; n <= 170; n++) {
      for (let r = 0; r <= n; r++) {
        const exact = fact(n) / (fact(r) * fact(n - r));
        expect(evaluate(`nCr(${n},${r})`)).toEqual({ success: true, value: Number(exact) });
      }
    }
  });

  it('matches the correctly rounded exact nPr for every n <= 170 and 0 <= r <= n', () => {
    for (let n = 0; n <= 170; n++) {
      for (let r = 0; r <= n; r++) {
        const exact = fact(n) / fact(n - r);
        expect(evaluate(`nPr(${n},${r})`)).toEqual({ success: true, value: Number(exact) });
      }
    }
  });

  it('gives C(55, 27) exactly where the factorial ratio was off by one', () => {
    // C(55, 27) = 3 824 345 300 380 220 (below 2^53, so exactly representable)
    expect(evaluate('nCr(55, 27)')).toEqual({ success: true, value: 3_824_345_300_380_220 });
  });

  it('is not limited by the 170! factorial overflow', () => {
    // C(1000, 2) = 1000 * 999 / 2; P(200, 3) = 200 * 199 * 198
    expect(evaluate('nCr(1000, 2)')).toEqual({ success: true, value: 499_500 });
    expect(evaluate('nPr(200, 3)')).toEqual({ success: true, value: 7_880_400 });
    // C(2000, 1000) is about 2.0e600, beyond the largest double
    expect(evaluate('nCr(2000, 1000)').success).toBe(false);
  });

  it('parses nCr and nPr as two-argument function calls', () => {
    const ast = parse('nCr(n, 2)');
    expect(ast.type).toBe(NodeType.FunctionNode);
    expect((ast as FunctionNode).fn).toBe('nCr');
    expect((ast as FunctionNode).args).toHaveLength(2);
    expect((parse('nPr(5, r)') as FunctionNode).fn).toBe('nPr');
    expect(() => parse('nPr(1, 2, 3)')).toThrow(ParseError);
  });

  it('rejects r > n, negatives and non-integers', () => {
    expect(evaluate('nCr(3, 5)').success).toBe(false);
    expect(evaluate('nCr(5.5, 2)').success).toBe(false);
    expect(evaluate('nCr(5, 2.5)').success).toBe(false);
    expect(evaluate('nCr(-1, 0)').success).toBe(false);
    expect(evaluate('nCr(5, -1)').success).toBe(false);
    expect(evaluate('nPr(3, 5)').success).toBe(false);
    expect(evaluate('nPr(5.5, 2)').success).toBe(false);
    expect(evaluate('nPr(-2, -1)').success).toBe(false);
  });

  it('differentiates constant nCr/nPr to 0 and refuses a variable argument', () => {
    // d/dx [C(5,2) x] = C(5,2) = 10 at any x (the unsimplified product rule still names x)
    expect(evaluate(differentiate(parse('nCr(5, 2) * x'), 'x'), { variables: { x: 7 } })).toEqual({
      success: true,
      value: 10,
    });
    expect(evaluate(differentiate(parse('nPr(5, 2) + y'), 'x'))).toEqual({
      success: true,
      value: 0,
    });
    expect(() => differentiate(parse('nCr(x, 2)'), 'x')).toThrow(/not differentiable/);
    expect(() => differentiate(parse('nPr(5, x^2)'), 'x')).toThrow(/not differentiable/);
  });
});

describe('Evaluator - angle mode', () => {
  const close = (expr: string, angleMode: 'deg' | 'rad') => {
    const r = evaluate(expr, { angleMode });
    if (!r.success) throw r.error;
    return Number(r.value);
  };

  it('reads trig arguments in degrees when angleMode is deg', () => {
    expect(close('sin(30)', 'deg')).toBeCloseTo(0.5, 12);
    expect(close('cos(60)', 'deg')).toBeCloseTo(0.5, 12);
    expect(close('tan(45)', 'deg')).toBeCloseTo(1, 12);
    expect(close('cos(90)', 'deg')).toBeCloseTo(0, 12);
    expect(close('sec(60)', 'deg')).toBeCloseTo(2, 12);
    expect(close('csc(30)', 'deg')).toBeCloseTo(2, 12);
    expect(close('cot(45)', 'deg')).toBeCloseTo(1, 12);
  });

  it('returns inverse trig results in degrees when angleMode is deg', () => {
    expect(close('asin(0.5)', 'deg')).toBeCloseTo(30, 10);
    expect(close('acos(0.5)', 'deg')).toBeCloseTo(60, 10);
    expect(close('atan(1)', 'deg')).toBeCloseTo(45, 10);
    expect(close('asec(2)', 'deg')).toBeCloseTo(60, 10);
    expect(close('acsc(2)', 'deg')).toBeCloseTo(30, 10);
    expect(close('acot(1)', 'deg')).toBeCloseTo(45, 10);
  });

  it.each([
    ['cos(90)', 0],
    ['sin(180)', 0],
    ['sin(360)', 0],
    ['cos(270)', 0],
    ['sin(-90)', -1],
    ['tan(90)', Number.POSITIVE_INFINITY],
  ])('gives the exact quadrant value %s = %d in deg', (expr, expected) => {
    expect(evaluate(expr, { angleMode: 'deg' })).toEqual({ success: true, value: expected });
  });

  it('uses radians when angleMode is rad or absent', () => {
    expect(close('sin(pi/6)', 'rad')).toBeCloseTo(0.5, 12);
    expect(Number((evaluate('sin(pi/6)') as { value: number }).value)).toBeCloseTo(0.5, 12);
  });

  it('leaves hyperbolic functions unaffected by angleMode', () => {
    expect(close('sinh(1)', 'deg')).toBeCloseTo(Math.sinh(1), 12);
  });
});

describe('Built-in constants - parser and evaluator agree', () => {
  /** Numeric value of `expr`, or the message of the error that stopped evaluation. */
  const value = (expr: string, variables?: Record<string, number>) => {
    const r = evaluate(expr, variables ? { variables } : {});
    if (r.success) return r.value;
    return Error.isError(r.error.cause) ? r.error.cause.message : r.error.message;
  };

  it.each([
    ['pi', Math.PI],
    ['π', Math.PI],
    ['e', Math.E],
    ['tau', 2 * Math.PI],
    ['τ', 2 * Math.PI],
    // Golden ratio: the positive root of x^2 = x + 1
    ['phi', (1 + Math.sqrt(5)) / 2],
    ['φ', (1 + Math.sqrt(5)) / 2],
  ])('every name extractVariables treats as a constant evaluates: %s', (name, expected) => {
    expect(extractVariables(name).size).toBe(0);
    expect(value(name)).toBeCloseTo(expected, 15);
  });

  it('phi satisfies its defining identity phi^2 = phi + 1', () => {
    expect(value('phi^2 - phi - 1')).toBeCloseTo(0, 14);
    expect(value('1/phi')).toBeCloseTo(value('phi - 1') as number, 15);
  });

  it('treats i as a variable until complex evaluation exists', () => {
    expect([...extractVariables('i*x')].sort()).toEqual(['i', 'x']);
    expect(value('i*x', { i: 2, x: 3 })).toBe(6);
    expect(value('i')).toMatch(/Undefined symbol: i/);
  });

  it('a variable binding shadows a constant name', () => {
    expect(value('phi + 1', { phi: 1 })).toBe(2);
  });

  it.each(['toString', 'constructor', 'hasOwnProperty', 'valueOf'])(
    'does not resolve the Object.prototype member %s as a variable',
    (name) => {
      expect(value(`${name} + 1`, { x: 1 })).toMatch(new RegExp(`Undefined symbol: ${name}`));
      expect(value(`${name} + 1`)).toMatch(new RegExp(`Undefined symbol: ${name}`));
    },
  );
});

describe('Evaluator - parse cache', () => {
  it('keeps a recently used expression when the cache evicts', () => {
    const parseCalls = () => vi.mocked(parse).mock.calls.length;
    // 256 entries fill the cache; the first one is then read again, so it is the
    // most recently used and the next insert evicts a different entry.
    for (let i = 0; i < 256; i++) evaluate(`${i} + 1000`);
    evaluate('0 + 1000');
    evaluate('999 + 1000');

    const before = parseCalls();
    evaluate('0 + 1000');
    expect(parseCalls()).toBe(before);

    // The least recently used entry (1 + 1000) is the one evicted.
    evaluate('1 + 1000');
    expect(parseCalls()).toBe(before + 1);
  });
});
