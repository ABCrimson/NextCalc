/**
 * Tests for the StepTrace module: collector semantics and trace curation
 * (display whitelist, no-op drop, consecutive-simplify merge).
 */

import { describe, expect, it } from 'vitest';
import { createConstantNode, createSymbolNode, type ExpressionNode } from '../parser/ast';
import { parse } from '../parser/parser';
import {
  curateTrace,
  DISPLAY_RULES,
  formatTraceNumber,
  RULE_IDS,
  TraceCollector,
  type TraceRuleId,
  type TraceStep,
} from './step-trace';

const x = createSymbolNode('x');
const one = createConstantNode(1);
const two = createConstantNode(2);

function step(
  ruleId: TraceRuleId,
  before: ExpressionNode = x,
  after: ExpressionNode = x,
): TraceStep {
  return { ruleId, params: {}, before, after };
}

describe('TraceCollector', () => {
  it('accumulates typed steps in emission order', () => {
    const trace = new TraceCollector();
    expect(trace.steps).toHaveLength(0);

    trace.emit('equation.start', x, x);
    trace.emit('linear.divide', x, two, { a: '2', solution: '2' });

    expect(trace.steps).toHaveLength(2);
    expect(trace.steps[0]?.ruleId).toBe('equation.start');
    expect(trace.steps[0]?.params).toEqual({});
    expect(trace.steps[1]?.ruleId).toBe('linear.divide');
    expect(trace.steps[1]?.params).toEqual({ a: '2', solution: '2' });
    expect(trace.steps[1]?.before).toBe(x);
    expect(trace.steps[1]?.after).toBe(two);
  });
});

describe('curateTrace', () => {
  it('drops non-whitelisted (internal) rule ids', () => {
    const curated = curateTrace([
      step('limit.setup'),
      step('limit.lhopitalIterationCheck'),
      step('limit.seriesTermProbe'),
      step('limit.lhopitalResult', x, one),
    ]);

    expect(curated.map((s) => s.ruleId)).toEqual(['limit.setup', 'limit.lhopitalResult']);
  });

  it('drops no-op transformation steps (before ≡ after)', () => {
    const sinOverX = parse('sin(x)/x');
    const sameAst = parse('sin(x)/x');

    const curated = curateTrace([
      step('limit.simplify', sinOverX, sameAst), // no-op transform → dropped
      step('limit.lhopitalDifferentiate', sinOverX, sameAst), // no-op transform → dropped
      step('limit.simplify', sinOverX, parse('1')), // real transform → kept
    ]);

    expect(curated.map((s) => s.ruleId)).toEqual(['limit.simplify']);
    expect(curated[0]?.after).toEqual(parse('1'));
  });

  it('keeps narrative steps even when before ≡ after', () => {
    const curated = curateTrace([
      step('equation.start'),
      step('equation.classify.linear'),
      step('limit.setup'),
      step('limit.indeterminate'),
    ]);

    expect(curated).toHaveLength(4);
  });

  it('merges consecutive limit.simplify runs keeping first.before / last.after', () => {
    const a = parse('(x^2 - 1)/(x - 1)');
    const b = parse('(x + 1) * (x - 1)/(x - 1)');
    const c = parse('x + 1');

    const curated = curateTrace([
      step('limit.setup'),
      step('limit.simplify', a, b),
      step('limit.simplify', b, c),
      step('limit.direct', c, two),
    ]);

    expect(curated.map((s) => s.ruleId)).toEqual(['limit.setup', 'limit.simplify', 'limit.direct']);
    const merged = curated[1];
    expect(merged?.before).toEqual(a);
    expect(merged?.after).toEqual(c);
  });

  it('does not merge non-consecutive runs', () => {
    const a = parse('x + 1');
    const b = parse('x + 2');
    const curated = curateTrace([
      step('limit.simplify', a, b),
      step('limit.indeterminate'),
      step('limit.simplify', b, a),
    ]);
    expect(curated.map((s) => s.ruleId)).toEqual([
      'limit.simplify',
      'limit.indeterminate',
      'limit.simplify',
    ]);
  });
});

describe('DISPLAY_RULES', () => {
  it('contains every display-grade ruleId emitted by the solver and limits paths', () => {
    const displayGrade: TraceRuleId[] = [
      'equation.start',
      'equation.moveTermsLeft',
      'equation.classify.linear',
      'equation.classify.quadratic',
      'equation.classify.cubic',
      'equation.classify.rational',
      'equation.classify.trigonometric',
      'equation.classify.exponential',
      'equation.classify.logarithmic',
      'equation.classify.transcendental',
      'equation.classify.higherPolynomial',
      'linear.coefficients',
      'linear.isolate',
      'linear.divide',
      'linear.noSolution',
      'linear.allReals',
      'quadratic.coefficients',
      'quadratic.factor',
      'quadratic.zeroProduct',
      'quadratic.solveFactors',
      'quadratic.repeatedRoot',
      'quadratic.formula',
      'quadratic.evaluateRoots',
      'quadratic.complexRoots',
      'cubic.coefficients',
      'cubic.depress',
      'cubic.discriminant',
      'cubic.roots',
      'trig.identify',
      'trig.isolate',
      'trig.inverse',
      'trig.principal',
      'rational.domain',
      'rational.multiplyLcd',
      'rational.checkExtraneous',
      'rational.extraneousExcluded',
      'numeric.newton',
      'numeric.converged',
      'numeric.failed',
      'answer.single',
      'answer.multiple',
      'answer.none',
      'limit.setup',
      'limit.pattern',
      'limit.direct',
      'limit.indeterminate',
      'limit.simplify',
      'limit.lhopital',
      'limit.lhopitalDifferentiate',
      'limit.lhopitalResult',
      'limit.series',
      'limit.seriesResult',
      'limit.numerical',
      'limit.numericalResult',
      'limit.value',
      'limit.infinite',
      'limit.dne',
    ];

    for (const ruleId of displayGrade) {
      expect(DISPLAY_RULES.has(ruleId), `${ruleId} should be display-grade`).toBe(true);
    }
  });

  it('excludes internal bookkeeping rules', () => {
    expect(DISPLAY_RULES.has('limit.lhopitalIterationCheck')).toBe(false);
    expect(DISPLAY_RULES.has('limit.seriesTermProbe')).toBe(false);
    expect((RULE_IDS as readonly string[]).includes('simplify.rewrite')).toBe(false);
  });

  it('is derived from RULE_IDS (no orphan entries)', () => {
    for (const ruleId of DISPLAY_RULES) {
      expect(RULE_IDS).toContain(ruleId);
    }
  });
});

describe('formatTraceNumber', () => {
  it('formats compactly without trailing zeros', () => {
    expect(formatTraceNumber(2)).toBe('2');
    expect(formatTraceNumber(2.5)).toBe('2.5');
    expect(formatTraceNumber(1 / 3)).toBe('0.333333');
    expect(formatTraceNumber(-0.5)).toBe('-0.5');
  });

  // me-core-34: |n| < 5e-7 used to round to '0' / '-0', and |n| ≥ 1e21 printed '1e+21'.
  it('keeps tiny non-zero values visible in plain scientific notation', () => {
    expect(formatTraceNumber(1e-7)).toBe('1×10^-7');
    expect(formatTraceNumber(-1e-7)).toBe('-1×10^-7');
    expect(formatTraceNumber(1.234567e-9)).toBe('1.23457×10^-9');
    expect(formatTraceNumber(0.0000123)).toBe('0.0000123');
  });

  it('never shows negative zero', () => {
    expect(formatTraceNumber(-0)).toBe('0');
    expect(formatTraceNumber(-1e-12 * 0)).toBe('0');
  });

  it('formats huge values in the same plain scientific notation', () => {
    expect(formatTraceNumber(1e21)).toBe('1×10^21');
    expect(formatTraceNumber(-2.5e22)).toBe('-2.5×10^22');
    expect(formatTraceNumber(123456789)).toBe('123456789');
  });

  it('never emits LaTeX or ICU-breaking characters', () => {
    for (const n of [1e-7, -3.2e-15, 1e21, 6.02e23, 1 / 3]) {
      expect(formatTraceNumber(n)).not.toMatch(/[{}\\]/);
    }
  });

  it('handles non-finite values without LaTeX or braces', () => {
    expect(formatTraceNumber(Number.POSITIVE_INFINITY)).toBe('∞');
    expect(formatTraceNumber(Number.NEGATIVE_INFINITY)).toBe('-∞');
    expect(formatTraceNumber(Number.NaN)).toBe('NaN');
  });
});
