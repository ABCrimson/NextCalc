import { describe, expect, it } from 'vitest';
import { convertToLatex } from './latex';

describe('convertToLatex', () => {
  it('balances nested sqrt arguments', () => {
    const out = convertToLatex('sqrt(sin(x))');
    expect(out).toContain(String.raw`\sqrt{`);
    expect(out).toContain(String.raw`\sin`);
    const opens = (out.match(/\{/g) ?? []).length;
    const closes = (out.match(/\}/g) ?? []).length;
    expect(opens).toBe(closes);
    expect(out).not.toContain('sin(x}');
  });

  it('does not rewrite pi inside identifiers', () => {
    expect(convertToLatex('pivot + 1')).not.toContain(String.raw`\pivot`);
    expect(convertToLatex('epsilon')).not.toContain(String.raw`e\psilon`);
  });

  it('renders pi as the constant', () => {
    expect(convertToLatex('2*pi')).toContain(String.raw`\pi`);
  });

  it('renders ln and division', () => {
    expect(convertToLatex('ln(x)')).toContain(String.raw`\ln`);
    expect(convertToLatex('1/2')).toContain(String.raw`\frac`);
  });

  it('falls back to escaped monospace text for unparseable input', () => {
    expect(convertToLatex('2 +')).toBe(String.raw`\texttt{2 +}`);
    expect(convertToLatex('')).toBe('');
  });

  it('keeps typed digits instead of rounding constants', () => {
    expect(convertToLatex('123456789012')).toContain('123456789012');
    expect(convertToLatex('1e-12')).not.toBe('0');
    expect(convertToLatex('1e-12')).toContain('10^{-12}');
    expect(convertToLatex('0.5')).toContain('0.5');
    expect(convertToLatex('3.14159265358979')).toContain('3.14159265358979');
  });

  it('renders the modulo operator without a raw percent', () => {
    const out = convertToLatex('10 % 3');
    expect(out).not.toMatch(/(?<!\\)%/);
    expect(out).toContain(String.raw`\bmod`);
  });

  it('does not treat pi followed by digits as the constant', () => {
    expect(convertToLatex('pi2')).not.toContain(String.raw`\pi`);
  });
});
