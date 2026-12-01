import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  createConstantNode,
  createFunctionNode,
  createOperatorNode,
  createSymbolNode,
  createUnaryOperatorNode,
  type ExpressionNode,
  type MathFunction,
  type Operator,
} from '../parser/ast';
import { astToString } from '../symbolic/print';
import { classifyInput } from './classify';
import { normalizeLineInput } from './normalize';
import { DERIVATIVE_VIEW } from './views';

/** Fixed fast-check seed (the repository's property-test convention), so every run draws the same cases. */
const SEED = 20261116;

/** The characters Line input is made of, glyphs and the check operator included, so the cases reach every rule. */
const LINE_UNITS = [
  ...'0123456789.,+-*/^()[]=<>!?xytnabefgis ',
  '×',
  '÷',
  '−',
  '·',
  '²',
  '³',
  'π',
  '√',
  '≤',
  '≥',
  'θ',
  '\n',
  'sin',
  'cos',
  'sqrt',
  'log10',
  'pi',
  'km',
  ' to ',
  'f(x) = ',
  '?=',
] as const;
const lineText = (maxLength: number) =>
  fc.string({ unit: fc.constantFrom(...LINE_UNITS), maxLength });

const FUNCTIONS: readonly MathFunction[] = ['sin', 'cos', 'tan', 'exp', 'ln', 'log', 'sqrt', 'abs'];
const OPERATORS: readonly Operator[] = ['+', '-', '*', '/', '^'];
const OPERATOR_FN: Readonly<Record<Operator, string>> = {
  '+': 'add',
  '-': 'subtract',
  '*': 'multiply',
  '/': 'divide',
  '^': 'pow',
  '%': 'mod',
};

/** ASTs of depth at most 4 over x, small integers and tenths, the five operators, unary minus and eight functions. */
const { node: astOfDepth4 } = fc.letrec<{ node: ExpressionNode }>((tie) => ({
  node: fc.oneof(
    { depthSize: 'small', maxDepth: 4 },
    fc.constant(createSymbolNode('x')),
    fc.integer({ min: 1, max: 9 }).map((n) => createConstantNode(n)),
    fc.integer({ min: 1, max: 49 }).map((n) => createConstantNode(n / 10)),
    fc
      .tuple(fc.constantFrom(...OPERATORS), tie('node'), tie('node'))
      .map(([op, l, r]) => createOperatorNode(op, OPERATOR_FN[op], [l, r])),
    tie('node').map((a) => createUnaryOperatorNode('-', 'unaryMinus', [a])),
    fc
      .tuple(fc.constantFrom(...FUNCTIONS), tie('node'))
      .map(([fn, a]) => createFunctionNode(fn, [a])),
  ),
}));

describe('classify properties (6.3)', () => {
  it('(a) classifyInput never throws for any string of up to 600 characters', async () => {
    await fc.assert(
      fc.property(fc.oneof(lineText(600), fc.string({ maxLength: 600 })), (raw) => {
        const result = classifyInput(raw);
        expect(typeof result.intent.kind).toBe('string');
      }),
      { seed: SEED, numRuns: 2000 },
    );
  }, 60_000);

  it('(b) an AST of depth <= 4 printed by astToString classifies as a number or a function', async () => {
    await fc.assert(
      fc.property(astOfDepth4, (ast) => {
        expect(['number', 'function']).toContain(classifyInput(astToString(ast)).intent.kind);
      }),
      { seed: SEED, numRuns: 1000 },
    );
  }, 60_000);

  it('(c) normalizeLineInput is idempotent: its own output needs no rewrite', async () => {
    await fc.assert(
      fc.property(lineText(200), (raw) => {
        const once = normalizeLineInput(raw);
        expect(normalizeLineInput(once.text)).toEqual({ text: once.text, rewrites: [] });
      }),
      { seed: SEED, numRuns: 2000 },
    );
  }, 60_000);

  it('ruling 108 f: an error code other than generic always carries a raw position', async () => {
    const unknownCall = fc
      .tuple(lineText(12), fc.constantFrom('foo', 'bar', 'ab', 'xfoo'), lineText(12))
      .map(([before, name, after]) => `${before}${name}(${after})`);
    await fc.assert(
      fc.property(fc.oneof(lineText(120), unknownCall, fc.string({ maxLength: 120 })), (raw) => {
        const { intent } = classifyInput(raw);
        if (intent.kind !== 'error' || intent.code === 'generic') return;
        const { code, at } = intent;
        expect({
          raw,
          code,
          placed: at !== null && Number.isInteger(at) && at >= 0 && at <= raw.length,
        }).toEqual({
          raw,
          code,
          placed: true,
        });
      }),
      { seed: SEED, numRuns: 2000 },
    );
  }, 60_000);
});

describe('Pd: the derivative view of a random integer polynomial is proved (spec 6.2)', () => {
  const CTX = { angleUnit: 'rad', softDeadlineAt: Number.POSITIVE_INFINITY, now: () => 0 } as const;

  it('200 polynomials with integer coefficients in [-9, 9], read through classifyInput', async () => {
    await fc.assert(
      fc.property(
        fc.array(fc.integer({ min: -9, max: 9 }), { minLength: 2, maxLength: 6 }),
        (cs) => {
          const text = cs.map((c, i) => (i === 0 ? `(${c})` : `(${c})*x^${i}`)).join(' + ');
          const { intent } = classifyInput(text);
          return (
            intent.kind === 'function' && DERIVATIVE_VIEW.run(intent, CTX)?.verdict === 'proved'
          );
        },
      ),
      { seed: 20261118, numRuns: 200 },
    );
  });
});
