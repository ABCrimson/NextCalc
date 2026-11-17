/**
 * Geometry Problem Templates
 *
 * Templates for generating geometry problems:
 * - Triangle problems
 * - Circle problems
 * - Volume calculations
 * - Surface area
 * - Coordinate geometry
 */

import { paren, signedTerm, simplifySurd, surd } from './format';
import { createTemplate, narrow, type ProblemTemplate } from './template-engine';

/** √n exactly, with a 2-decimal approximation when it is irrational: `\sqrt{61} \approx 7.81`. */
function exactRoot(n: number): string {
  const exact = surd(n);
  return simplifySurd(n).radicand === 1 ? exact : `${exact} \\approx ${Math.sqrt(n).toFixed(2)}`;
}

/** k·π in textbook form (`\pi`, `16\pi`). */
function piMultiple(k: number): string {
  return signedTerm(k, '\\pi', { leading: true });
}

/**
 * Pythagorean theorem
 */
export const pythagoreanTemplate = createTemplate({
  id: 'pythagorean-theorem',
  category: 'geometry',
  subcategory: 'triangles',
  difficulty: 1,
  template:
    'A right triangle has legs of length {{a}} and {{b}}. Find the length of the hypotenuse.',
  parameters: [
    { name: 'a', type: 'integer', min: 3, max: 12 },
    { name: 'b', type: 'integer', min: 4, max: 12 },
  ],
  solution: (params) => {
    const { a, b } = narrow<{ a: number; b: number }>(params);
    const squareSum = a * a + b * b;
    const c = exactRoot(squareSum);

    return {
      answer: `c = ${c}`,
      steps: [
        {
          description: 'Apply Pythagorean theorem: $c^2 = a^2 + b^2$',
          expression: `c^2 = ${a}^2 + ${b}^2 = ${a * a} + ${b * b} = ${squareSum}`,
        },
        {
          description: 'Take square root',
          expression: `c = \\sqrt{${squareSum}} = ${c}`,
        },
      ],
    };
  },
  hints: [
    () => 'Use the Pythagorean theorem: $a^2 + b^2 = c^2$',
    () => 'Square both legs and add them',
    () => 'Take the square root of the sum',
  ],
  commonMistakes: [],
  tags: ['pythagorean', 'right-triangles', 'geometry'],
  prerequisites: ['squares', 'square-roots'],
  learningObjectives: ['Apply Pythagorean theorem'],
  canonical: (params) => {
    const { a, b } = narrow<{ a: number; b: number }>(params);
    // Relative tolerance so rounded decimal answers (e.g. 5.83) pass
    return { kind: 'number', value: Math.sqrt(a * a + b * b), tolerance: 1e-3 };
  },
});

/**
 * Circle area
 */
export const circleAreaTemplate = createTemplate({
  id: 'circle-area',
  category: 'geometry',
  subcategory: 'circles',
  difficulty: 1,
  template: 'Find the area of a circle with radius {{r}}.',
  parameters: [{ name: 'r', type: 'integer', min: 1, max: 10 }],
  solution: (params) => {
    const { r } = narrow<{ r: number }>(params);
    const area = Math.PI * r * r;
    const exact = piMultiple(r * r);

    return {
      answer: `A = ${exact} \\approx ${area.toFixed(2)}`,
      steps: [
        {
          description: 'Apply formula: $A = \\pi r^2$',
          expression: `A = \\pi \\cdot ${r}^2 = ${exact}`,
        },
      ],
    };
  },
  hints: [() => 'Use the formula $A = \\pi r^2$'],
  commonMistakes: [
    (params, answer) => {
      const wrongArea = 2 * Math.PI * Number(params['r']);
      if (Math.abs(parseFloat(answer) - wrongArea) < 0.1) {
        return {
          incorrectAnswer: answer,
          explanation: 'You used the circumference formula instead of area',
          correction: 'Area is $\\pi r^2$, circumference is $2\\pi r$',
        };
      }
      return null;
    },
  ],
  tags: ['circles', 'area', 'geometry'],
  prerequisites: ['pi', 'exponents'],
  learningObjectives: ['Calculate circle area'],
  canonical: (params) => {
    const { r } = narrow<{ r: number }>(params);
    // π-answer: graded numerically with relative tolerance; symbolic
    // input like "16*pi" evaluates exactly, decimals like 50.27 also pass
    return { kind: 'number', value: Math.PI * r * r, tolerance: 1e-3 };
  },
});

/**
 * Volume of a cylinder
 */
export const cylinderVolumeTemplate = createTemplate({
  id: 'cylinder-volume',
  category: 'geometry',
  subcategory: 'volume',
  difficulty: 2,
  template: 'Find the volume of a cylinder with radius {{r}} and height {{h}}.',
  parameters: [
    { name: 'r', type: 'integer', min: 1, max: 10 },
    { name: 'h', type: 'integer', min: 1, max: 15 },
  ],
  solution: (params) => {
    const { r, h } = narrow<{ r: number; h: number }>(params);
    const volume = Math.PI * r * r * h;
    const exact = piMultiple(r * r * h);

    return {
      answer: `V = ${exact} \\approx ${volume.toFixed(2)}`,
      steps: [
        {
          description: 'Apply formula: $V = \\pi r^2 h$',
          expression: `V = \\pi \\cdot ${r}^2 \\cdot ${h} = ${exact}`,
        },
      ],
    };
  },
  hints: [() => 'Use the formula $V = \\pi r^2 h$'],
  commonMistakes: [],
  tags: ['cylinders', 'volume', '3d-geometry'],
  prerequisites: ['circles', 'area', 'volume'],
  learningObjectives: ['Calculate cylinder volume'],
  canonical: (params) => {
    const { r, h } = narrow<{ r: number; h: number }>(params);
    return { kind: 'number', value: Math.PI * r * r * h, tolerance: 1e-3 };
  },
});

/**
 * Distance formula
 */
export const distanceFormulaTemplate = createTemplate({
  id: 'distance-formula',
  category: 'geometry',
  subcategory: 'coordinate-geometry',
  difficulty: 2,
  template: 'Find the distance between points $({{x1}}, {{y1}})$ and $({{x2}}, {{y2}})$.',
  parameters: [
    { name: 'x1', type: 'integer', min: -5, max: 5 },
    { name: 'y1', type: 'integer', min: -5, max: 5 },
    { name: 'x2', type: 'integer', min: -5, max: 5 },
    {
      name: 'y2',
      type: 'integer',
      min: -5,
      max: 5,
      // The two points must differ, or the distance is a degenerate 0
      constraint: (y2, params) => params['x1'] !== params['x2'] || params['y1'] !== y2,
    },
  ],
  solution: (params) => {
    const { x1, y1, x2, y2 } = narrow<{ x1: number; y1: number; x2: number; y2: number }>(params);
    const dx = x2 - x1;
    const dy = y2 - y1;
    const squareSum = dx * dx + dy * dy;
    const distance = exactRoot(squareSum);

    return {
      answer: `d = ${distance}`,
      steps: [
        {
          description: 'Apply distance formula',
          expression: `d = \\sqrt{(x_2 - x_1)^2 + (y_2 - y_1)^2}`,
        },
        {
          description: 'Substitute values',
          expression: `d = \\sqrt{(${x2} - ${paren(x1)})^2 + (${y2} - ${paren(y1)})^2}`,
        },
        {
          description: 'Simplify',
          expression: `d = \\sqrt{${paren(dx)}^2 + ${paren(dy)}^2} = \\sqrt{${squareSum}} = ${distance}`,
        },
      ],
    };
  },
  hints: [
    () => 'Use the distance formula: $d = \\sqrt{(x_2-x_1)^2 + (y_2-y_1)^2}$',
    () => "It's like the Pythagorean theorem!",
  ],
  commonMistakes: [],
  tags: ['distance', 'coordinate-geometry'],
  prerequisites: ['pythagorean-theorem', 'coordinates'],
  learningObjectives: ['Apply distance formula'],
  canonical: (params) => {
    const { x1, y1, x2, y2 } = narrow<{ x1: number; y1: number; x2: number; y2: number }>(params);
    const dx = x2 - x1;
    const dy = y2 - y1;
    return { kind: 'number', value: Math.sqrt(dx * dx + dy * dy), tolerance: 1e-3 };
  },
});

/**
 * Export all geometry templates
 */
export const geometryTemplates: ProblemTemplate[] = [
  pythagoreanTemplate,
  circleAreaTemplate,
  cylinderVolumeTemplate,
  distanceFormulaTemplate,
];
