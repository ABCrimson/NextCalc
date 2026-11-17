import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('formulas page half-angle entry', () => {
  const source = readFileSync(join(__dirname, 'page.tsx'), 'utf8');

  it('copies both the sin and the cos half-angle identity, matching the latex', () => {
    const entry = source
      .split(/\n {2}\{\n/)
      .find((block) => block.includes(String.raw`\\sin\\tfrac{\\theta}{2}`));
    expect(entry).toBeDefined();
    const expression = /\n\s*expression: ('.*'),?\n/.exec(entry ?? '')?.[1] ?? '';
    expect(expression).toContain('sin(θ/2) = ±√((1-cos θ)/2)');
    expect(expression).toContain('cos(θ/2) = ±√((1+cos θ)/2)');
  });
});
