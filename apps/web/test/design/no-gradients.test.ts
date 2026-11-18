/**
 * No gradient text, no shadows outside the overlay files, no glow or
 * decorative loops, no glass on content (spec 5.1, 5.8, 5.9 step 1, 6.2).
 * Tasks 8 and 10 append their blocks below.
 */
import { describe, expect, it } from 'vitest';
import { baseOf, classTokens, lineOf, type SourceFile, sourceFiles, stringLiterals } from './scan';

const FILES = sourceFiles(['app', 'components'], ['.ts', '.tsx', '.css']);

function hits(pattern: RegExp, files: readonly SourceFile[] = FILES): string[] {
  return files.flatMap((file) =>
    [...file.text.matchAll(pattern)].map(
      (m) => `${file.rel}:${lineOf(file.text, m.index)} ${m[0]}`,
    ),
  );
}

describe('gradient text (spec 5.8, 6.2)', () => {
  it('bg-clip-text appears nowhere in app/ or components/', () => {
    expect(hits(/bg-clip-text/g)).toEqual([]);
  });

  it('the heading-gradient utility stays retired (Task 2)', () => {
    expect(hits(/heading-gradient/g)).toEqual([]);
  });

  it('no inline style clips a background to the text', () => {
    expect(hits(/backgroundClip|WebkitBackgroundClip/g)).toEqual([]);
  });

  it('no class string combines a gradient background with text-transparent', () => {
    const found = FILES.flatMap((file) =>
      stringLiterals(file.text)
        .filter((literal) => {
          const bases = classTokens(literal.body).map(baseOf);
          return (
            bases.includes('text-transparent') &&
            bases.some((b) => b.startsWith('bg-gradient-to-') || b.startsWith('bg-linear-to-'))
          );
        })
        .map((literal) => `${file.rel}:${lineOf(file.text, literal.start)}`),
    );
    expect(found).toEqual([]);
  });
});
