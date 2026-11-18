/** Text controls draw their boundary in --color-field, never the decorative rule (spec 5.2, 6.2). */
import { describe, expect, it } from 'vitest';
import { lineOf, sourceFiles } from './scan';

const CONTROL = /<(?:Input|Textarea|textarea|input)(?![A-Za-z0-9_])/g;

/** The opening tag from `start` to its closing `>`, skipping `>` inside braces and quotes. */
function openingTag(text: string, start: number): string {
  let depth = 0;
  let quote: string | null = null;
  for (let i = start + 1; i < text.length; i++) {
    const ch = text[i];
    if (quote !== null) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') quote = ch;
    else if (ch === '{') depth++;
    else if (ch === '}') depth--;
    else if (ch === '>' && depth === 0) return text.slice(start, i + 1);
  }
  return text.slice(start);
}

describe('control boundaries (spec 6.2, acceptance 14)', () => {
  it('no text control uses border-border', () => {
    const found = sourceFiles(['app', 'components'], ['.tsx']).flatMap((file) =>
      [...file.text.matchAll(CONTROL)]
        .filter((m) => openingTag(file.text, m.index).includes('border-border'))
        .map((m) => `${file.rel}:${lineOf(file.text, m.index)}`),
    );
    expect(found).toEqual([]);
  });
});
