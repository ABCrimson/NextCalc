/**
 * Typography of signs in the AST printers: a coefficient of -1 prints as a
 * leading minus, a coefficient of 1 is not printed, a negated numerator is
 * hoisted in front of the fraction, a negated summand prints as subtraction,
 * and parentheses stay wherever dropping them would change the meaning.
 */

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { ExpressionNode } from '../parser/ast';
import {
  createConstantNode,
  createOperatorNode,
  createSymbolNode,
  createUnaryOperatorNode,
  isConstantNode,
  isOperatorNode,
  isUnaryOperatorNode,
} from '../parser/ast';
import { evaluate } from '../parser/evaluator';
import { parse } from '../parser/parser';
import { integrate } from './integrate';
import { astToLatex, astToLatexExact, astToString } from './print';
import { ProblemType, solveWithSteps } from './step-solver';

const x = createSymbolNode('x');
const a = createSymbolNode('a');
const y = createSymbolNode('y');
const num = (value: number): ExpressionNode => createConstantNode(value);
const add = (l: ExpressionNode, r: ExpressionNode) => createOperatorNode('+', 'add', [l, r]);
const sub = (l: ExpressionNode, r: ExpressionNode) => createOperatorNode('-', 'subtract', [l, r]);
const mul = (l: ExpressionNode, r: ExpressionNode) => createOperatorNode('*', 'multiply', [l, r]);
const div = (l: ExpressionNode, r: ExpressionNode) => createOperatorNode('/', 'divide', [l, r]);
const pow = (l: ExpressionNode, r: ExpressionNode) => createOperatorNode('^', 'pow', [l, r]);
const neg = (operand: ExpressionNode) => createUnaryOperatorNode('-', 'unaryMinus', [operand]);
const x3 = pow(x, num(3));

describe('astToLatex - signs and unit coefficients', () => {
  it('prints a coefficient of -1 as a leading minus', () => {
    expect(astToLatex(mul(num(-1), x3))).toBe('-x^{3}');
    expect(astToLatex(mul(num(-1), x))).toBe('-x');
  });

  it('does not print a coefficient of 1', () => {
    expect(astToLatex(mul(num(1), x3))).toBe('x^{3}');
  });

  it('hoists the sign of a negated numerator in front of the fraction', () => {
    expect(astToLatex(div(mul(num(-1), x3), num(3)))).toBe(String.raw`-\frac{x^{3}}{3}`);
    expect(astToLatex(div(neg(x3), num(3)))).toBe(String.raw`-\frac{x^{3}}{3}`);
    expect(astToLatex(div(mul(num(-2), x), num(3)))).toBe(String.raw`-\frac{2x}{3}`);
    expect(astToLatex(num(-2 / 3))).toBe(String.raw`-\frac{2}{3}`);
  });

  it('prints the antiderivative of -x^2 as minus a fraction', () => {
    expect(astToLatex(integrate('-x^2', 'x'))).toBe(String.raw`-\frac{x^{3}}{3}`);
  });

  it('prints the step-solver answer for the integral of x - (x^2 + x) as minus a fraction', () => {
    const solution = solveWithSteps('x - (x^2 + x)', ProblemType.Integral, { variable: 'x' });
    if (solution.problemType !== ProblemType.Integral) {
      throw new Error(`expected an integral solution, got ${solution.problemType}`);
    }
    expect(astToLatex(solution.answer)).toBe(String.raw`-\frac{x^{3}}{3}`);
  });

  it('prints a negated summand as subtraction', () => {
    expect(astToLatex(add(a, mul(num(-1), x)))).toBe('a - x');
    expect(astToLatex(add(a, neg(x)))).toBe('a - x');
    expect(astToLatex(add(a, mul(num(-3), x)))).toBe('a - 3x');
    expect(astToLatex(add(a, num(-2)))).toBe('a - 2');
    expect(astToLatex(add(a, div(neg(x3), num(3))))).toBe(String.raw`a - \frac{x^{3}}{3}`);
    expect(astToLatex(sub(a, mul(num(-1), x)))).toBe('a + x');
    expect(astToLatex(add(a, neg(add(x, y))))).toBe(String.raw`a - \left(x + y\right)`);
  });

  it('prints the -1 coefficient as the parser builds it as a leading minus', () => {
    expect(astToLatex(parse('-1*x^3'))).toBe('-x^{3}');
    expect(astToLatex(add(a, mul(num(1), neg(x))))).toBe('a - x');
  });

  it('hoists the sign of a negative denominator', () => {
    expect(astToLatex(integrate('x^(-2)', 'x'))).toBe('-x^{-1}');
    expect(astToLatex(integrate('exp(-x)', 'x'))).toBe(String.raw`-\exp\left(-x\right)`);
    expect(astToLatex(div(neg(x), neg(y)))).toBe(String.raw`\frac{x}{y}`);
    expect(astToLatex(div(x, num(-3)))).toBe(String.raw`-\frac{x}{3}`);
  });

  it('keeps the parentheses that carry meaning', () => {
    expect(astToLatex(pow(neg(x), num(2)))).toBe(String.raw`\left(-x\right)^{2}`);
    expect(astToLatex(pow(mul(num(-1), x), num(2)))).toBe(String.raw`\left(-x\right)^{2}`);
    expect(astToLatex(pow(num(-2), num(2)))).toBe(String.raw`\left(-2\right)^{2}`);
    expect(astToLatex(neg(pow(x, num(2))))).toBe('-x^{2}');
    expect(astToLatex(mul(num(-1), pow(x, num(2))))).toBe('-x^{2}');
    expect(astToLatex(mul(y, mul(num(-1), x)))).toBe(String.raw`y \cdot \left(-x\right)`);
    expect(astToLatex(mul(y, num(-2)))).toBe(String.raw`y \cdot \left(-2\right)`);
    expect(astToLatex(neg(num(-2)))).toBe(String.raw`-\left(-2\right)`);
    expect(astToLatex(mul(num(-1), add(x, y)))).toBe(String.raw`-\left(x + y\right)`);
  });
});

describe('astToString - signs and unit coefficients', () => {
  it('prints a coefficient of -1 as a leading minus and drops a coefficient of 1', () => {
    expect(astToString(mul(num(-1), x))).toBe('(-x)');
    expect(astToString(mul(num(1), x))).toBe('x');
    expect(astToString(neg(x))).toBe('(-x)');
  });

  it('hoists the sign of a negated numerator and prints a negated summand as subtraction', () => {
    expect(astToString(div(mul(num(-1), x3), num(3)))).toBe('(-((x)^(3) / 3))');
    expect(astToString(add(a, mul(num(-1), x)))).toBe('(a - x)');
    expect(astToString(sub(a, num(-2)))).toBe('(a + 2)');
  });

  it('prints the parser -1 coefficient and a negative denominator as a leading minus', () => {
    expect(astToString(parse('-1*x'))).toBe('(-x)');
    expect(astToString(div(x, num(-1)))).toBe('(-x)');
  });

  it('keeps the parentheses that carry meaning', () => {
    expect(astToString(neg(pow(x, num(2))))).toBe('(-((x)^(2)))');
    expect(astToString(pow(neg(x), num(2)))).toBe('((-x))^(2)');
    expect(astToString(neg(num(-2)))).toBe('(-(-2))');
  });
});

// ============================================================================
// ROUND TRIP: parse(astToString(e)) evaluates equal to e
// ============================================================================

const leaf: fc.Arbitrary<ExpressionNode> = fc.oneof(
  fc.constant(x),
  fc.integer({ min: -5, max: 5 }).map(num),
  fc.constantFrom(-1, 1).map(num),
);

const { tree } = fc.letrec<{ tree: ExpressionNode }>((recurse) => ({
  tree: fc.oneof(
    { depthSize: 'small', withCrossShrink: true },
    leaf,
    fc.tuple(recurse('tree'), recurse('tree')).map(([l, r]) => add(l, r)),
    fc.tuple(recurse('tree'), recurse('tree')).map(([l, r]) => sub(l, r)),
    fc.tuple(recurse('tree'), recurse('tree')).map(([l, r]) => mul(l, r)),
    fc.tuple(recurse('tree'), recurse('tree')).map(([l, r]) => div(l, r)),
    fc.tuple(fc.constantFrom(-1, 1, -3), recurse('tree')).map(([c, r]) => mul(num(c), r)),
    fc.tuple(recurse('tree'), fc.integer({ min: 1, max: 6 })).map(([l, r]) => div(neg(l), num(r))),
    recurse('tree').map((r) => mul(neg(num(1)), r)),
    fc.tuple(recurse('tree'), fc.integer({ min: 1, max: 4 })).map(([l, d]) => div(l, num(-d))),
    fc.tuple(recurse('tree'), fc.integer({ min: -2, max: 3 })).map(([l, e]) => pow(l, num(e))),
    recurse('tree').map(neg),
  ),
}));

function valueAt(expression: ExpressionNode, at: number): number | undefined {
  const result = evaluate(expression, { variables: { x: at } });
  if (!result.success || typeof result.value !== 'number') return undefined;
  return Number.isFinite(result.value) ? result.value : undefined;
}

describe('astToString round trip', () => {
  it('parses back to an expression with the same values at sampled points', async () => {
    const samples = [-2.5, -1.25, -0.5, 0.75, 1.5, 3];
    await fc.assert(
      fc.property(tree, (expression) => {
        const reparsed = parse(astToString(expression));
        for (const at of samples) {
          const expected = valueAt(expression, at);
          const actual = valueAt(reparsed, at);
          expect(actual === undefined).toBe(expected === undefined);
          if (expected !== undefined && actual !== undefined) {
            expect(Math.abs(actual - expected)).toBeLessThanOrEqual(
              1e-9 * Math.max(1, Math.abs(expected)),
            );
          }
        }
      }),
      { numRuns: 400 },
    );
  });
});

describe('step-solver equation LaTeX', () => {
  const latexOf = (equation: string): string[] =>
    solveWithSteps(equation).steps.map((step) => step.latex ?? '');

  it('prints a unit constant and a subtraction in the quadratic coefficients', () => {
    expect(latexOf('x^2 - 1 = 0').some((l) => l.includes('x^{2} - 1 = 0'))).toBe(true);
  });

  it('prints a leading minus for the linear coefficient -1', () => {
    const steps = latexOf('-x + 3 = 0');
    expect(steps.some((l) => l.includes('-x = -3'))).toBe(true);
    expect(steps.some((l) => l.includes('-1 \\cdot') || l.includes('-1 x'))).toBe(false);
  });

  it('prints cubic coefficients as subtraction', () => {
    expect(
      latexOf('x^3 + 3*x = 10^11').some((l) => l.includes('x^{3} + 3x - 100000000000 = 0')),
    ).toBe(true);
  });
});

describe('power bases that are not a single token', () => {
  it('parenthesizes a fractional constant base in LaTeX', () => {
    expect(astToLatex(pow(num(1 / 3), num(2)))).toBe('\\left(\\frac{1}{3}\\right)^{2}');
    expect(astToLatex(pow(num(-2 / 3), x))).toBe('\\left(-\\frac{2}{3}\\right)^{x}');
    // 0.5 prints as the fraction 1/2
    expect(astToLatex(pow(num(0.5), num(3)))).toBe('\\left(\\frac{1}{2}\\right)^{3}');
  });

  it('parenthesizes a constant printed in exponent notation', () => {
    expect(astToLatex(pow(num(1.5e-7), num(2)))).toBe('\\left(1.5e-7\\right)^{2}');
  });

  it('leaves single-token bases bare', () => {
    expect(astToLatex(pow(num(2), num(3)))).toBe('2^{3}');
    // 1.2345678901 is no fraction with a denominator up to 10000; it prints as 1.23457
    expect(astToLatex(pow(num(1.2345678901), num(3)))).toBe('1.23457^{3}');
    expect(astToLatex(pow(x, num(2)))).toBe('x^{2}');
  });

  it('keeps a constant base parseable in infix text', () => {
    const text = astToString(pow(num(1 / 3), num(2)));
    expect(text).toBe('(0.3333333333333333)^(2)');
    const result = evaluate(parse(text));
    expect(result.success && Number(result.value)).toBeCloseTo(1 / 9, 15);
  });
});

// ============================================================================
// EXACT CONSTANTS: astToLatexExact (final review A-1, A-2, G-1, G-2; ruling 153)
// ============================================================================

describe('astToLatexExact - every constant in its own digits', () => {
  const INPUTS = ['0.3333333333*x', '2.5e-7*x^3', '0.0000000001*x^2'] as const;

  it('leaves astToLatex as it is on decimal inputs (spec P10)', () => {
    expect(INPUTS.map((text) => astToLatex(parse(text)))).toEqual([
      String.raw`\frac{1}{3}x`,
      '2.5e-7x^{3}',
      '0x^{2}',
    ]);
  });

  it('prints each decimal as the shortest decimal of its float, an exponent as a power of ten', () => {
    expect(INPUTS.map((text) => astToLatexExact(parse(text)))).toEqual([
      '0.3333333333x',
      String.raw`2.5\times 10^{-7}x^{3}`,
      String.raw`1\times 10^{-10}x^{2}`,
    ]);
  });

  // The property: the numerals read off the LaTeX are, as a multiset of floats, the absolute values of the
  // AST's numeric constants. A numeral `a\times 10^{b}` reads as a * 10^b, a plain decimal as itself, and a
  // `\frac` of two numerals is allowed only where the AST divides two constants. The one allowed difference
  // mirrors the printer's isConstantEqualTo(..., 1) elisions: a unit coefficient (`1 * u` prints `u`), a
  // minus-one coefficient (`-1 * u` prints `-u`) and a unit denominator (`u / -1` prints `-u`) drop a 1, so
  // the value 1 is removed from both sides before they are compared. Mutant killed: exactConstantLatex
  // swapped back to formatConstantLatex inside astToLatexExact (2e-10 prints `0`, 0.5 prints `\frac{1}{2}`,
  // 1.5e-7 prints `1.5e-7`).
  const decimal = fc
    .tuple(
      fc.integer({ min: 1, max: 9 }),
      fc.array(fc.integer({ min: 0, max: 9 }), { maxLength: 16 }),
      fc.integer({ min: -30, max: 30 }),
    )
    .map(([lead, rest, exponent]) =>
      Number(`${lead}${rest.length > 0 ? `.${rest.join('')}` : ''}e${exponent}`),
    );
  const { expression } = fc.letrec<{ expression: ExpressionNode }>((recurse) => ({
    expression: fc.oneof(
      { depthSize: 'small', maxDepth: 4 },
      fc.oneof(
        fc.constant(x),
        decimal.map(num),
        decimal.map((v) => num(-v)),
      ),
      fc.tuple(recurse('expression'), recurse('expression')).map(([l, r]) => add(l, r)),
      fc.tuple(recurse('expression'), recurse('expression')).map(([l, r]) => sub(l, r)),
      fc.tuple(recurse('expression'), recurse('expression')).map(([l, r]) => mul(l, r)),
      fc.tuple(recurse('expression'), recurse('expression')).map(([l, r]) => div(l, r)),
      fc.tuple(recurse('expression'), recurse('expression')).map(([l, r]) => pow(l, r)),
      recurse('expression').map(neg),
    ),
  }));

  const NUMERAL = /(\d+(?:\.\d+)?)(?:\\times 10\^\{(-?\d+)\})?/g;
  const NUMERAL_FRACTION = /\\frac\{-?\d+(?:\.\d+)?\}\{-?\d+(?:\.\d+)?\}/g;
  const withoutOnes = (values: readonly number[]): number[] =>
    values.filter((v) => v !== 1).sort((p, q) => p - q);
  const numeralsOf = (latex: string): number[] =>
    [...latex.matchAll(NUMERAL)].map((m) =>
      Number(m[2] === undefined ? m[1] : `${m[1] ?? ''}e${m[2]}`),
    );
  const constantsOf = (node: ExpressionNode): number[] => {
    if (isConstantNode(node)) return typeof node.value === 'number' ? [Math.abs(node.value)] : [];
    if (isOperatorNode(node) || isUnaryOperatorNode(node)) return node.args.flatMap(constantsOf);
    return [];
  };
  const isSignedConstant = (node: ExpressionNode): boolean =>
    isConstantNode(node) || (isUnaryOperatorNode(node) && isSignedConstant(node.args[0]));
  const constantQuotients = (node: ExpressionNode): number => {
    if (isUnaryOperatorNode(node)) return constantQuotients(node.args[0]);
    if (!isOperatorNode(node)) return 0;
    const [l, r] = node.args;
    const own = node.op === '/' && isSignedConstant(l) && isSignedConstant(r) ? 1 : 0;
    return own + constantQuotients(l) + constantQuotients(r);
  };

  it('500 random ASTs of decimal literals: the LaTeX carries exactly the AST constants', async () => {
    await fc.assert(
      fc.property(expression, (tree) => {
        const latex = astToLatexExact(tree);
        expect(latex).not.toMatch(/\de/);
        expect((latex.match(NUMERAL_FRACTION) ?? []).length).toBeLessThanOrEqual(
          constantQuotients(tree),
        );
        expect(withoutOnes(numeralsOf(latex))).toEqual(withoutOnes(constantsOf(tree)));
      }),
      { seed: 20261119, numRuns: 500 },
    );
  });
});
