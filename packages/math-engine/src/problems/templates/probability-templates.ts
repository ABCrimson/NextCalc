/**
 * Probability Problem Templates
 *
 * Templates for generating probability problems:
 * - Basic probability
 * - Combinatorics (permutations, combinations)
 */

import { gcd } from '../../number-theory';
import { createTemplate, narrow, type ProblemTemplate } from './template-engine';

/**
 * Basic probability
 */
export const basicProbabilityTemplate = createTemplate({
  id: 'probability-basic',
  category: 'probability',
  subcategory: 'basic-probability',
  difficulty: 1,
  template:
    'A bag contains {{red}} red balls and {{blue}} blue balls. What is the probability of drawing a red ball?',
  parameters: [
    { name: 'red', type: 'integer', min: 1, max: 10 },
    { name: 'blue', type: 'integer', min: 1, max: 10 },
  ],
  solution: (params) => {
    const { red, blue } = narrow<{ red: number; blue: number }>(params);
    const total = red + blue;
    const g = gcd(red, total);
    const reduced = `\\frac{${red / g}}{${total / g}}`;
    // A decimal that terminates within 3 places adds nothing to the exact
    // fraction; any other value is shown rounded to 3 places.
    const approx = 1000 % (total / g) === 0 ? '' : ` \\approx ${(red / total).toFixed(3)}`;

    return {
      answer: `P(\\text{red}) = ${reduced}${approx}`,
      steps: [
        {
          description: 'Count favorable outcomes',
          expression: `${red} \\text{ red balls}`,
        },
        {
          description: 'Count total outcomes',
          expression: `${total} \\text{ total balls}`,
        },
        {
          description: 'Calculate probability',
          expression: `P(\\text{red}) = \\frac{${red}}{${total}}${g > 1 ? ` = ${reduced}` : ''}`,
        },
      ],
    };
  },
  hints: [
    () => 'Probability = favorable outcomes / total outcomes',
    (params) => `Favorable: ${Number(params['red'])} red balls`,
    (params) => `Total: ${Number(params['red']) + Number(params['blue'])} balls`,
  ],
  commonMistakes: [],
  tags: ['probability', 'basic'],
  prerequisites: ['fractions', 'counting'],
  learningObjectives: ['Calculate basic probability'],
  canonical: (params) => {
    const { red, blue } = narrow<{ red: number; blue: number }>(params);
    // The displayed solution rounds a non-terminating probability to 3
    // decimals (see `answer` above) — match geometry-templates.ts's
    // pattern and widen the tolerance so that displayed value grades as
    // correct.
    return { kind: 'number', value: red / (red + blue), tolerance: 1e-3 };
  },
});

/**
 * Combinations
 */
export const combinationsTemplate = createTemplate({
  id: 'combinations-basic',
  category: 'probability',
  subcategory: 'combinatorics',
  difficulty: 2,
  template: 'How many ways can you choose {{r}} items from {{n}} items?',
  parameters: [
    { name: 'n', type: 'integer', min: 5, max: 10 },
    {
      name: 'r',
      type: 'integer',
      min: 2,
      max: 5,
      constraint: (r, params) => {
        return r <= (params['n'] ?? 0);
      },
    },
  ],
  solution: (params) => {
    const { n, r } = narrow<{ n: number; r: number }>(params);
    const result = String(combinations(n, r));

    return {
      answer: `C(${n}, ${r}) = ${result}`,
      steps: [
        {
          description: 'Apply combination formula',
          expression: `C(n, r) = \\frac{n!}{r!(n-r)!}`,
        },
        {
          description: 'Substitute values',
          expression: `C(${n}, ${r}) = \\frac{${n}!}{${r}! \\cdot ${n - r}!}`,
        },
        {
          description: 'Calculate',
          expression: `C(${n}, ${r}) = ${result}`,
        },
      ],
    };
  },
  hints: [
    () => 'Use the combination formula: $C(n,r) = \\frac{n!}{r!(n-r)!}$',
    () => 'Order does not matter for combinations',
  ],
  commonMistakes: [
    (params, answer) => {
      const p = narrow<{ n: number; r: number }>(params);
      const permResult = String(permutations(p.n, p.r));
      if (answer === permResult) {
        return {
          incorrectAnswer: permResult,
          explanation: 'You calculated permutations instead of combinations',
          correction: "Combinations divide by r! because order doesn't matter",
        };
      }
      return null;
    },
  ],
  tags: ['combinations', 'combinatorics'],
  prerequisites: ['factorials'],
  learningObjectives: ['Calculate combinations'],
  canonical: (params) => {
    const { n, r } = narrow<{ n: number; r: number }>(params);
    return { kind: 'number', value: Number(combinations(n, r)) };
  },
});

/**
 * Permutations
 */
export const permutationsTemplate = createTemplate({
  id: 'permutations-basic',
  category: 'probability',
  subcategory: 'combinatorics',
  difficulty: 2,
  template: 'How many ways can you arrange {{r}} items from {{n}} items?',
  parameters: [
    { name: 'n', type: 'integer', min: 5, max: 10 },
    {
      name: 'r',
      type: 'integer',
      min: 2,
      max: 5,
      constraint: (r, params) => {
        return r <= (params['n'] ?? 0);
      },
    },
  ],
  solution: (params) => {
    const { n, r } = narrow<{ n: number; r: number }>(params);
    const result = String(permutations(n, r));

    return {
      answer: `P(${n}, ${r}) = ${result}`,
      steps: [
        {
          description: 'Apply permutation formula',
          expression: `P(n, r) = \\frac{n!}{(n-r)!}`,
        },
        {
          description: 'Substitute values',
          expression: `P(${n}, ${r}) = \\frac{${n}!}{${n - r}!}`,
        },
        {
          description: 'Calculate',
          expression: `P(${n}, ${r}) = ${result}`,
        },
      ],
    };
  },
  hints: [
    () => 'Use the permutation formula: $P(n,r) = \\frac{n!}{(n-r)!}$',
    () => 'Order matters for permutations',
  ],
  commonMistakes: [],
  tags: ['permutations', 'combinatorics'],
  prerequisites: ['factorials'],
  learningObjectives: ['Calculate permutations'],
  canonical: (params) => {
    const { n, r } = narrow<{ n: number; r: number }>(params);
    return { kind: 'number', value: Number(permutations(n, r)) };
  },
});

/**
 * C(n, r), exact in BigInt by the multiplicative formula: after step i the
 * running value is C(n - k + i, i), so every division is exact.
 */
function combinations(n: number, r: number): bigint {
  const k = Math.min(r, n - r);
  let result = 1n;
  for (let i = 1; i <= k; i++) {
    result = (result * BigInt(n - k + i)) / BigInt(i);
  }
  return result;
}

/**
 * P(n, r) = n·(n-1)···(n-r+1), the falling factorial, exact in BigInt.
 */
function permutations(n: number, r: number): bigint {
  let result = 1n;
  for (let i = 0; i < r; i++) {
    result *= BigInt(n - i);
  }
  return result;
}

/**
 * Export all probability templates
 */
export const probabilityTemplates: ProblemTemplate[] = [
  basicProbabilityTemplate,
  combinationsTemplate,
  permutationsTemplate,
];
