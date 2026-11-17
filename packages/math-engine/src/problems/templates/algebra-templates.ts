/**
 * Algebra Problem Templates
 *
 * Templates for generating algebraic problems:
 * - Linear equations
 * - Quadratic equations
 * - Systems of equations
 * - Polynomial operations
 * - Rational expressions
 * - Inequalities
 * - Absolute value equations
 * - Radical equations
 */

import { gcd } from '../../number-theory';
import { fraction, paren, polynomial, quadraticRoots, signedTerm } from './format';
import {
  createTemplate,
  type InequalityOperator,
  narrow,
  type ProblemTemplate,
  type SolutionStep,
} from './template-engine';

/**
 * Linear equation: ax + b = c
 */
export const linearEquationTemplate = createTemplate({
  id: 'linear-equation-basic',
  category: 'algebra',
  subcategory: 'linear-equations',
  difficulty: 1,
  template: (params) => {
    const { a, b, c } = narrow<{ a: number; b: number; c: number }>(params);
    return `Solve for $x$: $${polynomial([
      [a, 'x'],
      [b, ''],
    ])} = ${c}$`;
  },
  parameters: [
    { name: 'a', type: 'integer', min: 1, max: 10 },
    { name: 'b', type: 'integer', min: -20, max: 20 },
    { name: 'c', type: 'integer', min: -20, max: 20 },
  ],
  solution: (params) => {
    const { a, b, c } = narrow<{ a: number; b: number; c: number }>(params);
    const x = fraction(c - b, a);
    const steps: SolutionStep[] = [];
    if (b !== 0) {
      steps.push({
        description: moveConstant(b),
        expression: `${signedTerm(a, 'x', { leading: true })} = ${c - b}`,
        explanation: `${c} ${signedTerm(-b)} = ${c - b}`,
      });
    }
    if (a !== 1 || steps.length === 0) {
      steps.push({
        description: a === 1 ? 'The variable is already isolated' : `Divide both sides by ${a}`,
        expression: `x = ${x}`,
        ...(a === 1 ? {} : { explanation: `\\frac{${c - b}}{${a}} = ${x}` }),
      });
    }
    return { answer: `x = ${x}`, steps };
  },
  hints: [
    () => 'Isolate the variable term by moving the constant to the other side',
    (params) => moveConstant(Number(params['b'])),
    (params) => `Then divide both sides by ${Number(params['a'])}`,
  ],
  commonMistakes: [
    (params, answer) => {
      const p = narrow<{ a: number; b: number; c: number }>(params);
      const wrongAnswer = (p.c + p.b) / p.a;
      if (answer === String(wrongAnswer)) {
        return {
          incorrectAnswer: String(wrongAnswer),
          explanation: 'You added instead of subtracted',
          correction: `Remember to subtract ${p.b}, not add it`,
        };
      }
      return null;
    },
  ],
  tags: ['linear', 'equations', 'solving'],
  prerequisites: ['arithmetic', 'variables'],
  learningObjectives: ['Solve linear equations', 'Apply inverse operations'],
  canonical: (params) => {
    const { a, b, c } = narrow<{ a: number; b: number; c: number }>(params);
    return { kind: 'solutions', equation: `${a}*x + ${b} = ${c}`, variable: 'x' };
  },
});

/**
 * Quadratic equation: ax² + bx + c = 0
 */
export const quadraticEquationTemplate = createTemplate({
  id: 'quadratic-equation-basic',
  category: 'algebra',
  subcategory: 'quadratic-equations',
  difficulty: 3,
  template: (params) => {
    const { a, b, c } = narrow<{ a: number; b: number; c: number }>(params);
    return `Solve for $x$ using the quadratic formula: $${polynomial([
      [a, 'x^2'],
      [b, 'x'],
      [c, ''],
    ])} = 0$`;
  },
  parameters: [
    { name: 'a', type: 'integer', min: 1, max: 5 },
    { name: 'b', type: 'integer', min: -10, max: 10 },
    {
      name: 'c',
      type: 'integer',
      min: -10,
      max: 10,
      constraint: (c, params) => {
        // Ensure real solutions (discriminant >= 0)
        const b = params['b'] ?? 0;
        const a = params['a'] ?? 1;
        const discriminant = b * b - 4 * a * c;
        return discriminant >= 0;
      },
    },
  ],
  solution: (params) => {
    const { a, b, c } = narrow<{ a: number; b: number; c: number }>(params);
    const discriminant = b * b - 4 * a * c;
    const roots = quadraticRoots(a, b, c);
    const answer =
      roots.length === 0
        ? 'No real solutions'
        : roots.map((root) => `x = ${root}`).join(' \\text{ or } ');

    return {
      answer,
      steps: [
        {
          description: 'Identify coefficients',
          expression: `a = ${a}, b = ${b}, c = ${c}`,
        },
        {
          description: 'Calculate discriminant',
          expression: `\\Delta = b^2 - 4ac = ${paren(b)}^2 - 4(${a})(${c}) = ${discriminant}`,
        },
        {
          description: 'Apply quadratic formula',
          expression: `x = \\frac{-b \\pm \\sqrt{\\Delta}}{2a} = \\frac{${-b} \\pm \\sqrt{${discriminant}}}{${2 * a}}`,
        },
        {
          description: discriminant === 0 ? 'Simplify (Δ = 0: one double root)' : 'Simplify',
          expression: answer,
        },
      ],
    };
  },
  hints: [
    () => 'Use the quadratic formula: $x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$',
    () => 'First calculate the discriminant $b^2 - 4ac$',
    () => 'Then substitute into the formula',
  ],
  commonMistakes: [
    (params, answer) => {
      // Forgot the ± sign
      const p = narrow<{ a: number; b: number }>(params);
      const wrongX = -p.b / (2 * p.a);
      if (answer.includes(String(wrongX)) && !answer.includes('or')) {
        return {
          incorrectAnswer: `x = ${wrongX}`,
          explanation: 'You forgot the ± in the quadratic formula',
          correction: 'Remember there are typically two solutions',
        };
      }
      return null;
    },
  ],
  tags: ['quadratic', 'equations', 'formula'],
  prerequisites: ['algebra', 'square-roots'],
  learningObjectives: ['Apply quadratic formula', 'Calculate discriminant'],
  canonical: (params) => {
    const { a, b, c } = narrow<{ a: number; b: number; c: number }>(params);
    // The discriminant >= 0 constraint guarantees real roots
    return { kind: 'solutions', equation: `${a}*x^2 + ${b}*x + ${c} = 0`, variable: 'x' };
  },
});

/**
 * System of linear equations (2x2)
 */
export const systemLinearTemplate = createTemplate({
  id: 'system-linear-2x2',
  category: 'algebra',
  subcategory: 'systems',
  difficulty: 2,
  template: (params) => {
    const { a1, b1, c1, a2, b2, c2 } = narrow<{
      a1: number;
      b1: number;
      c1: number;
      a2: number;
      b2: number;
      c2: number;
    }>(params);
    const row = (a: number, b: number, c: number) =>
      `${polynomial([
        [a, 'x'],
        [b, 'y'],
      ])} = ${c}`;
    return `Solve the system of equations:\n$$\\begin{cases}${row(a1, b1, c1)}\\\\${row(a2, b2, c2)}\\end{cases}$$`;
  },
  parameters: [
    { name: 'a1', type: 'integer', min: 1, max: 5 },
    { name: 'b1', type: 'integer', min: 1, max: 5 },
    { name: 'c1', type: 'integer', min: 1, max: 20 },
    { name: 'a2', type: 'integer', min: 1, max: 5 },
    {
      name: 'b2',
      type: 'integer',
      min: 1,
      max: 5,
      // Ensure unique solution (determinant != 0). The constraint must sit
      // on b2 — the last parameter the determinant depends on — so retrying
      // it can actually repair a singular draw (at most one b2 in range is
      // bad for any fixed a1, b1, a2).
      constraint: (b2, params) => {
        const det = (params['a1'] ?? 0) * b2 - (params['a2'] ?? 0) * (params['b1'] ?? 0);
        return det !== 0;
      },
    },
    { name: 'c2', type: 'integer', min: 1, max: 20 },
  ],
  solution: (params) => {
    const { a1, b1, c1, a2, b2, c2 } = narrow<{
      a1: number;
      b1: number;
      c1: number;
      a2: number;
      b2: number;
      c2: number;
    }>(params);

    // Cramer's rule, kept exact as reduced fractions
    const det = a1 * b2 - a2 * b1;
    const x = fraction(c1 * b2 - c2 * b1, det);
    const y = fraction(a1 * c2 - a2 * c1, det);

    return {
      answer: `x = ${x}, y = ${y}`,
      steps: [
        {
          description: 'Calculate determinant',
          expression: `D = ${a1} \\cdot ${b2} - ${a2} \\cdot ${b1} = ${det}`,
        },
        {
          description: "Apply Cramer's rule for x",
          expression: `x = \\frac{${c1} \\cdot ${b2} - ${c2} \\cdot ${b1}}{${det}} = ${x}`,
        },
        {
          description: "Apply Cramer's rule for y",
          expression: `y = \\frac{${a1} \\cdot ${c2} - ${a2} \\cdot ${c1}}{${det}} = ${y}`,
        },
      ],
    };
  },
  hints: [
    () => 'You can use substitution or elimination method',
    () => 'Try multiplying one equation to eliminate a variable',
    () => "Or use Cramer's rule with determinants",
  ],
  commonMistakes: [],
  tags: ['systems', 'linear-equations', 'simultaneous'],
  prerequisites: ['linear-equations', 'substitution'],
  learningObjectives: ['Solve systems of equations', "Apply Cramer's rule"],
  canonical: (params) => {
    const { a1, b1, c1, a2, b2, c2 } = narrow<{
      a1: number;
      b1: number;
      c1: number;
      a2: number;
      b2: number;
      c2: number;
    }>(params);
    // Same Cramer's-rule arithmetic as the solution generator — exact values
    const det = a1 * b2 - a2 * b1;
    const x = (c1 * b2 - c2 * b1) / det;
    const y = (a1 * c2 - a2 * c1) / det;
    return { kind: 'assignments', variables: ['x', 'y'], values: [x, y] };
  },
});

/**
 * Polynomial factorization
 */
export const factorizationTemplate = createTemplate({
  id: 'polynomial-factorization',
  category: 'algebra',
  subcategory: 'polynomials',
  difficulty: 2,
  template: (params) => {
    const { b, c } = narrow<{ b: number; c: number }>(params);
    return `Factor completely: $${polynomial([
      [1, 'x^2'],
      [b, 'x'],
      [c, ''],
    ])}$`;
  },
  parameters: [
    {
      name: 'b',
      type: 'integer',
      min: -10,
      max: 10,
      constraint: (b) => b !== 0,
    },
    {
      name: 'c',
      type: 'integer',
      min: -20,
      max: 20,
      constraint: (c, params) => {
        // Ensure it factors nicely
        const b = params['b'] ?? 0;

        // Find factors of c that add to b
        for (let i = -20; i <= 20; i++) {
          if (i !== 0 && c % i === 0) {
            const j = c / i;
            if (i + j === b) {
              return true;
            }
          }
        }
        return false;
      },
    },
  ],
  solution: (params) => {
    const { b, c } = narrow<{ b: number; c: number }>(params);

    // Find factors
    let p = 0,
      q = 0;
    for (let i = -20; i <= 20; i++) {
      if (c % i === 0) {
        const j = c / i;
        if (i + j === b) {
          p = i;
          q = j;
          break;
        }
      }
    }

    const factored = linearFactors(p, q);
    return {
      answer: factored,
      steps: [
        {
          description: `Find two numbers that multiply to ${c} and add to ${b}`,
          expression: `${paren(p)} \\times ${paren(q)} = ${c}, ${p} ${signedTerm(q) || '+ 0'} = ${b}`,
        },
        {
          description: 'Factor as product',
          expression: factored,
        },
      ],
    };
  },
  hints: [
    (params) => `Find two numbers that multiply to ${Number(params['c'])}`,
    (params) => `and add to ${Number(params['b'])}`,
    () => 'Write the factors as (x + p)(x + q)',
  ],
  commonMistakes: [],
  tags: ['factoring', 'polynomials', 'quadratics'],
  prerequisites: ['polynomials', 'multiplication'],
  learningObjectives: ['Factor quadratic expressions'],
  canonical: (params) => {
    const { b, c } = narrow<{ b: number; c: number }>(params);
    // Equivalence-graded: any correct factoring of x^2 + bx + c is
    // mathematically equivalent to the original polynomial.
    return { kind: 'expression', expression: `x^2 + ${b}*x + ${c}`, variable: 'x' };
  },
});

/**
 * Linear inequality
 */
export const linearInequalityTemplate = createTemplate({
  id: 'linear-inequality',
  category: 'algebra',
  subcategory: 'inequalities',
  difficulty: 2,
  template: (params) => {
    const { a, b, c, op } = narrow<{ a: number; b: number; c: number; op: string }>(params);
    return `Solve for $x$: $${polynomial([
      [a, 'x'],
      [b, ''],
    ])} ${op} ${c}$`;
  },
  parameters: [
    { name: 'a', type: 'integer', min: -10, max: 10, constraint: (a) => a !== 0 },
    { name: 'b', type: 'integer', min: -20, max: 20 },
    { name: 'c', type: 'integer', min: -20, max: 20 },
    { name: 'op', type: 'choice', choices: ['<', '>', '\\leq', '\\geq'] },
  ],
  solution: (params) => {
    const { a, b, c, op } = narrow<{ a: number; b: number; c: number; op: string }>(params);
    const x = fraction(c - b, a);

    // Flip inequality if dividing by negative
    const finalOp = a > 0 ? op : flipInequality(op);

    const steps: SolutionStep[] = [];
    if (b !== 0) {
      steps.push({
        description: moveConstant(b),
        expression: `${signedTerm(a, 'x', { leading: true })} ${op} ${c - b}`,
      });
    }
    if (a !== 1 || steps.length === 0) {
      steps.push({
        description:
          a === 1
            ? 'The variable is already isolated'
            : `Divide both sides by ${a}${a < 0 ? ' (flip inequality)' : ''}`,
        expression: `x ${finalOp} ${x}`,
      });
    }
    return { answer: `x ${finalOp} ${x}`, steps };
  },
  hints: [
    () => 'Treat it like an equation, but remember...',
    (params) =>
      Number(params['a']) < 0
        ? 'When dividing by a negative, flip the inequality sign!'
        : 'Keep the inequality sign the same when dividing by positive',
  ],
  commonMistakes: [
    (params, answer) => {
      const p = narrow<{ a: number; op: string }>(params);
      if (p.a < 0 && answer.includes(p.op)) {
        return {
          incorrectAnswer: answer,
          explanation: 'You forgot to flip the inequality when dividing by a negative',
          correction: 'Always flip the inequality when multiplying/dividing by negative',
        };
      }
      return null;
    },
  ],
  tags: ['inequalities', 'linear', 'solving'],
  prerequisites: ['linear-equations'],
  learningObjectives: ['Solve linear inequalities', 'Handle sign flipping'],
  canonical: (params) => {
    const { a, b, c, op } = narrow<{ a: number; b: number; c: number; op: string }>(params);
    const finalOp = a > 0 ? op : flipInequality(op);
    return { kind: 'inequality', variable: 'x', op: toAsciiRelation(finalOp), bound: (c - b) / a };
  },
});

/**
 * Absolute value equation
 */
export const absoluteValueTemplate = createTemplate({
  id: 'absolute-value-equation',
  category: 'algebra',
  subcategory: 'absolute-value',
  difficulty: 3,
  template: (params) => {
    const { a, b } = narrow<{ a: number; b: number }>(params);
    return `Solve for $x$: $|${xPlus(a)}| = ${b}$`;
  },
  parameters: [
    { name: 'a', type: 'integer', min: -10, max: 10 },
    { name: 'b', type: 'integer', min: 1, max: 20 },
  ],
  solution: (params) => {
    const { a, b } = narrow<{ a: number; b: number }>(params);
    const x1 = b - a;
    const x2 = -b - a;

    return {
      answer: `x = ${x1} \\text{ or } x = ${x2}`,
      steps: [
        {
          description: 'Set up two cases',
          expression: `${xPlus(a)} = ${b} \\text{ or } ${xPlus(a)} = ${-b}`,
        },
        {
          description: 'Solve first case',
          expression: `x = ${x1}`,
        },
        {
          description: 'Solve second case',
          expression: `x = ${x2}`,
        },
      ],
    };
  },
  hints: [
    () => 'Absolute value equations have two cases: positive and negative',
    (params) => `Case 1: $${xPlus(Number(params['a']))} = ${Number(params['b'])}$`,
    (params) => `Case 2: $${xPlus(Number(params['a']))} = ${-Number(params['b'])}$`,
  ],
  commonMistakes: [
    (params, answer) => {
      const p = narrow<{ a: number; b: number }>(params);
      const x1 = p.b - p.a;
      if (answer === String(x1) && !answer.includes('or')) {
        return {
          incorrectAnswer: String(x1),
          explanation: 'You only found one solution',
          correction: 'Absolute value equations typically have two solutions',
        };
      }
      return null;
    },
  ],
  tags: ['absolute-value', 'equations'],
  prerequisites: ['absolute-value-concept', 'linear-equations'],
  learningObjectives: ['Solve absolute value equations', 'Handle multiple cases'],
  canonical: (params) => {
    const { a, b } = narrow<{ a: number; b: number }>(params);
    // |x + a| = b (b >= 1 > 0) is exactly the quadratic (x + a)^2 = b^2,
    // expanded here so the closed-form quadratic solver applies.
    return {
      kind: 'solutions',
      equation: `x^2 + ${2 * a}*x + ${a * a - b * b} = 0`,
      variable: 'x',
    };
  },
});

/**
 * Radical equation
 */
export const radicalEquationTemplate = createTemplate({
  id: 'radical-equation-square',
  category: 'algebra',
  subcategory: 'radicals',
  difficulty: 3,
  template: (params) => {
    const { a, b } = narrow<{ a: number; b: number }>(params);
    return `Solve for $x$: $\\sqrt{${xPlus(a)}} = ${b}$`;
  },
  parameters: [
    { name: 'a', type: 'integer', min: 0, max: 20 },
    { name: 'b', type: 'integer', min: 1, max: 10 },
  ],
  solution: (params) => {
    const { a, b } = narrow<{ a: number; b: number }>(params);
    const x = b * b - a;

    return {
      answer: `x = ${x}`,
      steps: [
        {
          description: 'Square both sides',
          expression: `${xPlus(a)} = ${b}^2 = ${b * b}`,
        },
        {
          description: 'Solve for x',
          expression: `x = ${x}`,
        },
        {
          description: `Check: $\\sqrt{${a === 0 ? x : `${paren(x)} ${signedTerm(a)}`}} = \\sqrt{${x + a}} = ${b}$ ✓`,
          expression: 'Solution is valid',
        },
      ],
    };
  },
  hints: [
    () => 'Square both sides to eliminate the square root',
    () => 'Remember to check your answer in the original equation',
    () => 'Squaring can introduce extraneous solutions',
  ],
  commonMistakes: [],
  tags: ['radicals', 'equations', 'square-roots'],
  prerequisites: ['radicals', 'exponents'],
  learningObjectives: ['Solve radical equations', 'Check for extraneous solutions'],
  canonical: (params) => {
    const { a, b } = narrow<{ a: number; b: number }>(params);
    // sqrt(x + a) = b with b >= 1 has the unique non-extraneous solution
    // of the squared linear equation x + a = b^2.
    return { kind: 'solutions', equation: `x + ${a} = ${b * b}`, variable: 'x' };
  },
});

/**
 * Rational expression simplification
 */
export const rationalSimplificationTemplate = createTemplate({
  id: 'rational-simplification',
  category: 'algebra',
  subcategory: 'rational-expressions',
  difficulty: 3,
  template: (params) => {
    const { a, b, c, d } = narrow<{ a: number; b: number; c: number; d: number }>(params);
    return `Simplify: $\\frac{${linear(a, b)}}{${linear(c, d)}}$`;
  },
  parameters: [
    { name: 'a', type: 'integer', min: 1, max: 10 },
    { name: 'b', type: 'integer', min: 1, max: 10 },
    { name: 'c', type: 'integer', min: 1, max: 10 },
    { name: 'd', type: 'integer', min: 1, max: 10 },
  ],
  solution: (params) => {
    const { a, b, c, d } = narrow<{ a: number; b: number; c: number; d: number }>(params);

    // a·d = b·c makes the numerator the constant multiple a/c of the
    // denominator, so the whole expression collapses to that constant.
    if (a * d === b * c) {
      const ratio = fraction(a, c);
      const multiple = ratio === '1' ? '' : ratio;
      return {
        answer: ratio,
        steps: [
          {
            description: 'The numerator is a constant multiple of the denominator',
            expression: `${linear(a, b)} = ${multiple}(${linear(c, d)})`,
          },
          {
            description: `Cancel the common factor $${linear(c, d)}$`,
            expression: ratio,
          },
        ],
      };
    }

    // Otherwise the only possible cancellation is a shared constant factor
    const g = gcd(gcd(a, b), gcd(c, d));
    const reduced = `\\frac{${linear(a / g, b / g)}}{${linear(c / g, d / g)}}`;

    if (g > 1) {
      return {
        answer: reduced,
        steps: [
          {
            description: `Factor out common factor ${g}`,
            expression: `\\frac{${g}(${linear(a / g, b / g)})}{${g}(${linear(c / g, d / g)})}`,
          },
          {
            description: 'Cancel common factor',
            expression: reduced,
          },
        ],
      };
    }

    return {
      answer: reduced,
      steps: [
        {
          description: 'Already in simplest form',
          expression: reduced,
        },
      ],
    };
  },
  hints: [
    () => 'Look for common factors in numerator and denominator',
    () => 'Factor out the greatest common factor',
    () => 'Cancel common factors',
  ],
  commonMistakes: [],
  tags: ['rational-expressions', 'simplification', 'fractions'],
  prerequisites: ['fractions', 'factoring'],
  learningObjectives: ['Simplify rational expressions', 'Find common factors'],
  canonical: (params) => {
    const { a, b, c, d } = narrow<{ a: number; b: number; c: number; d: number }>(params);
    return {
      kind: 'expression',
      expression: `(${a}*x + ${b})/(${c}*x + ${d})`,
      variable: 'x',
    };
  },
});

/** The first solving step for a constant term b: "Subtract 5" or "Add 5". */
function moveConstant(b: number): string {
  if (b === 0) return 'The constant term is already 0';
  return b > 0 ? `Subtract ${b} from both sides` : `Add ${-b} to both sides`;
}

/** `ax + b` in textbook form (`x - 3`, `2x`, `-x + 1`). */
function linear(a: number, b: number): string {
  return polynomial([
    [a, 'x'],
    [b, ''],
  ]);
}

/** `x + a` in textbook form (`x - 3`, `x`). */
function xPlus(a: number): string {
  return linear(1, a);
}

/** (x + p)(x + q) in textbook form: `(x - 2)(x + 5)`, `x(x - 4)`, `(x + 3)^2`. */
function linearFactors(p: number, q: number): string {
  if (p === q) return p === 0 ? 'x^2' : `(${xPlus(p)})^2`;
  if (p === 0 || q === 0) return `x(${xPlus(p === 0 ? q : p)})`;
  return `(${xPlus(p)})(${xPlus(q)})`;
}

/** Map a template's LaTeX relation (`\leq`, `<`) to an ASCII {@link InequalityOperator}. */
function toAsciiRelation(op: string): InequalityOperator {
  switch (op) {
    case '<':
      return '<';
    case '>':
      return '>';
    case '\\leq':
      return '<=';
    case '\\geq':
      return '>=';
    default:
      throw new RangeError(`linear-inequality: unknown relation ${op}`);
  }
}

/**
 * Helper function: Flip inequality
 */
function flipInequality(op: string): string {
  switch (op) {
    case '<':
      return '>';
    case '>':
      return '<';
    case '\\leq':
      return '\\geq';
    case '\\geq':
      return '\\leq';
    default:
      return op;
  }
}

/**
 * Export all algebra templates
 */
export const algebraTemplates: ProblemTemplate[] = [
  linearEquationTemplate,
  quadraticEquationTemplate,
  systemLinearTemplate,
  factorizationTemplate,
  linearInequalityTemplate,
  absoluteValueTemplate,
  radicalEquationTemplate,
  rationalSimplificationTemplate,
];
