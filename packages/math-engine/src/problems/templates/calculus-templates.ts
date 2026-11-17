/**
 * Calculus Problem Templates
 *
 * Templates for generating calculus problems:
 * - Derivatives (power rule, product rule, chain rule)
 * - Integrals (indefinite and definite, power rule)
 * - Limits (direct substitution)
 */

import { fraction, fractionTerm, polynomial, power, signedTerm } from './format';
import { createTemplate, narrow, type ProblemTemplate } from './template-engine';

/** `a·x^n` in textbook form (`x`, `3x^{2}`). */
function monomial(a: number, n: number): string {
  return signedTerm(a, power('x', n), { leading: true });
}

/** `ax + b` in textbook form (`x + 3`, `2x - 1`). */
function linear(a: number, b: number): string {
  return polynomial([
    [a, 'x'],
    [b, ''],
  ]);
}

/**
 * Power rule derivative
 */
export const derivativePowerRuleTemplate = createTemplate({
  id: 'derivative-power-rule',
  category: 'calculus',
  subcategory: 'derivatives',
  difficulty: 2,
  template: (params) => {
    const { a, n } = narrow<{ a: number; n: number }>(params);
    return `Find the derivative: $f(x) = ${monomial(a, n)}$`;
  },
  parameters: [
    { name: 'a', type: 'integer', min: 1, max: 10 },
    { name: 'n', type: 'integer', min: 2, max: 6 },
  ],
  solution: (params) => {
    const { a, n } = narrow<{ a: number; n: number }>(params);
    const derivative = monomial(a * n, n - 1);

    return {
      answer: `f'(x) = ${derivative}`,
      steps: [
        {
          description: 'Apply power rule: $\\frac{d}{dx}[x^n] = nx^{n-1}$',
          expression: `f'(x) = ${a} \\cdot ${n}${power('x', n - 1)}`,
        },
        {
          description: 'Simplify',
          expression: `f'(x) = ${derivative}`,
        },
      ],
    };
  },
  hints: [
    () => 'Use the power rule: bring down the exponent and reduce by 1',
    (params) => `Multiply ${Number(params['a'])} by the exponent ${Number(params['n'])}`,
  ],
  commonMistakes: [
    (params, answer) => {
      const p = narrow<{ a: number; n: number }>(params);
      const wrong = `${p.a}x^{${p.n - 1}}`;
      if (answer.includes(wrong)) {
        return {
          incorrectAnswer: wrong,
          explanation: 'You forgot to multiply by the exponent',
          correction: 'Remember: $\\frac{d}{dx}[ax^n] = a \\cdot n \\cdot x^{n-1}$',
        };
      }
      return null;
    },
  ],
  tags: ['derivatives', 'power-rule', 'calculus'],
  prerequisites: ['exponents', 'functions'],
  learningObjectives: ['Apply power rule for derivatives'],
  canonical: (params) => {
    const { a, n } = narrow<{ a: number; n: number }>(params);
    return { kind: 'expression', expression: `${a * n}*x^${n - 1}`, variable: 'x' };
  },
});

/**
 * Product rule derivative
 */
export const derivativeProductRuleTemplate = createTemplate({
  id: 'derivative-product-rule',
  category: 'calculus',
  subcategory: 'derivatives',
  difficulty: 3,
  template: (params) => {
    const { a, b, c, d } = narrow<{ a: number; b: number; c: number; d: number }>(params);
    return `Find the derivative: $f(x) = (${linear(a, b)})(${linear(c, d)})$`;
  },
  parameters: [
    { name: 'a', type: 'integer', min: 1, max: 5 },
    { name: 'b', type: 'integer', min: 1, max: 10 },
    { name: 'c', type: 'integer', min: 1, max: 5 },
    { name: 'd', type: 'integer', min: 1, max: 10 },
  ],
  solution: (params) => {
    const { a, b, c, d } = narrow<{ a: number; b: number; c: number; d: number }>(params);
    const u = linear(a, b);
    const v = linear(c, d);
    const productRule = `${signedTerm(a, `(${v})`, { leading: true })} ${signedTerm(c, `(${u})`)}`;

    return {
      answer: `f'(x) = ${productRule}`,
      steps: [
        {
          description: "Apply product rule: $(uv)' = u'v + uv'$",
          expression: `f'(x) = (${u})' \\cdot (${v}) + (${u}) \\cdot (${v})'`,
        },
        {
          description: 'Find derivatives',
          expression: `f'(x) = ${productRule}`,
        },
        {
          description: 'Expand and simplify',
          expression: `f'(x) = ${linear(2 * a * c, a * d + b * c)}`,
        },
      ],
    };
  },
  hints: [
    () => "Use the product rule: $(uv)' = u'v + uv'$",
    () => 'Take the derivative of each factor separately',
  ],
  commonMistakes: [],
  tags: ['derivatives', 'product-rule'],
  prerequisites: ['derivatives', 'power-rule'],
  learningObjectives: ['Apply product rule'],
  canonical: (params) => {
    const { a, b, c, d } = narrow<{ a: number; b: number; c: number; d: number }>(params);
    // d/dx[(ax + b)(cx + d)] = 2ac·x + (ad + bc)
    return {
      kind: 'expression',
      expression: `${2 * a * c}*x + ${a * d + b * c}`,
      variable: 'x',
    };
  },
});

/**
 * Chain rule derivative
 */
export const derivativeChainRuleTemplate = createTemplate({
  id: 'derivative-chain-rule',
  category: 'calculus',
  subcategory: 'derivatives',
  difficulty: 3,
  template: (params) => {
    const { a, b, n } = narrow<{ a: number; b: number; n: number }>(params);
    return `Find the derivative: $f(x) = ${power(`(${linear(a, b)})`, n)}$`;
  },
  parameters: [
    { name: 'a', type: 'integer', min: 1, max: 5 },
    { name: 'b', type: 'integer', min: 1, max: 10 },
    { name: 'n', type: 'integer', min: 2, max: 4 },
  ],
  solution: (params) => {
    const { a, b, n } = narrow<{ a: number; b: number; n: number }>(params);
    const inner = power(`(${linear(a, b)})`, n - 1);
    const derivative = `${n * a}${inner}`;

    return {
      answer: `f'(x) = ${derivative}`,
      steps: [
        {
          description: "Apply chain rule: $(f(g(x)))' = f'(g(x)) \\cdot g'(x)$",
          expression: `f'(x) = ${n}${inner} \\cdot ${a}`,
        },
        {
          description: 'Simplify',
          expression: `f'(x) = ${derivative}`,
        },
      ],
    };
  },
  hints: [
    () => 'Use the chain rule for composite functions',
    () => 'Differentiate the outer function, then multiply by derivative of inner',
  ],
  commonMistakes: [],
  tags: ['derivatives', 'chain-rule'],
  prerequisites: ['derivatives', 'power-rule'],
  learningObjectives: ['Apply chain rule'],
  canonical: (params) => {
    const { a, b, n } = narrow<{ a: number; b: number; n: number }>(params);
    return {
      kind: 'expression',
      expression: `${n * a}*(${a}*x + ${b})^${n - 1}`,
      variable: 'x',
    };
  },
});

/**
 * Basic integration (power rule)
 */
export const integralPowerRuleTemplate = createTemplate({
  id: 'integral-power-rule',
  category: 'calculus',
  subcategory: 'integrals',
  difficulty: 2,
  template: (params) => {
    const { a, n } = narrow<{ a: number; n: number }>(params);
    return `Evaluate the integral: $\\int ${monomial(a, n)} \\, dx$`;
  },
  parameters: [
    { name: 'a', type: 'integer', min: 1, max: 10 },
    { name: 'n', type: 'integer', min: 1, max: 5 },
  ],
  solution: (params) => {
    const { a, n } = narrow<{ a: number; n: number }>(params);
    const newN = n + 1;
    const antiderivative = fractionTerm(a, newN, power('x', newN));

    return {
      answer: `${antiderivative} + C`,
      steps: [
        {
          description: 'Apply power rule for integration',
          expression: `\\int x^n \\, dx = \\frac{x^{n+1}}{n+1} + C`,
        },
        {
          description: 'Substitute values',
          expression: `${a === 1 ? '' : `${a} \\cdot `}\\frac{${power('x', newN)}}{${newN}} + C`,
        },
        {
          description: 'Simplify',
          expression: `${antiderivative} + C`,
        },
      ],
    };
  },
  hints: [
    () => 'Use the power rule: add 1 to exponent, divide by new exponent',
    () => "Don't forget the constant of integration +C",
  ],
  commonMistakes: [
    (_params, answer) => {
      if (!/\+\s*[Cc]\s*$/.test(answer.trim())) {
        return {
          incorrectAnswer: answer,
          explanation: 'Missing constant of integration',
          correction: 'Always add +C for indefinite integrals',
        };
      }
      return null;
    },
  ],
  tags: ['integrals', 'power-rule', 'antiderivatives'],
  prerequisites: ['derivatives', 'exponents'],
  learningObjectives: ['Apply power rule for integration'],
  canonical: (params) => {
    const { a, n } = narrow<{ a: number; n: number }>(params);
    // Antiderivative without +C; allowConstantOfIntegration lets the grader
    // strip a trailing "+ C" from student input before checking equivalence.
    return {
      kind: 'expression',
      expression: `(${a}/${n + 1})*x^${n + 1}`,
      variable: 'x',
      allowConstantOfIntegration: true,
    };
  },
});

/**
 * Definite integral
 */
export const definiteIntegralTemplate = createTemplate({
  id: 'definite-integral-basic',
  category: 'calculus',
  subcategory: 'integrals',
  difficulty: 3,
  template: (params) => {
    const { a, b, c, n } = narrow<{ a: number; b: number; c: number; n: number }>(params);
    return `Evaluate: $\\int_{${a}}^{${b}} ${monomial(c, n)} \\, dx$`;
  },
  parameters: [
    { name: 'a', type: 'integer', min: 0, max: 3 },
    { name: 'b', type: 'integer', min: 4, max: 10 },
    { name: 'c', type: 'integer', min: 1, max: 5 },
    { name: 'n', type: 'integer', min: 1, max: 3 },
  ],
  solution: (params) => {
    const { a, b, c, n } = narrow<{ a: number; b: number; c: number; n: number }>(params);
    const newN = n + 1;
    // Exact: F(t) = c·t^(n+1)/(n+1), every value a reduced fraction
    const upperValue = fraction(c * b ** newN, newN);
    const lowerValue = fraction(c * a ** newN, newN);
    const result = fraction(c * (b ** newN - a ** newN), newN);

    return {
      answer: result,
      steps: [
        {
          description: 'Find antiderivative',
          expression: `F(x) = ${fractionTerm(c, newN, power('x', newN))}`,
        },
        {
          description: 'Apply FTC: $F(b) - F(a)$',
          expression: `F(${b}) - F(${a}) = ${upperValue} - ${lowerValue}`,
        },
        {
          description: 'Simplify',
          expression: result,
        },
      ],
    };
  },
  hints: [
    () => 'First find the antiderivative',
    () => 'Then apply Fundamental Theorem of Calculus',
    () => 'Evaluate at upper bound minus lower bound',
  ],
  commonMistakes: [],
  tags: ['integrals', 'definite-integrals', 'ftc'],
  prerequisites: ['integrals', 'ftc'],
  learningObjectives: ['Evaluate definite integrals', 'Apply FTC'],
  canonical: (params) => {
    const { a, b, c, n } = narrow<{ a: number; b: number; c: number; n: number }>(params);
    const newN = n + 1;
    return { kind: 'number', value: (c * b ** newN) / newN - (c * a ** newN) / newN };
  },
});

/**
 * Limit evaluation
 */
export const limitBasicTemplate = createTemplate({
  id: 'limit-basic',
  category: 'calculus',
  subcategory: 'limits',
  difficulty: 2,
  template: (params) => {
    const { a, b, c } = narrow<{ a: number; b: number; c: number }>(params);
    return `Evaluate: $\\lim_{x \\to ${a}} (${linear(b, c)})$`;
  },
  parameters: [
    { name: 'a', type: 'integer', min: -5, max: 5 },
    { name: 'b', type: 'integer', min: 1, max: 5 },
    { name: 'c', type: 'integer', min: -10, max: 10 },
  ],
  solution: (params) => {
    const { a, b, c } = narrow<{ a: number; b: number; c: number }>(params);
    const result = b * a + c;
    const substituted = `${b === 1 ? '' : b}(${a})${c === 0 ? '' : ` ${signedTerm(c)}`}`;

    return {
      answer: `${result}`,
      steps: [
        {
          description: 'Direct substitution (continuous function)',
          expression: `${substituted} = ${result}`,
        },
      ],
    };
  },
  hints: [() => 'For continuous functions, use direct substitution'],
  commonMistakes: [],
  tags: ['limits', 'continuity'],
  prerequisites: ['functions', 'continuity'],
  learningObjectives: ['Evaluate limits by substitution'],
  canonical: (params) => {
    const { a, b, c } = narrow<{ a: number; b: number; c: number }>(params);
    return { kind: 'number', value: b * a + c };
  },
});

/**
 * Export all calculus templates
 */
export const calculusTemplates: ProblemTemplate[] = [
  derivativePowerRuleTemplate,
  derivativeProductRuleTemplate,
  derivativeChainRuleTemplate,
  integralPowerRuleTemplate,
  definiteIntegralTemplate,
  limitBasicTemplate,
];
