/**
 * Template engine tests: seeded determinism, constraint satisfaction,
 * and solver-exactness of CAS-computed graded answers.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { checkGradedAnswer } from '../../equivalence/equivalence';
import { evaluate } from '../../parser';
import { allTemplates, registerAllTemplates } from './index';
import { createSeededRandom, randomSeedString } from './seeded-rng';
import { narrow, TemplateEngine, type TemplateParams, templateEngine } from './template-engine';

beforeAll(() => {
  registerAllTemplates();
});

const templateIds = allTemplates.map((t) => t.id);
const SWEEP_SEEDS = Array.from({ length: 100 }, (_, i) => `sweep-${i}`);

describe('seeded-rng', () => {
  it('produces an identical sequence for the same seed', () => {
    const a = createSeededRandom('seed-1');
    const b = createSeededRandom('seed-1');
    const seqA = Array.from({ length: 50 }, () => a());
    const seqB = Array.from({ length: 50 }, () => b());
    expect(seqA).toEqual(seqB);
  });

  it('produces different sequences for different seeds', () => {
    const a = Array.from({ length: 10 }, createSeededRandom('a'));
    const b = Array.from({ length: 10 }, createSeededRandom('b'));
    expect(a).not.toEqual(b);
  });

  it('yields values in [0, 1)', () => {
    const rng = createSeededRandom('range-check');
    for (let i = 0; i < 1000; i++) {
      const v = rng();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('mints seed strings from the CSPRNG with the expected shape', () => {
    const seed = randomSeedString();
    expect(seed).toMatch(/^[a-z2-9]{8}$/);
    expect(randomSeedString(16)).toHaveLength(16);
    // Two mints are (overwhelmingly) distinct
    expect(randomSeedString()).not.toBe(randomSeedString());
  });
});

describe('deterministic generation', () => {
  it.each(templateIds)('%s: same seed → identical instance', (id) => {
    const first = templateEngine.generate(id, 'seed-1');
    const second = templateEngine.generate(id, 'seed-1');
    expect(second.statement).toEqual(first.statement);
    expect(second.parameters).toEqual(first.parameters);
    expect(second.hints).toEqual(first.hints);
    expect(second.solution).toEqual(first.solution);
    expect(second.graded).toEqual(first.graded);
    expect(second.seed).toBe('seed-1');
  });

  it.each(templateIds)('%s: different seeds vary the parameters', (id) => {
    const base = templateEngine.generate(id, 'vary-0');
    const anyDiffers = ['vary-1', 'vary-2', 'vary-3', 'vary-4', 'vary-5'].some(
      (seed) =>
        JSON.stringify(templateEngine.generate(id, seed).parameters) !==
        JSON.stringify(base.parameters),
    );
    expect(anyDiffers).toBe(true);
  });

  it('round-trips the seed stored on the instance', () => {
    const instance = templateEngine.generate('quadratic-equation-basic', 'url-seed');
    const reproduced = templateEngine.generate('quadratic-equation-basic', instance.seed);
    expect(reproduced.statement).toBe(instance.statement);
    expect(reproduced.parameters).toEqual(instance.parameters);
  });

  it('accepts numeric seeds by stringifying them', () => {
    const a = templateEngine.generate('linear-equation-basic', 42);
    const b = templateEngine.generate('linear-equation-basic', '42');
    expect(a.parameters).toEqual(b.parameters);
    expect(a.seed).toBe('42');
  });

  it('generateBatch derives reproducible per-item seeds', () => {
    const batchA = templateEngine.generateBatch('linear-equation-basic', 5, 'batch');
    const batchB = templateEngine.generateBatch('linear-equation-basic', 5, 'batch');
    expect(batchA.map((p) => p.parameters)).toEqual(batchB.map((p) => p.parameters));
    expect(batchA[0]!.seed).toBe('batch:0');

    // Default baseSeed is the template id
    const defaulted = templateEngine.generateBatch('linear-equation-basic', 2);
    expect(defaulted[1]!.seed).toBe('linear-equation-basic:1');
  });
});

describe('constraint satisfaction (100-seed sweep)', () => {
  it.each(SWEEP_SEEDS)('quadratic discriminant ≥ 0 (%s)', (seed) => {
    const { parameters } = templateEngine.generate('quadratic-equation-basic', seed);
    const { a, b, c } = narrow<{ a: number; b: number; c: number }>(parameters);
    expect(b * b - 4 * a * c).toBeGreaterThanOrEqual(0);
  });

  it.each(SWEEP_SEEDS)('2x2 system determinant ≠ 0 (%s)', (seed) => {
    const { parameters } = templateEngine.generate('system-linear-2x2', seed);
    const { a1, b1, a2, b2 } = narrow<{ a1: number; b1: number; a2: number; b2: number }>(
      parameters,
    );
    expect(a1 * b2 - a2 * b1).not.toBe(0);
  });

  it.each(SWEEP_SEEDS)('factorization has an integer factor pair (%s)', (seed) => {
    const { parameters } = templateEngine.generate('polynomial-factorization', seed);
    const { b, c } = narrow<{ b: number; c: number }>(parameters);
    let found = false;
    for (let i = -20; i <= 20 && !found; i++) {
      if (i !== 0 && c % i === 0 && i + c / i === b) found = true;
    }
    expect(found).toBe(true);
  });

  it.each(SWEEP_SEEDS)('combinations/permutations keep r ≤ n (%s)', (seed) => {
    for (const id of ['combinations-basic', 'permutations-basic']) {
      const { parameters } = templateEngine.generate(id, seed);
      const { n, r } = narrow<{ n: number; r: number }>(parameters);
      expect(r).toBeLessThanOrEqual(n);
    }
  });

  const statementSeeds = SWEEP_SEEDS.slice(0, 10);
  it.each(templateIds)('%s: no unsubstituted placeholders remain', (id) => {
    for (const seed of statementSeeds) {
      const { statement } = templateEngine.generate(id, seed);
      expect(statement).not.toContain('{{');
    }
  });
});

describe('graded answers stay exact (solver back-substitution)', () => {
  /** Original-equation builders: LHS/RHS as parseable strings per template. */
  const originalEquations: Record<
    string,
    (params: Record<string, number>) => { lhs: string; rhs: string }
  > = {
    'linear-equation-basic': ({ a, b, c }) => ({ lhs: `${a}*x + ${b}`, rhs: `${c}` }),
    'quadratic-equation-basic': ({ a, b, c }) => ({
      lhs: `${a}*x^2 + ${b}*x + ${c}`,
      rhs: '0',
    }),
    'absolute-value-equation': ({ a, b }) => ({ lhs: `abs(x + ${a})`, rhs: `${b}` }),
    'radical-equation-square': ({ a, b }) => ({ lhs: `sqrt(x + ${a})`, rhs: `${b}` }),
  };

  const solutionTemplateIds = Object.keys(originalEquations);
  const exactnessSeeds = SWEEP_SEEDS.slice(0, 25);

  it.each(solutionTemplateIds)('%s: every graded root satisfies the ORIGINAL equation', (id) => {
    for (const seed of exactnessSeeds) {
      const instance = templateEngine.generate(id, seed);
      expect(instance.graded, `graded missing for ${id} @ ${seed}`).toBeDefined();
      const graded = instance.graded!;
      expect(graded.kind).toBe('solutions');
      if (graded.kind !== 'solutions') continue;
      expect(graded.values.length).toBeGreaterThan(0);

      const numericParams: Record<string, number> = {};
      for (const [k, v] of Object.entries(instance.parameters)) {
        if (typeof v === 'number') numericParams[k] = v;
      }
      const { lhs, rhs } = originalEquations[id]!(numericParams);

      for (const value of graded.values) {
        const left = evaluate(lhs, { variables: { x: value }, mode: 'approximate' });
        const right = evaluate(rhs, { variables: { x: value }, mode: 'approximate' });
        expect(left.success && right.success).toBe(true);
        if (left.success && right.success) {
          expect(Math.abs(Number(left.value) - Number(right.value))).toBeLessThan(1e-6);
        }
      }
    }
  });

  it('system-linear-2x2: graded assignments satisfy both equations', () => {
    for (const seed of exactnessSeeds) {
      const instance = templateEngine.generate('system-linear-2x2', seed);
      const graded = instance.graded;
      expect(graded?.kind).toBe('assignments');
      if (graded?.kind !== 'assignments') continue;
      const { a1, b1, c1, a2, b2, c2 } = narrow<{
        a1: number;
        b1: number;
        c1: number;
        a2: number;
        b2: number;
        c2: number;
      }>(instance.parameters);
      const [x, y] = graded.values;
      expect(graded.variables).toEqual(['x', 'y']);
      expect(Math.abs(a1 * x! + b1 * y! - c1)).toBeLessThan(1e-9);
      expect(Math.abs(a2 * x! + b2 * y! - c2)).toBeLessThan(1e-9);
    }
  });

  it('number-kind graded values match the template arithmetic', () => {
    for (const seed of exactnessSeeds) {
      const limit = templateEngine.generate('limit-basic', seed);
      const lp = narrow<{ a: number; b: number; c: number }>(limit.parameters);
      expect(limit.graded).toEqual({ kind: 'number', value: lp.b * lp.a + lp.c });

      const probability = templateEngine.generate('probability-basic', seed);
      const pp = narrow<{ red: number; blue: number }>(probability.parameters);
      expect(probability.graded).toEqual({
        kind: 'number',
        value: pp.red / (pp.red + pp.blue),
        tolerance: 1e-3,
      });

      const modular = templateEngine.generate('modular-arithmetic-basic', seed);
      const mp = narrow<{ a: number; m: number }>(modular.parameters);
      expect(modular.graded).toEqual({ kind: 'number', value: mp.a % mp.m });
    }
  });

  it('probability-basic grades the 3-decimal value its own displayed solution shows', () => {
    // Seed 't0' generates red=8, blue=6 → 8/14 = 0.5714285714..., which the
    // template's own solution displays rounded as "≈ 0.571" — that exact
    // displayed value must grade as correct (the default 1e-6 tolerance
    // would otherwise reject it; see the 1e-3 tolerance added above).
    const instance = templateEngine.generate('probability-basic', 't0');
    const { red, blue } = narrow<{ red: number; blue: number }>(instance.parameters);
    expect(red).toBe(8);
    expect(blue).toBe(6);
    expect(instance.solution.answer).toContain('0.571');
    expect(instance.graded).toBeDefined();
    expect(checkGradedAnswer('0.571', instance.graded!).correct).toBe(true);
  });

  it('expression-kind canonical strings are parseable', () => {
    const expressionTemplates = allTemplates.filter((t) => t.canonical);
    for (const template of expressionTemplates) {
      for (const seed of exactnessSeeds.slice(0, 5)) {
        const instance = templateEngine.generate(template.id, seed);
        if (instance.graded?.kind !== 'expression') continue;
        const result = evaluate(instance.graded.expression, {
          variables: { x: 1.2345 },
          mode: 'approximate',
        });
        expect(result.success, `${template.id} canonical failed to evaluate`).toBe(true);
      }
    }
  });

  it('every built-in template declares a machine-gradable answer', () => {
    for (const template of allTemplates) {
      expect(template.canonical, template.id).toBeDefined();
      expect(templateEngine.generate(template.id, 'graded').graded, template.id).toBeDefined();
    }
  });

  it('linear-inequality grades the flipped relation and exact bound', () => {
    for (const seed of exactnessSeeds) {
      const instance = templateEngine.generate('linear-inequality', seed);
      const { a, b, c, op } = narrow<{ a: number; b: number; c: number; op: string }>(
        instance.parameters,
      );
      const ascii: Record<string, string> = { '<': '<', '>': '>', '\\leq': '<=', '\\geq': '>=' };
      const flip: Record<string, string> = { '<': '>', '>': '<', '<=': '>=', '>=': '<=' };
      const stated = ascii[op] ?? '';
      expect(instance.graded).toEqual({
        kind: 'inequality',
        variable: 'x',
        op: a > 0 ? stated : flip[stated],
        bound: (c - b) / a,
      });
    }
  });

  it('prime-factorization grades the prime powers whose product is n', () => {
    for (const seed of exactnessSeeds) {
      const instance = templateEngine.generate('prime-factorization', seed);
      const n = Number(instance.parameters['n']);
      const graded = instance.graded;
      expect(graded?.kind).toBe('factorization');
      if (graded?.kind !== 'factorization') continue;
      expect(graded.factors.reduce((acc, [p, e]) => acc * p ** e, 1)).toBe(n);
    }
  });
});

describe('worked solutions are mathematically right', () => {
  const solve = (id: string, params: TemplateParams) => {
    const template = allTemplates.find((t) => t.id === id);
    if (!template) throw new Error(`no template ${id}`);
    return template.solution(params);
  };

  it('rational-simplification: a proportional numerator simplifies to the constant ratio', () => {
    // (2x + 4)/(x + 2) = 2 because 2·2 = 4·1 (a·d = b·c)
    const integer = solve('rational-simplification', { a: 2, b: 4, c: 1, d: 2 });
    expect(integer.answer).toBe('2');
    expect(integer.steps.map((s) => s.description)).not.toContain('Already in simplest form');

    // (2x + 3)/(4x + 6) = 1/2, a non-integer ratio, reduced
    const fraction = solve('rational-simplification', { a: 2, b: 3, c: 4, d: 6 });
    expect(fraction.answer).toBe('\\frac{1}{2}');
  });

  it.each(SWEEP_SEEDS)('rational-simplification: answer equals the original (%s)', (seed) => {
    const instance = templateEngine.generate('rational-simplification', seed);
    const { a, b, c, d } = narrow<{ a: number; b: number; c: number; d: number }>(
      instance.parameters,
    );
    const answer = instance.solution.answer
      .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/, '($1)/($2)')
      .replaceAll(/(\d)x/g, '$1*x');
    for (const x of [0.37, 1.9, 7.25]) {
      const value = evaluate(answer, { variables: { x }, mode: 'approximate' });
      expect(value.success, `${answer} failed to evaluate`).toBe(true);
      if (value.success) {
        expect(Number(value.value)).toBeCloseTo((a * x + b) / (c * x + d), 9);
      }
    }
    if (a * d === b * c) expect(instance.solution.answer).not.toContain('x');
  });

  it.each(SWEEP_SEEDS)(
    'linear-inequality: the answer has the original solution set (%s)',
    (seed) => {
      const instance = templateEngine.generate('linear-inequality', seed);
      const { a, b, c, op } = narrow<{ a: number; b: number; c: number; op: string }>(
        instance.parameters,
      );
      expect(a).not.toBe(0);
      const holds = (lhs: number, rel: string, rhs: number) =>
        ({ '<': lhs < rhs, '>': lhs > rhs, '\\leq': lhs <= rhs, '\\geq': lhs >= rhs })[rel];
      const match = /^x (<|>|\\leq|\\geq) (.+)$/.exec(instance.solution.answer);
      expect(match, instance.solution.answer).not.toBeNull();
      const [, rel, bound] = match!;
      const boundary = (c - b) / a;
      // The bound prints as an integer or a reduced \frac, never a float
      const exact = /^(-?)\\frac\{(\d+)\}\{(\d+)\}$/.exec(bound!);
      const value = exact
        ? (exact[1] === '-' ? -1 : 1) * (Number(exact[2]) / Number(exact[3]))
        : Number(bound);
      expect(bound).toMatch(/^-?(?:\d+|\\frac\{\d+\}\{\d+\})$/);
      expect(value).toBeCloseTo(boundary, 9);
      for (const t of [boundary - 1, boundary - 1e-3, boundary, boundary + 1e-3, boundary + 1]) {
        expect(holds(t, rel!, boundary)).toBe(holds(a * t + b, op, c));
      }
    },
  );

  it('linear-inequality draws negative coefficients, so sign flipping is practiced', () => {
    const negatives = SWEEP_SEEDS.filter(
      (seed) => Number(templateEngine.generate('linear-inequality', seed).parameters['a']) < 0,
    );
    expect(negatives.length).toBeGreaterThan(0);
    const instance = templateEngine.generate('linear-inequality', negatives[0]!);
    expect(instance.hints).toContain('When dividing by a negative, flip the inequality sign!');
  });

  it.each(SWEEP_SEEDS)('prime-factorization: ascending primes whose product is n (%s)', (seed) => {
    const instance = templateEngine.generate('prime-factorization', seed);
    const n = Number(instance.parameters['n']);
    const factors = instance.solution.answer.split(' \\cdot ').map((term) => {
      const [p, e = '1'] = term.split('^');
      return [Number(p), Number(e)] as const;
    });
    const isPrime = (p: number) => {
      for (let d = 2; d * d <= p; d++) if (p % d === 0) return false;
      return p > 1;
    };
    const primes = factors.map(([p]) => p);
    expect(primes.every(isPrime)).toBe(true);
    expect(primes).toEqual(primes.toSorted((x, y) => x - y));
    expect(factors.reduce((acc, [p, e]) => acc * p ** e, 1)).toBe(n);
  });

  it('combinations and permutations match Pascal’s rule and falling factorials', () => {
    // C(n, r) from Pascal's rule, an independent construction
    const pascal: number[][] = [[1]];
    for (let n = 1; n <= 10; n++) {
      const prev = pascal[n - 1]!;
      pascal.push(Array.from({ length: n + 1 }, (_, r) => (prev[r - 1] ?? 0) + (prev[r] ?? 0)));
    }
    for (let n = 5; n <= 10; n++) {
      for (let r = 2; r <= 5; r++) {
        expect(solve('combinations-basic', { n, r }).answer).toBe(
          `C(${n}, ${r}) = ${pascal[n]![r]}`,
        );
        let falling = 1;
        for (let k = 0; k < r; k++) falling *= n - k;
        expect(solve('permutations-basic', { n, r }).answer).toBe(`P(${n}, ${r}) = ${falling}`);
      }
    }
    // Published values: C(10, 3) = 120, P(10, 3) = 720
    expect(solve('combinations-basic', { n: 10, r: 3 }).answer).toBe('C(10, 3) = 120');
    expect(solve('permutations-basic', { n: 10, r: 3 }).answer).toBe('P(10, 3) = 720');
  });

  it('combinations-basic flags a permutation count as the order-matters mistake', () => {
    const [template] = allTemplates.filter((t) => t.id === 'combinations-basic');
    const mistake = template!.commonMistakes[0]!({ n: 10, r: 3 }, '720');
    expect(mistake?.explanation).toBe('You calculated permutations instead of combinations');
  });

  it.each(SWEEP_SEEDS)('distance-formula never draws two identical points (%s)', (seed) => {
    const { x1, y1, x2, y2 } = narrow<{ x1: number; y1: number; x2: number; y2: number }>(
      templateEngine.generate('distance-formula', seed).parameters,
    );
    expect(x1 === x2 && y1 === y2).toBe(false);
  });

  it('probability-basic reduces the fraction and shows a decimal only when it does not terminate', () => {
    expect(solve('probability-basic', { red: 5, blue: 5 }).answer).toBe(
      'P(\\text{red}) = \\frac{1}{2}',
    );
    expect(solve('probability-basic', { red: 1, blue: 7 }).answer).toBe(
      'P(\\text{red}) = \\frac{1}{8}',
    );
    expect(solve('probability-basic', { red: 8, blue: 6 }).answer).toBe(
      'P(\\text{red}) = \\frac{4}{7} \\approx 0.571',
    );
  });
});

describe('generated text is fully substituted (50-seed sweep)', () => {
  const textSeeds = SWEEP_SEEDS.slice(0, 50);
  it.each(templateIds)('%s: no {{ in statement, answer, steps or hints', (id) => {
    for (const seed of textSeeds) {
      const instance = templateEngine.generate(id, seed);
      const texts = [
        instance.statement,
        instance.solution.answer,
        ...(instance.solution.alternatives ?? []),
        ...instance.solution.steps.flatMap((s) => [
          s.description,
          s.expression,
          s.explanation ?? '',
        ]),
        ...instance.hints,
      ];
      for (const text of texts) expect(text, `${id} @ ${seed}`).not.toContain('{{');
    }
  });

  // Textbook number display: no "+ -5" or "- -5", no unit coefficient
  // ("1x", "1\pi", "1(…)"), no "^{1}", no raw float such as 0.3333333333333333
  const UNTEXTBOOK = [
    /[+-] -\d/,
    /(?<![\d.\w{])1(?=[a-z(]|\\pi)/,
    /\^\{1\}/,
    /\d\.\d{4,}/,
    /(?:Subtract|Add) -\d/,
  ];
  it.each(templateIds)('%s: numbers print in textbook form', (id) => {
    for (const seed of textSeeds) {
      const instance = templateEngine.generate(id, seed);
      const texts = [
        instance.statement,
        instance.solution.answer,
        ...instance.solution.steps.flatMap((s) => [
          s.description,
          s.expression,
          s.explanation ?? '',
        ]),
        ...instance.hints,
      ];
      for (const text of texts) {
        for (const pattern of UNTEXTBOOK) {
          expect(text, `${id} @ ${seed}: ${pattern}`).not.toMatch(pattern);
        }
      }
    }
  });
});

describe('solutions graded answers follow the solver result kind', () => {
  const engineFor = (equation: string): TemplateEngine => {
    const engine = new TemplateEngine();
    engine.register({
      id: 'solutions-kind',
      category: 'algebra',
      difficulty: 1,
      template: equation,
      parameters: [],
      solution: () => ({ answer: '', steps: [] }),
      hints: [],
      commonMistakes: [],
      canonical: () => ({ kind: 'solutions', equation, variable: 'x' }),
    });
    return engine;
  };

  it('grades the real roots of a root set: x^2 - 1 = 0 gives -1 and 1', () => {
    const graded = engineFor('x^2 - 1 = 0').generate('solutions-kind', 'seed').graded;
    expect(graded?.kind).toBe('solutions');
    if (graded?.kind !== 'solutions') return;
    expect([...graded.values].sort((a, b) => a - b)).toEqual([-1, 1]);
  });

  it.each([
    ['0*x = 0', 'all reals'],
    ['0*x = 1', 'no solution'],
  ])('attaches no graded answer to %s (%s)', (equation) => {
    expect(engineFor(equation).generate('solutions-kind', 'seed').graded).toBeUndefined();
  });
});
