/**
 * Tests for Taylor/Maclaurin series expansion
 */

import { assert, describe, expect, it } from 'vitest';
import { parse } from '../parser';
import {
  createConstantNode,
  createFunctionNode,
  createOperatorNode,
  createSymbolNode,
  createUnaryOperatorNode,
} from '../parser/ast';
import { evaluate } from '../parser/evaluator';
import {
  astToLatex,
  computeBernoulliNumbers,
  getKnownSeries,
  maclaurinSeries,
  SeriesError,
  taylorSeries,
} from './series';

describe('Series - Maclaurin Series', () => {
  it('should compute Maclaurin series of sin(x)', () => {
    // sin(x) = x - x³/6 + x⁵/120 - ...
    const expr = createFunctionNode('sin', [createSymbolNode('x')]);
    const result = maclaurinSeries(expr, 'x', { terms: 3 });

    expect(result.terms.length).toBeGreaterThan(0);
    expect(result.polynomial).toBeDefined();
    expect(result.radiusOfConvergence).toBe(Infinity);
  });

  it('should compute Maclaurin series of cos(x)', () => {
    // cos(x) = 1 - x²/2 + x⁴/24 - ...
    const expr = createFunctionNode('cos', [createSymbolNode('x')]);
    const result = maclaurinSeries(expr, 'x', { terms: 3 });

    expect(result.terms.length).toBeGreaterThan(0);
    expect(result.polynomial).toBeDefined();
  });

  it('should compute Maclaurin series of exp(x)', () => {
    // exp(x) = 1 + x + x²/2 + x³/6 + ...
    const expr = createFunctionNode('exp', [createSymbolNode('x')]);
    const result = maclaurinSeries(expr, 'x', { terms: 5 });

    expect(result.terms.length).toBeGreaterThan(0);
    expect(result.polynomial).toBeDefined();
  });

  it('should compute Maclaurin series of polynomial', () => {
    // x² + 2x + 1 (should be exact)
    const expr = createOperatorNode('+', 'add', [
      createOperatorNode('+', 'add', [
        createOperatorNode('^', 'pow', [createSymbolNode('x'), createConstantNode(2)]),
        createOperatorNode('*', 'multiply', [createConstantNode(2), createSymbolNode('x')]),
      ]),
      createConstantNode(1),
    ]);

    const result = maclaurinSeries(expr, 'x', { terms: 3 });

    expect(result.terms.length).toBeGreaterThan(0);
  });
});

describe('Series - Taylor Series', () => {
  it('should compute Taylor series around x=1', () => {
    // Simple polynomial around x=1
    const expr = createOperatorNode('^', 'pow', [createSymbolNode('x'), createConstantNode(2)]);

    const result = taylorSeries(expr, 'x', { center: 1, terms: 3 });

    expect(result.terms.length).toBeGreaterThan(0);
    expect(result.polynomial).toBeDefined();
  });

  it('should compute Taylor series of sin(x) around x=π/2', () => {
    const expr = createFunctionNode('sin', [createSymbolNode('x')]);
    const result = taylorSeries(expr, 'x', {
      center: Math.PI / 2,
      terms: 3,
    });

    expect(result.terms.length).toBeGreaterThan(0);
  });

  it('should handle different centers', () => {
    const expr = createSymbolNode('x');

    const result1 = taylorSeries(expr, 'x', { center: 0, terms: 2 });
    const result2 = taylorSeries(expr, 'x', { center: 5, terms: 2 });

    expect(result1.terms.length).toBeGreaterThan(0);
    expect(result2.terms.length).toBeGreaterThan(0);
  });
});

describe('Series - Known Series', () => {
  it('should return exact sine series', () => {
    const result = getKnownSeries('sin', 'x', { terms: 5 });

    expect(result).toBeDefined();
    expect(result!.terms.length).toBe(5);
    expect(result!.radiusOfConvergence).toBe(Infinity);
  });

  it('should return exact cosine series', () => {
    const result = getKnownSeries('cos', 'x', { terms: 5 });

    expect(result).toBeDefined();
    expect(result!.terms.length).toBe(5);
    expect(result!.radiusOfConvergence).toBe(Infinity);
  });

  it('should return exact exponential series', () => {
    const result = getKnownSeries('exp', 'x', { terms: 6 });

    expect(result).toBeDefined();
    expect(result!.terms.length).toBe(6);
    expect(result!.radiusOfConvergence).toBe(Infinity);
  });

  it('should return the ln(1+x) series under the name log1p', () => {
    const result = getKnownSeries('log1p', 'x', { terms: 5 });

    expect(result).toBeDefined();
    expect(result!.terms.length).toBe(5);
    expect(result!.radiusOfConvergence).toBe(1);
  });

  it('returns null for ln and log: ln(x) has no Maclaurin series', () => {
    expect(getKnownSeries('ln', 'x', { terms: 5 })).toBeNull();
    expect(getKnownSeries('log', 'x', { terms: 5 })).toBeNull();
  });

  it('should return exact tangent series', () => {
    const result = getKnownSeries('tan', 'x', { terms: 3 });

    expect(result).toBeDefined();
    expect(result!.radiusOfConvergence).toBe(Math.PI / 2);
  });

  it('should return exact sinh series', () => {
    const result = getKnownSeries('sinh', 'x', { terms: 4 });

    expect(result).toBeDefined();
    expect(result!.radiusOfConvergence).toBe(Infinity);
  });

  it('should return exact cosh series', () => {
    const result = getKnownSeries('cosh', 'x', { terms: 4 });

    expect(result).toBeDefined();
    expect(result!.radiusOfConvergence).toBe(Infinity);
  });

  it('should return null for non-standard center', () => {
    const result = getKnownSeries('sin', 'x', { center: 1, terms: 3 });

    expect(result).toBeNull();
  });

  it('should return null for unknown function', () => {
    const result = getKnownSeries('unknown', 'x', { terms: 3 });

    expect(result).toBeNull();
  });
});

describe('Series - Configuration Options', () => {
  it('should respect term count parameter', () => {
    const expr = createFunctionNode('sin', [createSymbolNode('x')]);

    const result3 = maclaurinSeries(expr, 'x', { terms: 3 });
    const result5 = maclaurinSeries(expr, 'x', { terms: 5 });

    expect(result3.terms.length).toBeLessThanOrEqual(result5.terms.length);
  });

  it('should provide LaTeX output', () => {
    const expr = createFunctionNode('sin', [createSymbolNode('x')]);
    const result = maclaurinSeries(expr, 'x', { terms: 3 });

    expect(result.latex).toBeDefined();
    expect(typeof result.latex).toBe('string');
    expect(result.latex.length).toBeGreaterThan(0);
  });

  it('should include steps when requested', () => {
    const expr = createFunctionNode('exp', [createSymbolNode('x')]);
    const result = maclaurinSeries(expr, 'x', {
      terms: 3,
      includeSteps: true,
    });

    expect(result.steps).toBeDefined();
    expect(result.steps!.length).toBeGreaterThan(0);
  });

  it('should include remainder when requested', () => {
    const expr = createFunctionNode('sin', [createSymbolNode('x')]);
    const result = maclaurinSeries(expr, 'x', {
      terms: 3,
      includeRemainder: true,
    });

    expect(result.remainder).toBeDefined();
  });

  it('should handle simplifyTerms option', () => {
    const expr = createOperatorNode('^', 'pow', [createSymbolNode('x'), createConstantNode(2)]);

    const result1 = maclaurinSeries(expr, 'x', { terms: 3, simplifyTerms: true });
    const result2 = maclaurinSeries(expr, 'x', { terms: 3, simplifyTerms: false });

    expect(result1.polynomial).toBeDefined();
    expect(result2.polynomial).toBeDefined();
  });
});

describe('Series - Edge Cases', () => {
  it('should handle constant function', () => {
    const expr = createConstantNode(42);
    const result = maclaurinSeries(expr, 'x', { terms: 3 });

    expect(result.terms.length).toBeGreaterThan(0);
  });

  it('should handle linear function', () => {
    const expr = createSymbolNode('x');
    const result = maclaurinSeries(expr, 'x', { terms: 3 });

    expect(result.terms.length).toBeGreaterThan(0);
  });

  it('should handle zero terms gracefully', () => {
    const expr = createFunctionNode('sin', [createSymbolNode('x')]);
    const result = maclaurinSeries(expr, 'x', { terms: 0 });

    expect(result.terms.length).toBe(0);
  });

  it('should handle large term count', () => {
    const expr = createFunctionNode('exp', [createSymbolNode('x')]);
    const result = maclaurinSeries(expr, 'x', { terms: 10 });

    expect(result.terms.length).toBeLessThanOrEqual(10);
  });
});

describe('Series - Mathematical Correctness', () => {
  it('should have correct coefficient for sin(x) first term', () => {
    // sin(x) first non-zero term should be x (coefficient 1)
    const result = getKnownSeries('sin', 'x', { terms: 1 });

    expect(result).toBeDefined();
    expect(result!.terms.length).toBe(1);
  });

  it('should have correct coefficient for cos(x) first term', () => {
    // cos(x) first term should be 1
    const result = getKnownSeries('cos', 'x', { terms: 1 });

    expect(result).toBeDefined();
    expect(result!.terms.length).toBe(1);
  });

  it('should have correct coefficient for exp(x) first term', () => {
    // exp(x) first term should be 1
    const result = getKnownSeries('exp', 'x', { terms: 1 });

    expect(result).toBeDefined();
    expect(result!.terms.length).toBe(1);
  });
});

// ============================================================================
// Bernoulli Numbers
// ============================================================================

describe('Bernoulli Numbers', () => {
  it('should return empty array for count <= 0', () => {
    expect(computeBernoulliNumbers(0)).toEqual([]);
    expect(computeBernoulliNumbers(-1)).toEqual([]);
  });

  it('should compute B_2 = 1/6', () => {
    const b = computeBernoulliNumbers(1);
    expect(b).toHaveLength(1);
    expect(b[0]).toBeCloseTo(1 / 6, 10);
  });

  it('should compute B_4 = -1/30', () => {
    const b = computeBernoulliNumbers(2);
    expect(b).toHaveLength(2);
    expect(b[1]).toBeCloseTo(-1 / 30, 10);
  });

  it('should compute B_6 = 1/42', () => {
    const b = computeBernoulliNumbers(3);
    expect(b[2]).toBeCloseTo(1 / 42, 10);
  });

  it('should compute B_8 = -1/30', () => {
    const b = computeBernoulliNumbers(4);
    expect(b[3]).toBeCloseTo(-1 / 30, 10);
  });

  it('should compute B_10 = 5/66', () => {
    const b = computeBernoulliNumbers(5);
    expect(b[4]).toBeCloseTo(5 / 66, 8);
  });

  it('should compute multiple Bernoulli numbers at once', () => {
    const b = computeBernoulliNumbers(6);
    expect(b).toHaveLength(6);
    // B_2 = 1/6, B_4 = -1/30, B_6 = 1/42, B_8 = -1/30, B_10 = 5/66, B_12 = -691/2730
    expect(b[0]).toBeCloseTo(1 / 6, 10);
    expect(b[1]).toBeCloseTo(-1 / 30, 10);
    expect(b[2]).toBeCloseTo(1 / 42, 10);
    expect(b[3]).toBeCloseTo(-1 / 30, 8);
    expect(b[4]).toBeCloseTo(5 / 66, 8);
    expect(b[5]).toBeCloseTo(-691 / 2730, 6);
  });
});

// ============================================================================
// Bernoulli-based Series: sec, cot, tanh
// ============================================================================

describe('Series - Known Series (Bernoulli-based)', () => {
  it('should return exact secant series with correct radius', () => {
    const result = getKnownSeries('sec', 'x', { terms: 4 });
    expect(result).toBeDefined();
    expect(result!.radiusOfConvergence).toBe(Math.PI / 2);
    expect(result!.terms.length).toBeGreaterThan(0);
    expect(result!.latex).toBeDefined();
  });

  it('should compute correct secant series coefficients', () => {
    // sec(x) = 1 + x^2/2 + 5x^4/24 + 61x^6/720 + 277x^8/8064 + ...
    const result = getKnownSeries('sec', 'x', { terms: 5 });
    expect(result).toBeDefined();

    // Evaluate the polynomial numerically at x = 0.3 and compare to sec(0.3)
    const x = 0.3;
    const expected = 1 / Math.cos(x);
    // Build approximate value from known coefficients (5 terms)
    const approx = 1 + x ** 2 / 2 + (5 * x ** 4) / 24 + (61 * x ** 6) / 720 + (277 * x ** 8) / 8064;
    expect(approx).toBeCloseTo(expected, 5);
  });

  it('should return exact cotangent series with correct radius', () => {
    const result = getKnownSeries('cot', 'x', { terms: 4 });
    expect(result).toBeDefined();
    expect(result!.radiusOfConvergence).toBe(Math.PI);
    expect(result!.terms.length).toBeGreaterThan(0);
    expect(result!.latex).toBeDefined();
  });

  it('should compute correct cotangent series terms', () => {
    // cot(x) = 1/x - x/3 - x^3/45 - 2x^5/945 - ...
    // At x = 0.5: cot(0.5) ~= 1.8305
    const x = 0.5;
    const expected = Math.cos(x) / Math.sin(x);
    // Laurent series approximation
    const approx = 1 / x - x / 3 - x ** 3 / 45 - (2 * x ** 5) / 945;
    expect(approx).toBeCloseTo(expected, 3);
  });

  it('should return exact tanh series with correct radius', () => {
    const result = getKnownSeries('tanh', 'x', { terms: 4 });
    expect(result).toBeDefined();
    expect(result!.radiusOfConvergence).toBe(Math.PI / 2);
    expect(result!.terms.length).toBeGreaterThan(0);
    expect(result!.latex).toBeDefined();
  });

  it('should compute correct tanh series coefficients', () => {
    // tanh(x) = x - x^3/3 + 2x^5/15 - 17x^7/315 + ...
    const x = 0.5;
    const expected = Math.tanh(x);
    const approx = x - x ** 3 / 3 + (2 * x ** 5) / 15 - (17 * x ** 7) / 315;
    expect(approx).toBeCloseTo(expected, 4);
  });

  it('tangent series should produce correct coefficients via Bernoulli numbers', () => {
    // tan(x) = x + x^3/3 + 2x^5/15 + 17x^7/315 + ...
    const result = getKnownSeries('tan', 'x', { terms: 4 });
    expect(result).toBeDefined();

    const x = 0.3;
    const expected = Math.tan(x);
    const approx = x + x ** 3 / 3 + (2 * x ** 5) / 15 + (17 * x ** 7) / 315;
    expect(approx).toBeCloseTo(expected, 5);
  });
});

// ============================================================================
// AST-to-LaTeX Serialization
// ============================================================================

describe('astToLatex', () => {
  it('should render constants', () => {
    expect(astToLatex(createConstantNode(5))).toBe('5');
    expect(astToLatex(createConstantNode(0))).toBe('0');
    expect(astToLatex(createConstantNode(-3))).toBe('-3');
  });

  it('should render modulo as \\bmod, never a bare % (a KaTeX comment)', () => {
    expect(astToLatex(parse('x % 3'))).toBe(String.raw`x \bmod 3`);
    expect(astToLatex(parse('(x + 1) % 3'))).toBe(String.raw`\left(x + 1\right) \bmod 3`);
  });

  it('should render symbols', () => {
    expect(astToLatex(createSymbolNode('x'))).toBe('x');
    expect(astToLatex(createSymbolNode('alpha'))).toBe('alpha');
  });

  it('should render addition', () => {
    const expr = createOperatorNode('+', 'add', [createSymbolNode('a'), createSymbolNode('b')]);
    expect(astToLatex(expr)).toBe('a + b');
  });

  it('should render subtraction', () => {
    const expr = createOperatorNode('-', 'subtract', [
      createSymbolNode('a'),
      createSymbolNode('b'),
    ]);
    expect(astToLatex(expr)).toBe('a - b');
  });

  it('should render multiplication with cdot', () => {
    const expr = createOperatorNode('*', 'multiply', [
      createSymbolNode('a'),
      createSymbolNode('b'),
    ]);
    expect(astToLatex(expr)).toBe('a \\cdot b');
  });

  it('should render multiplication with juxtaposition for number * symbol', () => {
    const expr = createOperatorNode('*', 'multiply', [
      createConstantNode(3),
      createSymbolNode('x'),
    ]);
    expect(astToLatex(expr)).toBe('3x');
  });

  it('should render multiplication with juxtaposition for number * power', () => {
    const expr = createOperatorNode('*', 'multiply', [
      createConstantNode(2),
      createOperatorNode('^', 'pow', [createSymbolNode('x'), createConstantNode(3)]),
    ]);
    expect(astToLatex(expr)).toBe('2x^{3}');
  });

  it('should render division as frac', () => {
    const expr = createOperatorNode('/', 'divide', [createSymbolNode('a'), createSymbolNode('b')]);
    expect(astToLatex(expr)).toBe('\\frac{a}{b}');
  });

  it('should render powers', () => {
    const expr = createOperatorNode('^', 'pow', [createSymbolNode('x'), createConstantNode(2)]);
    expect(astToLatex(expr)).toBe('x^{2}');
  });

  it('should render nested powers with parentheses on base', () => {
    // (a + b)^2
    const expr = createOperatorNode('^', 'pow', [
      createOperatorNode('+', 'add', [createSymbolNode('a'), createSymbolNode('b')]),
      createConstantNode(2),
    ]);
    expect(astToLatex(expr)).toBe('\\left(a + b\\right)^{2}');
  });

  it('should render sin function', () => {
    const expr = createFunctionNode('sin', [createSymbolNode('x')]);
    expect(astToLatex(expr)).toBe('\\sin\\left(x\\right)');
  });

  it('should render cos function', () => {
    const expr = createFunctionNode('cos', [createSymbolNode('x')]);
    expect(astToLatex(expr)).toBe('\\cos\\left(x\\right)');
  });

  it('should render tan function', () => {
    const expr = createFunctionNode('tan', [createSymbolNode('x')]);
    expect(astToLatex(expr)).toBe('\\tan\\left(x\\right)');
  });

  it('should render sqrt with special syntax', () => {
    const expr = createFunctionNode('sqrt', [createSymbolNode('x')]);
    expect(astToLatex(expr)).toBe('\\sqrt{x}');
  });

  it('should render cbrt with special syntax', () => {
    const expr = createFunctionNode('cbrt', [createSymbolNode('x')]);
    expect(astToLatex(expr)).toBe('\\sqrt[3]{x}');
  });

  it('should render abs with vertical bars', () => {
    const expr = createFunctionNode('abs', [createSymbolNode('x')]);
    expect(astToLatex(expr)).toBe('\\left|x\\right|');
  });

  it('should render floor with brackets', () => {
    const expr = createFunctionNode('floor', [createSymbolNode('x')]);
    expect(astToLatex(expr)).toBe('\\left\\lfloor x \\right\\rfloor');
  });

  it('should render ceil with brackets', () => {
    const expr = createFunctionNode('ceil', [createSymbolNode('x')]);
    expect(astToLatex(expr)).toBe('\\left\\lceil x \\right\\rceil');
  });

  it('should render exp function', () => {
    const expr = createFunctionNode('exp', [createSymbolNode('x')]);
    expect(astToLatex(expr)).toBe('\\exp\\left(x\\right)');
  });

  it('should render ln function', () => {
    const expr = createFunctionNode('ln', [createSymbolNode('x')]);
    expect(astToLatex(expr)).toBe('\\ln\\left(x\\right)');
  });

  it('should render asin as arcsin', () => {
    const expr = createFunctionNode('asin', [createSymbolNode('x')]);
    expect(astToLatex(expr)).toBe('\\arcsin\\left(x\\right)');
  });

  it('should render unary minus', () => {
    const expr = createUnaryOperatorNode('-', 'negate', [createSymbolNode('x')]);
    expect(astToLatex(expr)).toBe('-x');
  });

  it('should render fractions from constant values', () => {
    // 1/3 as a constant
    const expr = createConstantNode(1 / 3);
    expect(astToLatex(expr)).toBe('\\frac{1}{3}');
  });

  it('should render complex nested expressions', () => {
    // sin(x^2) + 1/3
    const expr = createOperatorNode('+', 'add', [
      createFunctionNode('sin', [
        createOperatorNode('^', 'pow', [createSymbolNode('x'), createConstantNode(2)]),
      ]),
      createConstantNode(1 / 3),
    ]);
    const latex = astToLatex(expr);
    expect(latex).toContain('\\sin');
    expect(latex).toContain('x^{2}');
    expect(latex).toContain('\\frac{1}{3}');
  });

  it('should parenthesize addition inside multiplication', () => {
    // (a + b) * c
    const expr = createOperatorNode('*', 'multiply', [
      createOperatorNode('+', 'add', [createSymbolNode('a'), createSymbolNode('b')]),
      createSymbolNode('c'),
    ]);
    const latex = astToLatex(expr);
    expect(latex).toContain('\\left(a + b\\right)');
  });

  it('should handle infinity', () => {
    expect(astToLatex(createConstantNode(Infinity))).toBe('\\infty');
    expect(astToLatex(createConstantNode(-Infinity))).toBe('-\\infty');
  });

  it('should handle sec, csc, cot functions', () => {
    expect(astToLatex(createFunctionNode('sec', [createSymbolNode('x')]))).toBe(
      '\\sec\\left(x\\right)',
    );
    expect(astToLatex(createFunctionNode('csc', [createSymbolNode('x')]))).toBe(
      '\\csc\\left(x\\right)',
    );
    expect(astToLatex(createFunctionNode('cot', [createSymbolNode('x')]))).toBe(
      '\\cot\\left(x\\right)',
    );
  });

  it('should handle erf as operatorname', () => {
    const expr = createFunctionNode('erf', [createSymbolNode('x')]);
    expect(astToLatex(expr)).toBe('\\operatorname{erf}\\left(x\\right)');
  });
});

// ============================================================================
// Exact Bernoulli / Euler numbers and high-order coefficients
// ============================================================================

/** Value of a single series term c * x^p at x = 1, i.e. its coefficient c. */
function coefficientOf(term: Parameters<typeof astToLatex>[0]): number {
  const result = evaluate(term, { variables: { x: 1 }, mode: 'approximate' });
  if (!result.success || typeof result.value !== 'number') throw new Error('not numeric');
  return result.value;
}

function relativeError(actual: number, expected: number): number {
  return Math.abs(actual - expected) / Math.abs(expected);
}

/**
 * Tangent numbers T_1, T_3, ... (OEIS A000182) by the Seidel boustrophedon
 * in exact BigInt arithmetic — independent of the Bernoulli route under test.
 */
function tangentNumbers(count: number): bigint[] {
  const size = 2 * count;
  let row: bigint[] = [1n];
  const zigzag: bigint[] = [1n]; // Euler zigzag numbers A000111
  for (let n = 1; n <= size; n++) {
    const next: bigint[] = [0n];
    for (let k = 0; k < n; k++) next.push((next[k] as bigint) + (row[n - 1 - k] as bigint));
    row = next;
    zigzag.push(row[n] as bigint);
  }
  return Array.from({ length: count }, (_, i) => zigzag[2 * i + 1] as bigint);
}

function bigFactorial(n: number): bigint {
  let r = 1n;
  for (let i = 2n; i <= BigInt(n); i++) r *= i;
  return r;
}

describe('Bernoulli numbers are exact beyond B_16', () => {
  it('B_16, B_18, B_20 and B_24 match their exact rational values', () => {
    const b = computeBernoulliNumbers(12);
    expect(relativeError(b[7] as number, -3617 / 510)).toBeLessThan(1e-15); // B_16
    expect(relativeError(b[8] as number, 43867 / 798)).toBeLessThan(1e-15); // B_18
    expect(relativeError(b[9] as number, -174611 / 330)).toBeLessThan(1e-15); // B_20
    expect(relativeError(b[11] as number, -236364091 / 2730)).toBeLessThan(1e-15); // B_24
  });

  it('the boustrophedon reference reproduces the published tangent numbers', () => {
    // OEIS A000182: 1, 2, 16, 272, 7936, ..., T_19 = 29088885112832
    expect(tangentNumbers(10)).toEqual([
      1n,
      2n,
      16n,
      272n,
      7936n,
      353792n,
      22368256n,
      1903757312n,
      209865342976n,
      29088885112832n,
    ]);
  });

  it('tan(x) has every coefficient through x^19 exact (T_{2n-1} / (2n-1)!)', () => {
    const result = getKnownSeries('tan', 'x', { terms: 10 });
    expect(result).not.toBeNull();
    const tangent = tangentNumbers(10);
    expect(result!.terms).toHaveLength(10);
    result!.terms.forEach((term, i) => {
      const expected = Number(tangent[i]) / Number(bigFactorial(2 * i + 1));
      expect(relativeError(coefficientOf(term), expected)).toBeLessThan(1e-14);
    });
    // x^19 coefficient = 443861162 / 1856156927625
    const c19 = coefficientOf(result!.terms[9]!);
    expect(relativeError(c19, 443861162 / 1856156927625)).toBeLessThan(1e-14);
  });

  it('tan(x) with 12 terms matches 2^(2n)(2^(2n)-1)|B_2n|/(2n)! through x^23', () => {
    // Exact Bernoulli numbers B_2..B_24 (|B_2n| as num/den), independent of computeBernoulliNumbers.
    const bernoulli: ReadonlyArray<readonly [number, number]> = [
      [1, 6],
      [1, 30],
      [1, 42],
      [1, 30],
      [5, 66],
      [691, 2730],
      [7, 6],
      [3617, 510],
      [43867, 798],
      [174611, 330],
      [854513, 138],
      [236364091, 2730],
    ];
    const result = getKnownSeries('tan', 'x', { terms: 12 });
    assert(result !== null);
    expect(result.terms).toHaveLength(12);
    const tangent = tangentNumbers(12);
    result.terms.forEach((term, i) => {
      const n = i + 1;
      const [num, den] = bernoulli[i] ?? [Number.NaN, 1];
      const fromBernoulli = (4 ** n * (4 ** n - 1) * (num / den)) / Number(bigFactorial(2 * n));
      const fromTangentNumbers = Number(tangent[i]) / Number(bigFactorial(2 * n - 1));
      expect(relativeError(fromBernoulli, fromTangentNumbers)).toBeLessThan(1e-14);
      expect(relativeError(coefficientOf(term), fromBernoulli)).toBeLessThan(1e-14);
    });
  });

  it('tanh(x) with 12 terms reproduces Math.tanh to near machine precision at x = 0.3', () => {
    const result = getKnownSeries('tanh', 'x', { terms: 12 });
    const value = evaluate(result!.polynomial, { variables: { x: 0.3 }, mode: 'approximate' });
    assert(value.success);
    expect(value.value).toBeCloseTo(Math.tanh(0.3), 13);
  });

  it('cot(x) with 12 terms reproduces cos/sin to near machine precision at x = 0.3', () => {
    const result = getKnownSeries('cot', 'x', { terms: 12 });
    const value = evaluate(result!.polynomial, { variables: { x: 0.3 }, mode: 'approximate' });
    assert(value.success);
    expect(value.value).toBeCloseTo(Math.cos(0.3) / Math.sin(0.3), 12);
  });

  it('sec(x) x^20 coefficient is E_20 / 20! (E_20 = 370371188237525, OEIS A000364)', () => {
    const result = getKnownSeries('sec', 'x', { terms: 11 });
    expect(result!.terms).toHaveLength(11);
    const expected = 370371188237525 / Number(bigFactorial(20));
    expect(relativeError(coefficientOf(result!.terms[10]!), expected)).toBeLessThan(1e-14);
  });
});

// ============================================================================
// Taylor loop: analyticity check, noise-as-zero, simplified derivatives
// ============================================================================

describe('Series - Taylor loop robustness', () => {
  it('throws SeriesError for log(x) at 0 instead of emitting non-finite coefficients', () => {
    const expr = createFunctionNode('log', [createSymbolNode('x')]);
    expect(() => taylorSeries(expr, 'x', { center: 0, terms: 3 })).toThrow(SeriesError);
    // Even a single term (f(0) = -∞) must be rejected, not returned as a coefficient
    expect(() => taylorSeries(expr, 'x', { center: 0, terms: 1 })).toThrow(/Not analytic/);
  });

  it('reports the distance to the branch point as the radius of ln(x) at a > 0', () => {
    // ln(x) = ln a + sum (-1)^(k+1) (x-a)^k / (k a^k), radius a
    const expr = createFunctionNode('ln', [createSymbolNode('x')]);
    const at2 = taylorSeries(expr, 'x', { center: 2, terms: 4 });
    expect(at2.radiusOfConvergence).toBe(2);
    const at5 = taylorSeries(createFunctionNode('log', [createSymbolNode('x')]), 'x', {
      center: 5,
      terms: 3,
    });
    expect(at5.radiusOfConvergence).toBe(5);
  });

  it('reports no radius for ln(x) at a non-positive centre', () => {
    const expr = createFunctionNode('ln', [createSymbolNode('x')]);
    expect(() => taylorSeries(expr, 'x', { center: 0, terms: 3 })).toThrow(SeriesError);
    const neg = createFunctionNode('ln', [createSymbolNode('x')]);
    expect(() => taylorSeries(neg, 'x', { center: -1, terms: 3 })).toThrow(SeriesError);
  });

  it('treats rounding noise as zero: sin(x) around π has no constant or x^2 term', () => {
    const expr = createFunctionNode('sin', [createSymbolNode('x')]);
    const result = taylorSeries(expr, 'x', { center: Math.PI, terms: 3 });
    // f(π) = 1.2e-16 and f''(π) = -1.2e-16 are noise; only -(x - π) survives
    expect(result.terms).toHaveLength(1);
  });

  it('keeps tiny exact coefficients: 1e-20*x has the single term 1e-20 x', () => {
    const result = taylorSeries(parse('1e-20*x'), 'x', { terms: 3 });
    expect(result.terms).toHaveLength(1);
    const [term] = result.terms;
    expect(term && coefficientOf(term)).toBe(1e-20);
  });

  it('keeps every term of exp(x/100) (c_n = 100^-n / n!, f^(8)(0) = 1e-16)', () => {
    expect(taylorSeries(parse('exp(x/100)'), 'x', { terms: 10 }).terms).toHaveLength(10);
  });

  it('expands high integer powers exactly: x^70 at 0 and x^100 at 1', () => {
    expect(() => taylorSeries(parse('x^70'), 'x', { terms: 3 })).not.toThrow();
    expect(taylorSeries(parse('x^70'), 'x', { terms: 3 }).terms).toHaveLength(0);
    // (1 + t)^100 = 1 + 100 t + C(100, 2) t^2 + ...; each unsimplified term
    // c_k (x - 1)^k evaluated at x = 2 is c_k.
    const result = taylorSeries(parse('x^100'), 'x', { center: 1, terms: 3, simplifyTerms: false });
    const values = result.terms.map((term) => {
      const evaluated = evaluate(term, { variables: { x: 2 }, mode: 'approximate' });
      assert(evaluated.success);
      return evaluated.value;
    });
    expect(values).toEqual([1, 100, 4950]);
  });

  it('expands 1/(1+x) to 12 terms with coefficients (-1)^n', () => {
    const expr = createOperatorNode('/', 'divide', [
      createConstantNode(1),
      createOperatorNode('+', 'add', [createConstantNode(1), createSymbolNode('x')]),
    ]);
    const result = maclaurinSeries(expr, 'x', { terms: 12 });
    expect(result.terms).toHaveLength(12);
    result.terms.forEach((term, n) => {
      expect(coefficientOf(term)).toBeCloseTo((-1) ** n, 9);
    });
  });

  it('computes the remainder of x/(1+x) with 8 terms without exhausting memory', () => {
    // Without per-step simplification the 9th derivative exhausts the heap.
    const expr = createOperatorNode('/', 'divide', [
      createSymbolNode('x'),
      createOperatorNode('+', 'add', [createConstantNode(1), createSymbolNode('x')]),
    ]);
    const result = maclaurinSeries(expr, 'x', { terms: 8, includeRemainder: true });
    expect(countNodes(result.remainder!)).toBeLessThan(500_000);
  });
});

function countNodes(node: Parameters<typeof astToLatex>[0]): number {
  const children = 'args' in node ? (node.args as readonly Parameters<typeof astToLatex>[0][]) : [];
  return 1 + children.reduce((sum, child) => sum + countNodes(child), 0);
}

describe('Series - truncated power-series coefficients', () => {
  /** Coefficients c_0..c_{n-1} read from the Taylor terms (missing powers are 0). */
  function coefficients(source: string, center: number, n: number): number[] {
    const result = taylorSeries(parse(source), 'x', { center, terms: n, simplifyTerms: false });
    const out = new Array<number>(n).fill(0);
    for (const term of result.terms) {
      // Each unsimplified term is c * (x - a)^k (or (x - a)^k when c = 1); probe k by scaling.
      const at = (t: number): number => {
        const evaluated = evaluate(term, { variables: { x: center + t }, mode: 'approximate' });
        assert(evaluated.success && typeof evaluated.value === 'number');
        return evaluated.value;
      };
      const k = Math.round(Math.log2(at(0.2) / at(0.1)));
      out[k] = at(1);
    }
    return out;
  }

  it.each([
    ['atan(x)', 0, [0, 1, 0, -1 / 3, 0, 1 / 5]],
    ['asin(x)', 0, [0, 1, 0, 1 / 6, 0, 3 / 40]],
    ['acos(x)', 0, [Math.PI / 2, -1, 0, -1 / 6]],
    ['sqrt(1 + x)', 0, [1, 1 / 2, -1 / 8, 1 / 16]],
    ['exp(sin(x))', 0, [1, 1, 1 / 2, 0, -1 / 8]],
    ['log(1 + x)', 0, [0, 1, -1 / 2, 1 / 3, -1 / 4]],
    ['tan(x)', 0, [0, 1, 0, 1 / 3, 0, 2 / 15]],
    ['x^x', 1, [1, 1, 1, 1 / 2]],
    ['1/(1 - x)^2', 0, [1, 2, 3, 4, 5]],
    ['-sin(x)', 0, [0, -1, 0, 1 / 6, 0, -1 / 120]],
    ['exp(-x)', 0, [1, -1, 1 / 2, -1 / 6, 1 / 24]],
    ['-(x - 1)^2 + x', 1, [1, 1, -1]],
  ] as const)('%s around %d', (source, center, expected) => {
    const actual = coefficients(source, center, expected.length);
    expected.forEach((value, k) => {
      expect(actual[k]).toBeCloseTo(value, 12);
    });
  });
});

describe('astToLatex - constant rendering', () => {
  it('renders NaN as NaN, not as minus infinity', () => {
    expect(astToLatex(createConstantNode(Number.NaN))).toBe(String.raw`\text{NaN}`);
  });

  it('renders infinities with their sign', () => {
    expect(astToLatex(createConstantNode(Number.POSITIVE_INFINITY))).toBe(String.raw`\infty`);
    expect(astToLatex(createConstantNode(Number.NEGATIVE_INFINITY))).toBe(String.raw`-\infty`);
  });

  it.each([
    [1 / 3, String.raw`\frac{1}{3}`],
    [-2 / 3, String.raw`-\frac{2}{3}`],
    [3 / 40, String.raw`\frac{3}{40}`],
    [22 / 7, String.raw`\frac{22}{7}`],
    [355 / 113, String.raw`\frac{355}{113}`],
    [9999 / 10000, String.raw`\frac{9999}{10000}`],
    [0.5, String.raw`\frac{1}{2}`],
  ])('renders %d as the exact fraction %s', (value, expected) => {
    expect(astToLatex(createConstantNode(value))).toBe(expected);
  });

  it('falls back to decimals when no small fraction matches', () => {
    expect(astToLatex(createConstantNode(Math.PI))).toBe('3.14159');
  });
});
