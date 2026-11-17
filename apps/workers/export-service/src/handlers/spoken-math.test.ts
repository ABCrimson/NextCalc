import { describe, expect, it } from 'vitest';
import { accessibleName, spokenMath } from './spoken-math.js';

describe('spokenMath', () => {
  it.each([
    ['E = mc^2', 'E equals m c squared'],
    [String.raw`\frac{1}{2}`, 'the fraction 1 over 2 end fraction'],
    [String.raw`\sqrt{x+1}`, 'the square root of x plus 1 end root'],
    [String.raw`\sqrt[3]{x}`, 'the cube root of x end root'],
    ['x^{10}', 'x to the power 10'],
    ['a_{i+1}', 'a sub i plus 1 end sub'],
    [
      String.raw`\int_0^\infty e^{-x}\,dx`,
      'the integral from 0 to infinity of e to the power minus x end power d x',
    ],
    [String.raw`\alpha \leq \pi`, 'alpha is less than or equal to pi'],
    [String.raw`$$\sum_{k=1}^{n} k$$`, 'the sum from k equals 1 to n of k'],
    [String.raw`\frac12`, 'the fraction 1 over 2 end fraction'],
    [String.raw`\frac1{x+1}`, 'the fraction 1 over x plus 1 end fraction'],
    ['x^23', 'x squared 3'],
    ['x_12', 'x sub 1 2'],
    [String.raw`\operatorname{sgn}(x)`, 'sgn open paren x close paren'],
    [String.raw`\operatorname*{arg\,max} f`, 'arg max f'],
    [String.raw`\lim_{x\to 0} f`, 'the limit as x goes to 0 of f'],
    [String.raw`\sum\limits_{i=1}^{n} i`, 'the sum from i equals 1 to n of i'],
    [String.raw`\int_\Omega f`, 'the integral over capital omega of f'],
    [
      String.raw`\begin{pmatrix} 1 & 2 \\ 3 & 4 \end{pmatrix}`,
      'the matrix with 2 rows. row 1: 1, 2. row 2: 3, 4. end matrix',
    ],
    [String.raw`\begin{cases} x & y \end{cases}`, 'the cases with 1 row. case 1: x, y. end cases'],
    [String.raw`\text{area} = \pi r^2`, 'area equals pi r squared'],
  ])('reads %s aloud', (latex, spoken) => {
    expect(spokenMath(latex)).toBe(spoken);
  });

  it('never emits LaTeX syntax', () => {
    const spoken = spokenMath(String.raw`\left( \frac{a}{b} \right)^{2} \unknowncmd`) ?? '';
    expect(spoken).not.toMatch(/[{}^_]/);
    expect(spoken).toContain('unknowncmd');
  });

  it('terminates on unbalanced input', () => {
    expect(() => spokenMath(String.raw`\frac{1`)).not.toThrow();
    expect(() => spokenMath('}{^_')).not.toThrow();
    expect(() => spokenMath(String.raw`\begin{pmatrix} 1 & 2`)).not.toThrow();
    expect(() => spokenMath(String.raw`\sum_`)).not.toThrow();
  });

  it('has no reading for a language without phrasing', () => {
    expect(spokenMath('x^2', 'de')).toBeUndefined();
    expect(accessibleName('x^2', 'de')).toBe('x^2');
    expect(accessibleName('x^2', 'en-GB')).toBe('x squared');
  });
});
