/**
 * Template engine: parameter generation bounds, mistake diagnosis against a
 * real student answer, self-consistency of every template's displayed and
 * graded answers, and the constant-of-integration grading signal.
 */

import { describe, expect, it } from 'vitest';
import { checkGradedAnswer } from '../../equivalence/equivalence';
import { derivativePowerRuleTemplate, integralPowerRuleTemplate } from './calculus-templates';
import { allTemplates, createDefaultTemplateEngine } from './index';
import { createSeededRandom } from './seeded-rng';
import { createTemplate, type GradedAnswer, TemplateEngine } from './template-engine';

function makeTemplate(
  constraint: (value: number, params: Record<string, number>) => boolean,
  type: 'integer' | 'choice' = 'integer',
) {
  return createTemplate({
    id: 'constrained',
    category: 'test',
    difficulty: 1,
    template: '{{a}}',
    parameters: [
      type === 'choice'
        ? { name: 'a', type: 'choice', choices: ['p', 'q'], constraint }
        : { name: 'a', type: 'integer', min: 1, max: 9, constraint },
    ],
    solution: () => ({ answer: '', steps: [] }),
    hints: [],
    commonMistakes: [],
  });
}

describe('TemplateEngine parameter generation', () => {
  it('accepts a value that first satisfies the constraint on the 100th attempt', () => {
    let calls = 0;
    const engine = new TemplateEngine();
    engine.register(makeTemplate(() => ++calls === 100));
    expect(() => engine.generate('constrained', 'seed')).not.toThrow();
    expect(calls).toBe(100);
  });

  it('throws when no attempt satisfies the constraint', () => {
    const engine = new TemplateEngine();
    engine.register(makeTemplate(() => false));
    expect(() => engine.generate('constrained', 'seed')).toThrow(
      /Could not generate valid value for parameter a/,
    );
  });

  it('never passes a non-numeric value to a numeric constraint', () => {
    const seen: unknown[] = [];
    const engine = new TemplateEngine();
    engine.register(
      makeTemplate((value) => {
        seen.push(value);
        return true;
      }, 'choice'),
    );
    expect(() => engine.generate('constrained', 'seed')).toThrow(TypeError);
    expect(seen).toEqual([]);
  });
});

describe('TemplateEngine.diagnose', () => {
  const engine = new TemplateEngine();
  engine.register(integralPowerRuleTemplate);

  it('does not attach mistakes computed from an empty answer at generation', () => {
    const instance = engine.generate('integral-power-rule', 'seed-1');
    expect(instance).not.toHaveProperty('commonMistakes');
  });

  it('runs the detectors against the real answer for the seeded parameters', () => {
    const missingC = engine.diagnose('integral-power-rule', 'seed-1', '(1/2)*x^2 + 1');
    expect(missingC).toHaveLength(1);
    expect(missingC[0]?.incorrectAnswer).toBe('(1/2)*x^2 + 1');
    expect(missingC[0]?.explanation).toMatch(/constant of integration/);

    expect(engine.diagnose('integral-power-rule', 'seed-1', 'x^2 + C')).toEqual([]);
  });

  it('throws for an unknown template id', () => {
    expect(() => engine.diagnose('missing', 'seed', 'x')).toThrow(/Template missing not found/);
  });
});

/** A wrong answer built from the key: every kind moves one value or relation. */
function perturbedAnswers(graded: GradedAnswer): string[] {
  switch (graded.kind) {
    case 'solutions':
      return graded.values.length === 0
        ? ['0']
        : [graded.values.map((v, i) => (i === 0 ? v + 1 : v)).join(', ')];
    case 'number':
      return [`${graded.value + 1 + Math.abs(graded.value) * 0.1}`];
    case 'assignments':
      return [
        graded.variables
          .map((name, i) => `${name} = ${(graded.values[i] ?? 0) + (i === 0 ? 1 : 0)}`)
          .join(', '),
      ];
    case 'expression':
      return [`(${graded.expression}) + 1`];
    case 'inequality': {
      const flipped = { '<': '>=', '<=': '>', '>': '<=', '>=': '<' }[graded.op];
      return [
        `${graded.variable} ${flipped} ${graded.bound}`,
        `${graded.variable} ${graded.op} ${graded.bound + 1}`,
      ];
    }
    case 'factorization':
      return [
        graded.factors.map(([p, e], i) => `${p}^${i === 0 ? e + 1 : e}`).join(' * '),
        `${graded.factors.reduce((acc, [p, e]) => acc * p ** e, 1)}`.concat(' * 1'),
      ];
    default: {
      const unhandled: never = graded;
      throw new TypeError(`no perturbation for ${JSON.stringify(unhandled)}`);
    }
  }
}

describe('every template grades its own displayed answer (50 seeded seeds)', () => {
  const engine = createDefaultTemplateEngine();
  const rng = createSeededRandom('grading-sweep');
  const seeds = Array.from({ length: 50 }, () => Math.floor(rng() * 2 ** 32).toString(36));
  const gradable = allTemplates.filter((template) => template.canonical);

  it('covers every built-in template', () => {
    expect(gradable.map((t) => t.id)).toEqual(allTemplates.map((t) => t.id));
  });

  it.each(gradable.map((t) => t.id))(
    '%s: displayed answer passes, perturbed answers fail',
    (id) => {
      for (const seed of seeds) {
        const instance = engine.generate(id, seed);
        const graded = instance.graded;
        expect(graded, `${id} @ ${seed}`).toBeDefined();
        if (!graded) continue;
        const label = `${id} @ ${seed}: ${instance.solution.answer}`;
        expect(checkGradedAnswer(instance.solution.answer, graded).correct, label).toBe(true);
        for (const wrong of perturbedAnswers(graded)) {
          expect(checkGradedAnswer(wrong, graded).correct, `${label} vs ${wrong}`).toBe(false);
        }
      }
    },
  );
});

describe('constant-of-integration grading signal', () => {
  it('integral templates opt into + C stripping; derivative templates do not', () => {
    const engine = new TemplateEngine();
    engine.register(integralPowerRuleTemplate);
    const instance = engine.generate('integral-power-rule', 'seed-2');
    const graded = instance.graded;
    expect(graded?.kind).toBe('expression');
    if (graded?.kind !== 'expression') return;
    expect(graded.allowConstantOfIntegration).toBe(true);
    expect(checkGradedAnswer(`${graded.expression} + C`, graded).correct).toBe(true);

    engine.register(derivativePowerRuleTemplate);
    const derivative = engine.generate('derivative-power-rule', 'seed-2').graded;
    expect(derivative?.kind).toBe('expression');
    if (derivative?.kind !== 'expression') return;
    expect(derivative.allowConstantOfIntegration).toBeUndefined();
    expect(checkGradedAnswer(derivative.expression, derivative).correct).toBe(true);
    expect(checkGradedAnswer(`${derivative.expression} + C`, derivative).correct).toBe(false);
  });
});
