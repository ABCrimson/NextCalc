/**
 * Unit tests for LaTeX macro expansion.
 */

import { describe, expect, it } from 'vitest';
import { allMacros, expandMacros, standardMacros } from './macros';

describe('expandMacros', () => {
  it('expands parameterless macros', () => {
    expect(expandMacros('x \\in \\R^n')).toBe('x \\in \\mathbb{R}^n');
    expect(expandMacros('\\N\\cup\\Z')).toBe('\\mathbb{N}\\cup\\mathbb{Z}');
    expect(expandMacros('\\R_+')).toBe('\\mathbb{R}_+');
  });

  it('leaves longer control words that share a macro prefix untouched', () => {
    expect(expandMacros('A \\Rightarrow B')).toBe('A \\Rightarrow B');
    expect(expandMacros('\\Re z + \\Rho')).toBe('\\Re z + \\Rho');
    expect(expandMacros('A \\Cap B \\Cup C')).toBe('A \\Cap B \\Cup C');
    expect(expandMacros('\\Nu \\Zeta \\Qquad')).toBe('\\Nu \\Zeta \\Qquad');
  });

  it('expands one-argument macros', () => {
    expect(expandMacros('\\abs{x}')).toBe('\\left| x \\right|');
    expect(expandMacros('\\answer{42}')).toBe('\\boxed{42}');
  });

  it('captures arguments with nested braces whole', () => {
    expect(expandMacros('\\abs{\\frac{1}{2}}')).toBe('\\left| \\frac{1}{2} \\right|');
    expect(expandMacros('\\norm{\\vec{v}_{i}}')).toBe('\\left\\lVert \\vec{v}_{i} \\right\\rVert');
  });

  it('expands multi-argument macros in order', () => {
    expect(expandMacros('\\derivative{y}{x}')).toBe('\\frac{\\mathrm{d}y}{\\mathrm{d}x}');
    expect(expandMacros('\\inner{u}{\\abs{v}}')).toBe(
      '\\left\\langle u, \\left| v \\right| \\right\\rangle',
    );
  });

  it('expands macros inside expanded arguments', () => {
    expect(expandMacros('\\abs{\\R}')).toBe('\\left| \\mathbb{R} \\right|');
  });

  it('takes a single token as an unbraced argument, as TeX does', () => {
    expect(expandMacros('\\abs x')).toBe('\\left| x \\right|');
    expect(expandMacros('\\abs\\alpha')).toBe('\\left| \\alpha \\right|');
  });

  it('leaves a macro without its required argument unexpanded', () => {
    expect(expandMacros('\\abs')).toBe('\\abs');
    expect(expandMacros('\\inner{u}')).toBe('\\inner{u}');
  });

  it('inserts arguments literally, without String.replace patterns', () => {
    expect(expandMacros('\\answer{$&}')).toBe('\\boxed{$&}');
    expect(expandMacros("\\answer{$'$`}")).toBe("\\boxed{$'$`}");
  });

  it('does not treat the characters after a control symbol as a macro', () => {
    // `\\` is a line break; the following `R` is an ordinary letter.
    expect(expandMacros('a \\\\R')).toBe('a \\\\R');
  });

  it('keeps KaTeX built-in \\implies and \\iff (long arrows) as they are', () => {
    expect(standardMacros).not.toHaveProperty('\\implies');
    expect(standardMacros).not.toHaveProperty('\\iff');
    expect(expandMacros('p \\implies q \\iff r')).toBe('p \\implies q \\iff r');
  });

  it('accepts a custom macro table', () => {
    expect(expandMacros('\\pair{a}{b}', { '\\pair': '(#1, #2)' })).toBe('(a, b)');
    expect(expandMacros('\\twice{z}', { '\\twice': '#1#1' })).toBe('zz');
  });

  it('throws a RangeError on self-referential macros instead of recursing forever', () => {
    expect(() => expandMacros('\\loop', { '\\loop': 'x\\loop' })).toThrow(RangeError);
  });

  it('exposes a macro table in the shape KaTeX accepts', () => {
    for (const [name, expansion] of Object.entries(allMacros)) {
      expect(name).toMatch(/^\\[A-Za-z]+$/);
      expect(typeof expansion).toBe('string');
    }
  });
});
