import { describe, expect, it } from 'vitest';
import { expressionToLatex } from './expression-latex';

describe('expressionToLatex', () => {
  it('renders a power as a braced superscript so multi-digit exponents stay raised', () => {
    expect(expressionToLatex('2^10')).toBe('2^{10}');
  });

  it('keeps nested function calls balanced', () => {
    const latex = expressionToLatex('sqrt(sin(x))');
    expect(latex).toBe('\\sqrt{\\sin\\left(x\\right)}');
  });

  it('does not rewrite the "sin" inside asin', () => {
    const latex = expressionToLatex('asin(x)');
    expect(latex).not.toContain('a\\sin');
    expect(latex).toContain('x');
  });

  it('stacks division as a fraction', () => {
    expect(expressionToLatex('1/3')).toBe('\\frac{1}{3}');
  });

  it('renders the right-hand side of an assignment after the bound name', () => {
    expect(expressionToLatex('y = 1/2')).toBe('y = \\frac{1}{2}');
  });

  it('falls back to the raw input in \\texttt when the expression does not parse', () => {
    expect(expressionToLatex('2 +* 3')).toBe('\\texttt{2 +* 3}');
  });

  it('escapes TeX specials in the fallback', () => {
    expect(expressionToLatex('a {} % $ # & _ ~ ^ \\ ((')).toBe(
      '\\texttt{a \\{\\} \\% \\$ \\# \\& \\_ \\textasciitilde{} \\textasciicircum{} \\textbackslash{} ((}',
    );
  });

  it('renders named constants as TeX symbols', () => {
    expect(expressionToLatex('2*pi')).toBe('2\\pi');
    expect(expressionToLatex('area = pi*r^2')).toBe('area = \\pi \\cdot r^{2}');
  });

  it('shows a factorial verbatim instead of dropping the operator', () => {
    expect(expressionToLatex('5!')).toBe('\\texttt{5!}');
  });
});
